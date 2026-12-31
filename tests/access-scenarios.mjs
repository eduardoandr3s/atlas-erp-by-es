// Escenarios de administración de accesos. Los invoca tests/session.test.mjs con la aplicación, Auth y la base ya
// arrancadas, para no duplicar el arranque. Usan inicios de sesión propios y restauran los accesos de la semilla.
// Ver openspec/changes/archive/2026-12-31-add-access-administration/design.md, «Pruebas».
import assert from "node:assert/strict";

import pg from "pg";

import { runInContext } from "../src/server/transaction.ts";

export const visible = (html) =>
  html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "")
    .replace(/<!--.*?-->/g, "")
    .replace(/<link\b[^>]*>/g, "");

export async function accessScenarios(t, { call, login, choose, workspace, sql, ids, origin, databaseUrl, assertEvent, securityEvents, location, databaseLogs }) {
  const es = ids["ATLAS-ES"];
  const cl = ids["ATLAS-CL"];
  const value = (query) => sql(query);
  const userId = (name) => value(`select id from auth.users where email = '${name}@atlas.test'`);
  const membershipId = (name, company = es) =>
    value(`select m.id from public.memberships m join auth.users u on u.id = m.user_id where u.email = '${name}@atlas.test' and m.company_id = '${company}'`);
  const branchId = (code) => value(`select id from public.branches where code = '${code}'`);
  const roleId = (code, company = es) => value(`select id from public.roles where code = '${code}' and company_id = '${company}'`);
  const eventCount = async () => Number(await value("select count(*) from public.access_events"));
  const lastEvent = async () => JSON.parse(await value("select row_to_json(e) from public.access_events e order by occurred_at desc limit 1"));

  const [anaUser, brunoUser, diegoUser] = await Promise.all(["ana", "bruno", "diego"].map(userId));
  const [anaEs, brunoEs, brunoCl, carlaEs] = await Promise.all([membershipId("ana"), membershipId("bruno"), membershipId("bruno", cl), membershipId("carla")]);
  const [mad, bcn, scl] = await Promise.all(["MAD", "BCN", "SCL"].map(branchId));
  const [admin, consulta] = await Promise.all(["ADMIN", "CONSULTA"].map((code) => roleId(code)));

  const bruno = await login("bruno@atlas.test");
  await choose(bruno, es);
  const ana = await login("ana@atlas.test");
  await choose(ana, es);

  // Como las pantallas de Atlas ES. Un escenario declara otra sociedad con expected_company_id, o ninguna con null.
  const submit = (jar, form, options = {}) => {
    const fields = Object.entries({ expected_company_id: es, ...form }).filter(([, content]) => content !== null);
    return call("/access/actions", { jar, method: "POST", form: fields, ...options });
  };
  const page = async (jar, query = "") => {
    const response = await call(`/access${query}`, { jar });
    const html = visible(await response.text());
    // Todo formulario de la pantalla declara la sociedad mostrada, sea cual sea la acción.
    const forms = html.split("<form ").filter((part) => part.includes('action="/access/actions"'));
    for (const form of forms) assert.match(form.split("</form>")[0], /<input type="hidden" name="expected_company_id" value="[0-9a-f-]{36}"/);
    return { response, html };
  };
  // Fragmento de la pantalla de un miembro.
  const member = (html, id) => html.split("<article ").find((part) => part.includes(`data-member="${id}"`)) ?? "";
  const assertResult = async (response, result) => {
    assert.equal(response.status, 303);
    assert.equal(location(response), `${origin}/access?result=${result}`);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  };
  const assertRejected = async (jar, form, { result, event = "access.denied", options, ...fields }) => {
    const before = await eventCount();
    const response = await submit(jar, form, options);
    // Quien no administra vuelve a su área de trabajo: /access le respondería 404.
    if (fields.reason === "not_admin") assert.equal(location(response), `${origin}/workspace`);
    else await assertResult(response, result);
    assert.equal(await eventCount(), before, "Un rechazo no registra eventos de negocio.");
    return assertEvent(event, fields).at(-1);
  };

  await t.test("la pantalla muestra solo la sociedad activa a quien la administra", async () => {
    const { response, html } = await page(bruno);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control") ?? "", /private/);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    assert.match(html, /data-access-company="ATLAS-ES"/);
    assert.equal(html.match(/data-member=/g).length, 3);
    assert.match(member(html, anaEs), /ana@atlas\.test[\s\S]*Madrid/);
    assert.match(member(html, carlaEs), /data-status="revoked"[\s\S]*carla@atlas\.test · Revocada[\s\S]*recuperará estas delegaciones/);
    assert.match(member(html, brunoEs), /bruno@atlas\.test \(tú\)[\s\S]*Administración · Toda la sociedad/);
    assert.doesNotMatch(member(html, brunoEs), /<form/, "La propia membresía no tiene formularios.");
    // Ni el rol ni el ámbito vienen elegidos: un envío descuidado no concede la administración.
    const assignForm = member(html, anaEs).split('data-operation="assign_role"')[1];
    assert.match(assignForm, /<select name="role_id" required=""[^>]*><option value="" selected="">Elige un rol/);
    assert.match(assignForm, /<select name="branch_id" required=""[^>]*><option value="" selected="">Elige un ámbito/);
    assert.match(html, /Revocar membresía<span class="sr-only"> de ana@atlas\.test/);
    assert.match(html, /Autorizar una delegación extiende a ella los roles/);
    for (const foreign of ["Atlas CL", "Santiago", brunoCl, scl, await roleId("ADMIN", cl)]) assert.ok(!html.includes(foreign), foreign);
    assert.match((await workspace(bruno)).html, /href="\/access"/);
  });

  // Rechazo por sociedad distinta: sin efectos en ninguna sociedad, con aviso y con un único registro.
  const accessState = () =>
    value(`select md5(concat(
      (select string_agg(m::text, '|' order by m.id) from public.memberships m),
      (select string_agg(b::text, '|' order by b.membership_id, b.branch_id) from public.membership_branches b),
      (select string_agg(r::text, '|' order by r.id) from public.membership_roles r),
      (select string_agg(e::text, '|' order by e.id) from public.access_events e)))`);
  const mismatches = () => securityEvents().filter((record) => record.reason === "company_mismatch");
  // Un bloque de rechazos: cualquier cambio, aunque otro lo deshiciera, dejaría un evento de auditoría.
  const withoutEffects = async (work) => {
    const state = await accessState();
    await work();
    assert.equal(await accessState(), state, "Un rechazo no cambia accesos ni eventos.");
  };
  const assertMismatch = async (jar, form, expected) => {
    const count = mismatches().length;
    const response = await submit(jar, form);
    assert.equal(response.status, 303);
    assert.equal(location(response), `${origin}/company?notice=changed`);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    const records = mismatches().slice(count);
    assert.equal(records.length, 1);
    const { time, correlationId, ...record } = records[0];
    assert.ok(time);
    assert.match(correlationId, /^[0-9a-f-]{36}$/);
    assert.deepEqual(record, { type: "security", event: "access.denied", reason: "company_mismatch", ...expected });
  };
  const notice = async (jar, query = "?notice=changed") => {
    const response = await call(`/company${query}`, { jar });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control") ?? "", /private/);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    const html = visible(await response.text());
    const text = html.match(/<p role="alert" data-notice="changed"[^>]*>([\s\S]*?)<\/p>/)?.[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    return { html, text };
  };
  const adminCl = await roleId("ADMIN", cl);

  await t.test("un formulario abierto en otra sociedad no se aplica aunque se administren ambas", async () => {
    const tabs = bruno.clone();
    const { html } = await page(tabs);
    const forms = html.split("<form ").filter((part) => part.includes('action="/access/actions"'));
    assert.ok(forms.length >= 6, `Formularios en la pantalla: ${forms.length}`);
    for (const form of forms) assert.equal(form.split(`name="expected_company_id" value="${es}"`).length, 2, form.slice(0, 200));

    const appointed = await value(`insert into public.membership_roles (company_id, membership_id, role_id) values ('${cl}', '${brunoCl}', '${adminCl}') returning id`);
    try {
      await choose(tabs, cl);
      const opened = await page(tabs);
      assert.match(opened.html, /data-access-company="ATLAS-CL"/, "Bruno administra también Atlas CL.");
      assert.ok(opened.html.includes(`name="expected_company_id" value="${cl}"`));
      await withoutEffects(() =>
        assertMismatch(tabs, { operation: "add_membership", email: "diego@atlas.test" }, { action: "add_membership", user: brunoUser, company: cl, expected_company: es }),
      );
      assert.equal(await value(`select count(*) from public.memberships where user_id = '${diegoUser}'`), "0", "Diego no entra en ninguna sociedad.");
    } finally {
      await sql(`update public.membership_roles set revoked_at = now() where id = '${appointed}'`);
    }
  });

  await t.test("toda acción con la sociedad cambiada conduce al aviso", async () => {
    const tabs = bruno.clone();
    await choose(tabs, cl);
    const who = { user: brunoUser, company: cl, expected_company: es };
    const assignment = await value(`select id from public.membership_roles where membership_id = '${brunoEs}' and revoked_at is null`);
    const changed = [
      [{ operation: "add_membership", email: "diego@atlas.test" }, {}],
      [{ operation: "revoke_membership", membership_id: anaEs }, { target: anaEs }],
      [{ operation: "reactivate_membership", membership_id: carlaEs }, { target: carlaEs }],
      [{ operation: "authorize_branch", membership_id: anaEs, branch_id: bcn }, { target: anaEs, branch: bcn }],
      [{ operation: "remove_branch", membership_id: anaEs, branch_id: mad }, { target: anaEs, branch: mad }],
      [{ operation: "assign_role", membership_id: anaEs, role_id: consulta, branch_id: "company" }, { target: anaEs, role: consulta }],
      [{ operation: "revoke_assignment", assignment_id: assignment }, { target: assignment }],
      // El aviso prevalece sobre los datos no válidos.
      [{ operation: "add_membership", email: "sin-valor\0@atlas.test" }, {}],
      [{ operation: "assign_role", membership_id: "ana@atlas.test" }, {}],
      [{ operation: "drop_membership" }, { action: "unknown" }],
    ];
    await withoutEffects(async () => {
      for (const [form, logged] of changed) await assertMismatch(tabs, form, { action: form.operation, ...logged, ...who });
    });

    // Bruno no administra Atlas CL: el aviso le explica dónde está, en lugar de un 404.
    const { html, text } = await notice(tabs);
    assert.equal(text, "El formulario no se aplicó porque no correspondía a la sociedad activa. Ahora estás en Atlas CL. Elige con cuál quieres continuar.");
    assert.match(html, /data-company-code="ATLAS-ES"[\s\S]*data-company-code="ATLAS-CL"|data-company-code="ATLAS-CL"[\s\S]*data-company-code="ATLAS-ES"/);

    // De vuelta en la sociedad del formulario, se procesa con normalidad.
    await choose(tabs, es);
    await assertResult(await submit(tabs, { operation: "add_membership", email: "ana@atlas.test" }), "unchanged");
    assert.ok(!securityEvents().some((record) => JSON.stringify(record).includes("@")), "El registro no contiene correos.");
  });

  await t.test("la sociedad mostrada ausente, mal formada o falsificada solo sirve para rechazar", async () => {
    const revoke = { operation: "revoke_membership", membership_id: anaEs };
    const logged = { action: "revoke_membership", target: anaEs, user: brunoUser, company: es };
    const promote = { operation: "assign_role", membership_id: anaEs, role_id: admin, branch_id: "company" };
    await withoutEffects(async () => {
      for (const invalid of [null, "", "ATLAS-ES", "ana@atlas.test"]) await assertMismatch(bruno, { ...revoke, expected_company_id: invalid }, logged);
      await assertMismatch(bruno, { ...revoke, expected_company_id: null, company_id: es }, logged);

      // Ana no gana permisos declarando una sociedad u otra.
      await assertRejected(ana, promote, { result: "denied", reason: "not_admin", user: anaUser, company: es });
      await assertMismatch(ana, { ...promote, expected_company_id: cl }, { action: "assign_role", target: anaEs, role: admin, user: anaUser, company: es, expected_company: cl });
      await assertMismatch(ana, { ...promote, membership_id: brunoCl, role_id: adminCl, expected_company_id: cl }, { action: "assign_role", target: brunoCl, role: adminCl, user: anaUser, company: es, expected_company: cl });

      // Con una cookie manipulada prevalece la sociedad no válida: se descarta y no se registra como discrepancia.
      const count = mismatches().length;
      const forged = ana.clone();
      forged.cookies.set("atlas_company", cl);
      assert.equal(location(await submit(forged, revoke)), `${origin}/company/reset`);
      await call("/company/reset", { jar: forged });
      assert.ok(!forged.cookies.has("atlas_company"));
      assert.equal(mismatches().length, count);
      assert.ok(!("expected_company" in assertEvent("access.denied", { reason: "company", user: anaUser, company: cl, target: anaEs }).at(-1)));
    });
  });

  await t.test("un fallo de la base al rechazar conserva el aviso", async () => {
    // Volver a /access invitaría a repetir la operación en la sociedad equivocada (SR-MM-01).
    const tabs = bruno.clone();
    await choose(tabs, cl);
    const failures = () => securityEvents().filter((record) => record.event === "access.error");
    const previous = failures().length;
    await withoutEffects(async () => {
      await sql("revoke execute on function private.active_membership_id() from authenticated");
      try {
        assert.equal(location(await submit(tabs, { operation: "revoke_membership", membership_id: anaEs })), `${origin}/company?notice=changed`);
        // Con la misma sociedad se mantiene el resultado de error.
        await assertResult(await submit(tabs, { operation: "revoke_membership", membership_id: brunoCl, expected_company_id: cl }), "error");
      } finally {
        await sql("grant execute on function private.active_membership_id() to authenticated");
      }
    });
    const common = { type: "security", event: "access.error", reason: "unexpected", code: "42501", action: "revoke_membership", user: brunoUser, company: cl };
    assert.deepEqual(
      failures().slice(previous).map(({ time, correlationId, ...record }) => (assert.ok(time && correlationId), record)),
      [{ ...common, target: anaEs, expected_company: es }, { ...common, target: brunoCl }],
    );
  });

  await t.test("el aviso es un texto fijo y solo nombra una sociedad propia", async () => {
    const withoutName = "El formulario no se aplicó porque no correspondía a la sociedad activa. Elige con cuál quieres continuar.";
    for (const cookie of [null, cl, "%3Cscript%3Emarcador"]) {
      const jar = ana.clone();
      if (cookie) jar.cookies.set("atlas_company", cookie);
      else jar.cookies.delete("atlas_company");
      const { html, text } = await notice(jar);
      assert.equal(text, withoutName, String(cookie));
      assert.doesNotMatch(html, /Atlas CL|ATLAS-CL|marcador/);
    }
    for (const query of ["", "?notice=marcador", "?notice=%3Cscript%3Emarcador%3C/script%3E", "?notice=Changed", "?notice=changed&notice=marcador", "?notice[]=changed"]) {
      const { html } = await notice(bruno, query);
      assert.doesNotMatch(html, /marcador|data-notice|no se aplicó/, query);
    }
  });

  await t.test("sin permiso la pantalla responde como una ruta inexistente", async () => {
    const brunoInCl = bruno.clone();
    await choose(brunoInCl, cl);
    for (const [jar, user, company] of [[ana, anaUser, es], [brunoInCl, brunoUser, cl]]) {
      // Otros escenarios ya han generado denegaciones iguales: cuenta solo la de esta petición.
      const denials = () => securityEvents().filter((event) => event.event === "access.denied" && event.reason === "page" && event.user === user && event.company === company).length;
      const before = denials();
      const response = await call("/access", { jar });
      const html = await response.text();
      assert.equal(denials(), before + 1, "La denegación se registra una vez.");
      const missing = await call("/no-existe", { jar });
      assert.equal(response.status, 404);
      assert.equal(missing.status, 404);
      // Next.js entrega el 404 de notFound() en la carga RSC y el navegador lo completa: el HTML no es idéntico al de
      // una ruta inexistente, pero la página es la misma y no lleva título propio ni datos.
      assert.match(html, /NEXT_HTTP_ERROR_FALLBACK;404/);
      assert.match(visible(await missing.text()), /Página no encontrada/);
      assert.doesNotMatch(html, /Accesos|data-member|data-access-company|@atlas\.test/);
      for (const id of [anaEs, brunoEs, brunoCl, carlaEs]) assert.ok(!html.includes(id), "El 404 no contiene membresías.");
      assert.match(response.headers.get("cache-control") ?? "", /no-store/);
      assert.doesNotMatch((await workspace(jar)).html, /\/access/);
    }
    const anonymous = await call("/access");
    assert.match(location(anonymous), /\/login$/);
  });

  await t.test("el alta usa el correo de una cuenta existente y no lo registra", async () => {
    await assertResult(await submit(bruno, { operation: "add_membership", email: "  DIEGO@atlas.test " }), "applied");
    const diegoEs = await membershipId("diego");
    const { html } = await page(bruno, "?result=applied");
    assert.match(html, /role="status"[^>]*>Cambio aplicado\./);
    assert.match(member(html, diegoEs), /data-status="active"[\s\S]*diego@atlas\.test/);
    const diego = await login("diego@atlas.test");
    assert.equal(location(await choose(diego, es)), `${origin}/workspace`);
    await assertResult(await submit(bruno, { operation: "add_membership", email: "diego@atlas.test" }), "unchanged");
    await assertRejected(bruno, { operation: "add_membership", email: "nadie@atlas.test" }, { result: "no_account", event: "access.rejected", reason: "no_account", action: "add_membership", user: brunoUser, company: es });
    await assertRejected(bruno, { operation: "add_membership", email: "carla@atlas.test" }, { result: "membership_revoked", event: "access.rejected", reason: "membership_revoked" });
    assert.ok(!securityEvents().some((record) => JSON.stringify(record).includes("@")), "El registro no contiene correos.");
    // Diego pierde el acceso en la siguiente petición.
    await assertResult(await submit(bruno, { operation: "revoke_membership", membership_id: diegoEs }), "applied");
    assert.match(location((await workspace(diego)).response), /\/company\/reset$/);
  });

  await t.test("delegaciones y roles se aplican con su evento y la correlación de la petición", async () => {
    await assertResult(await submit(bruno, { operation: "authorize_branch", membership_id: anaEs, branch_id: bcn }), "applied");
    assert.match((await workspace(ana)).html, /data-branch-code="BCN"/);

    // Los campos ajenos y la correlación del cliente se ignoran.
    const chosen = "11111111-1111-4111-8111-111111111111";
    const before = await eventCount();
    const assign = { operation: "assign_role", membership_id: anaEs, role_id: consulta, branch_id: bcn };
    await assertResult(
      await submit(bruno, { ...assign, company_id: cl, actor_membership_id: anaEs, correlation_id: chosen }, { headers: { "x-atlas-correlation-id": chosen } }),
      "applied",
    );
    assert.equal(await eventCount(), before + 1);
    const event = await lastEvent();
    assert.deepEqual(
      { action: event.action, company: event.company_id, actor: event.actor_membership_id, membership: event.membership_id, branch: event.branch_id, role: event.role_id },
      { action: "role.assigned", company: es, actor: brunoEs, membership: anaEs, branch: bcn, role: consulta },
    );
    assert.match(event.correlation_id ?? "", /^[0-9a-f-]{36}$/);
    assert.notEqual(event.correlation_id, chosen);
    await assertResult(await submit(bruno, assign), "unchanged");
    assert.equal(await eventCount(), before + 1);

    const { html } = await page(bruno);
    assert.match(member(html, anaEs), /Consulta · Barcelona/);
    assert.match(member(html, anaEs), /Revocar<span class="sr-only"> Consulta en Barcelona a ana@atlas\.test/);
    assert.match(html, /data-event="role\.assigned"[\s\S]*?Rol asignado: ana@atlas\.test · Consulta · Barcelona · Por bruno@atlas\.test/);

    await assertResult(await submit(bruno, { operation: "revoke_assignment", assignment_id: event.assignment_id }), "applied");
    await assertResult(await submit(bruno, assign), "applied");
    await assertResult(await submit(bruno, { operation: "remove_branch", membership_id: anaEs, branch_id: bcn }), "applied");
    assert.equal((await lastEvent()).revoked_assignments, 1);
    assert.doesNotMatch((await workspace(ana)).html, /BCN/);
    assert.doesNotMatch(member((await page(bruno)).html, anaEs), /data-assignment=/);
  });

  await t.test("las denegaciones quedan registradas sin efectos", async () => {
    const foreign = await assertRejected(bruno, { operation: "revoke_membership", membership_id: brunoCl }, { result: "denied", reason: "not_found", action: "revoke_membership", target: brunoCl, user: brunoUser, company: es });
    assert.match(foreign.correlationId, /^[0-9a-f-]{36}$/);
    await assertRejected(bruno, { operation: "authorize_branch", membership_id: anaEs, branch_id: scl }, { result: "denied", reason: "not_found", target: anaEs, branch: scl });
    await assertRejected(bruno, { operation: "revoke_membership", membership_id: brunoEs }, { result: "denied", reason: "self", target: brunoEs });
    await assertRejected(ana, { operation: "assign_role", membership_id: anaEs, role_id: admin, branch_id: "company" }, { result: "denied", reason: "not_admin", action: "assign_role", target: anaEs, role: admin, user: anaUser });
    await assertRejected(bruno, { operation: "assign_role", membership_id: anaEs, role_id: consulta, branch_id: bcn }, { result: "branch_not_authorized", event: "access.rejected", reason: "branch_not_authorized" });
    await assertRejected(bruno, { operation: "authorize_branch", membership_id: carlaEs, branch_id: bcn }, { result: "inactive_target", event: "access.rejected", reason: "inactive_target" });

    // Sin sociedad activa el registro no la incluye: así no se confunde con el de una cookie manipulada (QA-MM-01).
    const withoutCompany = () => securityEvents().filter((record) => record.event === "access.denied" && record.reason === "company" && !record.company);
    const previous = withoutCompany().length;
    const noCompany = ana.clone();
    noCompany.cookies.delete("atlas_company");
    assert.equal(location(await submit(noCompany, { operation: "revoke_membership", membership_id: brunoEs })), `${origin}/company`);
    assert.deepEqual(withoutCompany().slice(previous).map((record) => record.user), [anaUser]);
    const forged = ana.clone();
    forged.cookies.set("atlas_company", cl);
    assert.equal(location(await submit(forged, { operation: "revoke_membership", membership_id: brunoCl })), `${origin}/company/reset`);
    assertEvent("access.denied", { reason: "company", user: anaUser, company: cl, target: brunoCl });
    assert.equal(location(await submit(undefined, { operation: "revoke_membership", membership_id: anaEs })), `${origin}/login`);
    assertEvent("access.denied", { reason: "session" });
    assert.equal(await value(`select count(*) from public.memberships where status = 'active' and id in ('${anaEs}', '${brunoEs}', '${brunoCl}')`), "3");
  });

  await t.test("rechaza otro origen y entradas no válidas", async () => {
    const revoke = { operation: "revoke_membership", membership_id: anaEs, expected_company_id: es };
    for (const options of [{ withOrigin: false }, { headers: { origin: "https://evil.example" } }]) {
      assert.equal((await submit(bruno, revoke, options)).status, 403);
    }
    assert.equal((await call("/access/actions", { jar: bruno })).status, 405);
    for (const form of [
      { ...revoke, membership_id: "ana@atlas.test" },
      { ...revoke, operation: "drop_membership" },
      { operation: "add_membership", email: "" },
      { operation: "add_membership", email: `${"a".repeat(250)}@atlas.test` },
      { operation: "add_membership", email: "ana\0@atlas.test" },
      { operation: "assign_role", membership_id: anaEs, role_id: consulta },
      { operation: "assign_role", membership_id: anaEs, role_id: consulta, branch_id: "" },
      { ...revoke, padding: "a".repeat(4096) },
    ]) {
      await assertRejected(bruno, form, { result: "invalid", reason: "invalid", user: brunoUser });
    }
    const raw = (body, headers = {}) =>
      fetch(`${origin}/access/actions`, { method: "POST", redirect: "manual", headers: { origin, cookie: bruno.header(), ...headers }, body, duplex: "half" });
    const multipart = new FormData();
    for (const [name, content] of Object.entries(revoke)) multipart.set(name, content);
    await assertResult(await raw(multipart), "invalid");
    await assertResult(await raw(JSON.stringify(revoke), { "content-type": "application/json" }), "invalid");
    // Sin Content-Length: el límite se aplica a lo leído.
    const chunked = new Blob([`${new URLSearchParams(revoke)}&padding=${"a".repeat(8192)}`]).stream();
    await assertResult(await raw(chunked, { "content-type": "application/x-www-form-urlencoded" }), "invalid");
    assert.equal(await value(`select status from public.memberships where id = '${anaEs}'`), "active");
    assert.ok(!securityEvents().some((record) => JSON.stringify(record).includes("@")));
  });

  await t.test("si el evento falla se revierte la operación y conserva la correlación de la petición", async () => {
    // El trigger escribe en el registro de PostgreSQL, que sobrevive a la reversión, la correlación que recibió la base.
    await sql(`create function public.test_fail_event() returns trigger language plpgsql as $$
      begin raise log 'correlacion-de-prueba %', new.correlation_id; raise exception 'fallo inyectado'; end $$;
      create trigger zz_test_fail before insert on public.access_events for each row execute function public.test_fail_event()`);
    let record;
    try {
      record = await assertRejected(bruno, { operation: "revoke_membership", membership_id: anaEs }, { result: "error", event: "access.error", reason: "unexpected", code: "P0001", target: anaEs });
    } finally {
      await sql("drop trigger zz_test_fail on public.access_events; drop function public.test_fail_event()");
    }
    assert.equal(await value(`select status from public.memberships where id = '${anaEs}'`), "active");
    assert.ok((await databaseLogs()).includes(`correlacion-de-prueba ${record.correlationId}`), "La base debe recibir la correlación de la petición.");
  });

  await t.test("el resultado de la URL nunca se refleja", async () => {
    for (const query of ["?result=%3Cscript%3Emarcador%3C/script%3E", "?result=marcador", "?result=applied&result=marcador", "?result=constructor"]) {
      const { response, html } = await page(bruno, query);
      assert.equal(response.status, 200);
      assert.doesNotMatch(html, /marcador|data-result/, query);
    }
    assert.match((await page(bruno, "?result=denied")).html, /role="alert"[^>]*>No se puede realizar esa operación\./);
  });

  await t.test("el permiso retirado con el formulario abierto se aplica en el envío", async () => {
    const revoke = `update public.membership_roles set revoked_at = now() where membership_id = '${brunoEs}' and revoked_at is null`;
    await sql(revoke);
    try {
      await assertRejected(bruno, { operation: "revoke_membership", membership_id: anaEs }, { result: "denied", reason: "not_admin", target: anaEs, user: brunoUser });
      assert.equal((await page(bruno)).response.status, 404);
    } finally {
      await sql(`insert into public.membership_roles (company_id, membership_id, role_id) values ('${es}', '${brunoEs}', '${admin}')`);
    }
    assert.equal((await page(bruno)).response.status, 200);
    // Quien administra no trabaja por ello en todas las delegaciones: /workspace solo lista las autorizadas.
    await sql(`delete from public.membership_branches where membership_id = '${brunoEs}' and branch_id = '${bcn}'`);
    try {
      const { html } = await workspace(bruno);
      assert.deepEqual([...html.matchAll(/data-branch-code="([^"]+)"/g)].map((match) => match[1]), ["MAD"]);
    } finally {
      await sql(`insert into public.membership_branches (company_id, membership_id, branch_id) values ('${es}', '${brunoEs}', '${bcn}')`);
    }
  });

  await t.test("las operaciones simultáneas de una sociedad se serializan", async () => {
    // Sociedad propia, para no alterar la semilla. Bruno y Diego la administran, y Ana es miembro sin permiso.
    const company = await value(
      "insert into public.companies (code, name, country_code, currency_code, time_zone) values ('SERIAL', 'Serialización', 'ES', 'EUR', 'Europe/Madrid') returning id",
    );
    const role = await value(`insert into public.roles (company_id, code, name) values ('${company}', 'ADMIN', 'Administración') returning id`);
    await sql(`insert into public.role_permissions (company_id, role_id, permission_code) values ('${company}', '${role}', 'access.manage')`);
    const members = {};
    for (const [name, user] of Object.entries({ bruno: brunoUser, diego: diegoUser, ana: anaUser })) {
      members[name] = await value(`insert into public.memberships (company_id, user_id) values ('${company}', '${user}') returning id`);
    }
    const appoint = (name) =>
      value(`insert into public.membership_roles (company_id, membership_id, role_id) values ('${company}', '${members[name]}', '${role}') returning id`);
    const assignments = { bruno: await appoint("bruno"), diego: await appoint("diego") };

    const clients = [0, 1].map(() => new pg.Client({ connectionString: databaseUrl }));
    await Promise.all(clients.map((client) => client.connect()));
    const [first, second] = clients;
    const run = (client, user, text, id, hold = async () => {}) =>
      runInContext(client, { userId: user, companyId: company }, async (db) => {
        const [row] = await db.query(text, [id]);
        await hold();
        return row.outcome;
      });
    const revokeMembership = "select private.admin_revoke_membership($1) as outcome";
    const revokeAssignment = "select private.admin_revoke_assignment($1) as outcome";
    const { rows } = await second.query("select pg_backend_pid() as pid");
    const waiting = async () => {
      for (let attempt = 0; attempt < 40; attempt += 1) {
        if ((await value(`select cardinality(pg_blocking_pids(${rows[0].pid}))`)) !== "0") return;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      assert.fail("La segunda operación no esperó a la primera.");
    };
    // Bruno opera y retiene la transacción; Diego intenta lo mismo contra Bruno y espera hasta la confirmación.
    const collide = async (text, target, counterTarget) => {
      let pending;
      const winner = await run(first, brunoUser, text, target, async () => {
        pending = run(second, diegoUser, text, counterTarget);
        await waiting();
      });
      assert.deepEqual(winner, { result: "applied", healthy: true });
      const loser = await pending;
      assert.equal(loser.error?.message, "atlas.access:not_admin");
      assert.equal(loser.error?.code, "42501");
    };
    const status = (name) => value(`select status from public.memberships where id = '${members[name]}'`);
    const restoreDiego = async () => {
      await sql(`update public.memberships set status = 'active', revoked_at = null where id = '${members.diego}'`);
      assignments.diego = await appoint("diego");
    };
    try {
      // Dos administradores que se revocan entre sí la membresía o el rol.
      await collide(revokeMembership, members.diego, members.bruno);
      assert.deepEqual([await status("bruno"), await status("diego")], ["active", "revoked"]);
      await restoreDiego();
      await collide(revokeAssignment, assignments.diego, assignments.bruno);
      assert.equal(await value(`select revoked_at is null from public.membership_roles where id = '${assignments.bruno}'`), "t");

      // Quien no administra se rechaza sin esperar el bloqueo que retiene un administrador.
      let elapsed;
      let denied;
      await run(first, brunoUser, revokeMembership, members.diego, async () => {
        const started = performance.now();
        denied = await run(second, anaUser, revokeMembership, members.bruno);
        elapsed = performance.now() - started;
      });
      assert.equal(denied.error?.message, "atlas.access:not_admin");
      assert.ok(elapsed < 1000, `El rechazo esperó ${elapsed} ms.`);

      // Una transacción abierta antes que otra no adelanta su evento: el instante sigue el orden de los cambios.
      await restoreDiego();
      const ordered = await runInContext(second, { userId: diegoUser, companyId: company }, async (db) => {
        await db.query("select 1 as ready", []);
        assert.deepEqual(await run(first, brunoUser, revokeMembership, members.ana), { result: "applied", healthy: true });
        const [row] = await db.query("select private.admin_reactivate_membership($1) as outcome", [members.ana]);
        return row.outcome;
      });
      assert.deepEqual(ordered, { result: "applied", healthy: true });
      assert.equal(
        await value(`select string_agg(action, ',' order by occurred_at) from public.access_events where membership_id = '${members.ana}'`),
        "membership.revoked,membership.reactivated",
      );
      await sql(`update public.memberships set status = 'revoked', revoked_at = now() where id = '${members.diego}'`);

      // Con un tercer administrador, el revocado tampoco puede completar su operación.
      await restoreDiego();
      await appoint("ana");
      await collide(revokeMembership, members.diego, members.bruno);
      assert.deepEqual([await status("bruno"), await status("diego"), await status("ana")], ["active", "revoked", "active"]);
    } finally {
      await Promise.all(clients.map((client) => client.end()));
      await sql(`update public.memberships set status = 'revoked', revoked_at = now() where company_id = '${company}' and status = 'active'`);
    }
  });

  assert.equal(await value(`select string_agg(b.code, ',') from public.membership_branches mb join public.branches b on b.id = mb.branch_id where mb.membership_id = '${anaEs}'`), "MAD");
  assert.equal(await value(`select branch_id from public.membership_branches where membership_id = '${anaEs}'`), mad);
}
