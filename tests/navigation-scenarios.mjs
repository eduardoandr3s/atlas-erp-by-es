// Escenarios del marco común, el menú y la página 404. Los invoca tests/session.test.mjs con la aplicación, Auth y la
// base ya arrancadas. Usan inicios de sesión propios y restauran los accesos de la semilla.
// Ver openspec/changes/add-contextual-navigation/specs/contextual-navigation/spec.md.
import assert from "node:assert/strict";

import { screens } from "../src/server/screens.ts";
import { visible } from "./access-scenarios.mjs";

// Resultado esperado escrito a mano, sin derivarlo de screens.ts: un permiso mal declarado allí abriría a la vez el
// menú y la pantalla, y una comparación entre ambos no lo detectaría (SR-D-01). Una pantalla nueva se añade aquí.
const expectedStatus = {
  "/workspace": { "bruno en ATLAS-ES": 200, "bruno en ATLAS-CL": 200, "ana en ATLAS-ES": 200 },
  "/access": { "bruno en ATLAS-ES": 200, "bruno en ATLAS-CL": 404, "ana en ATLAS-ES": 404 },
};

export async function navigationScenarios(t, { call, login, choose, sql, ids, origin, location, assertEvent, securityEvents }) {
  const es = ids["ATLAS-ES"];
  const cl = ids["ATLAS-CL"];
  const paths = Object.keys(expectedStatus);
  const emails = { ana: "ana@atlas.test", bruno: "bruno@atlas.test", diego: "diego@atlas.test" };

  // Solo el HTML que se ve sin ejecutar JavaScript.
  const open = async (jar, path) => {
    const response = await call(path, { jar });
    const raw = await response.text();
    return { response, raw, html: visible(raw) };
  };
  const frame = (html) => {
    const header = html.match(/<header\b[\s\S]*?<\/header>/)?.[0] ?? "";
    const entries = [...header.matchAll(/<a href="([^"]+)" data-menu="[^"]+"( aria-current="page")?[^>]*>([^<]+)<\/a>/g)];
    return {
      company: header.match(/data-active-company="([^"]+)"/)?.[1],
      user: header.match(/data-user="true"[^>]*>([^<]+)</)?.[1],
      menu: entries.map(([, path, , label]) => `${path} ${label}`),
      current: entries.filter(([, , current]) => current).map(([, path]) => path),
      change: /<a href="\/company"[^>]*>Cambiar de sociedad<\/a>/.test(header),
      logout: /<form action="\/auth\/logout" method="post">/.test(header),
    };
  };
  // Marca con la que Next.js indica al navegador que muestre la página 404. No aparece en una respuesta normal.
  const notFoundMark = /NEXT_HTTP_ERROR_FALLBACK;404/;
  const noFrame = (text, message) => assert.doesNotMatch(text, /data-active-company|data-menu|data-user|@atlas\.test/, message);
  const membership = (email, company) =>
    sql(`select m.id from public.memberships m join auth.users u on u.id = m.user_id where u.email = '${email}' and m.company_id = '${company}'`);
  const both = ["/workspace Área de trabajo", "/access Accesos"];
  const basic = ["/workspace Área de trabajo"];

  const bruno = await login(emails.bruno);
  await choose(bruno, es);
  const ana = await login(emails.ana);
  await choose(ana, es);
  const brunoCl = bruno.clone();
  await choose(brunoCl, cl);
  const [brunoEs, anaEs, adminEs] = await Promise.all([
    membership(emails.bruno, es),
    membership(emails.ana, es),
    sql(`select id from public.roles where code = 'ADMIN' and company_id = '${es}'`),
  ]);
  const people = { "bruno en ATLAS-ES": bruno, "bruno en ATLAS-CL": brunoCl, "ana en ATLAS-ES": ana };

  await t.test("cada pantalla de sociedad muestra el mismo marco completo sin JavaScript", async () => {
    for (const path of paths) {
      const { response, html } = await open(bruno, path);
      assert.equal(response.status, 200, path);
      assert.match(response.headers.get("cache-control") ?? "", /private.*no-store/, path);
      assert.deepEqual(frame(html), { company: "ATLAS-ES", user: emails.bruno, menu: both, current: [path], change: true, logout: true }, path);
      // Saltar al contenido es el primer control, y su destino existe y puede recibir el foco.
      assert.match(html, /<body[^>]*>(?:(?!<a |<button|<input|<select)[\s\S])*<a href="#content"[^>]*>Saltar al contenido<\/a>/, path);
      assert.match(html, /<main id="content" tabindex="-1"/i, path);
      assert.equal(html.match(/<nav aria-label="Principal"/g)?.length, 1, path);
      assert.equal(html.match(/<main\b/g)?.length, 1, path);
      assert.equal(html.match(/<h1\b/g)?.length, 1, path);
    }
  });

  await t.test("el menú ofrece exactamente las pantallas que se pueden abrir", async () => {
    assert.deepEqual(paths.toSorted(), Object.values(screens).map(({ path }) => path).toSorted(), "Añade la pantalla a expectedStatus.");
    for (const [person, jar] of Object.entries(people)) {
      const { menu } = frame((await open(jar, "/workspace")).html);
      const opened = [];
      for (const path of paths) {
        const { status } = (await open(jar, path)).response;
        assert.equal(status, expectedStatus[path][person], `${path} para ${person}`);
        if (status === 200) opened.push(path);
      }
      assert.deepEqual(menu.map((entry) => entry.split(" ")[0]), opened, person);
    }
    assertEvent("access.denied", { reason: "page", company: cl });
  });

  await t.test("el marco y el contenido siguen a la sociedad activa", async () => {
    const jar = bruno.clone();
    await choose(jar, cl);
    const { raw, html } = await open(jar, "/workspace");
    assert.deepEqual(frame(html), { company: "ATLAS-CL", user: emails.bruno, menu: basic, current: ["/workspace"], change: true, logout: true });
    assert.doesNotMatch(raw, /Atlas ES|ATLAS-ES|Madrid|Barcelona|\/access/);
  });

  await t.test("una sociedad ajena no produce marco ni revela su nombre", async () => {
    const forged = ana.clone();
    forged.cookies.set("atlas_company", cl);
    for (const path of paths) {
      const { response, raw } = await open(forged.clone(), path);
      assert.equal(response.status, 307, path);
      assert.match(location(response), /\/company\/reset$/, path);
      noFrame(raw, path);
      assert.doesNotMatch(raw, /Atlas CL|ATLAS-CL/, path);
    }
  });

  await t.test("peticiones simultáneas por la misma conexión no mezclan personas ni sociedades", async () => {
    const requests = Array.from({ length: 4 }, () => [[ana, "ATLAS-ES", emails.ana], [brunoCl, "ATLAS-CL", emails.bruno], [bruno, "ATLAS-ES", emails.bruno]]).flat();
    await Promise.all(
      requests.map(async ([jar, company, email]) => {
        const { raw, html } = await open(jar, "/workspace");
        const shown = frame(html);
        assert.deepEqual([shown.company, shown.user], [company, email]);
        assert.deepEqual([...new Set(raw.match(/[a-z]+@atlas\.test/g))], [email], "Solo aparece el correo propio.");
      }),
    );
  });

  await t.test("el nombre de la sociedad se muestra como texto", async () => {
    await sql(`update public.companies set name = 'Atlas <b>ES</b> <script>marcador</script>' where id = '${es}'`);
    try {
      for (const path of ["/workspace", "/access", "/company"]) {
        const { html } = await open(bruno, path);
        assert.match(html, /Atlas &lt;b&gt;ES&lt;\/b&gt; &lt;script&gt;marcador&lt;\/script&gt;/, path);
        assert.doesNotMatch(html, /<b>ES|<script>marcador/, path);
      }
    } finally {
      await sql(`update public.companies set name = 'Atlas ES' where id = '${es}'`);
    }
  });

  await t.test("retirar el rol cierra la pantalla y la quita del menú en la siguiente petición", async () => {
    assert.deepEqual(frame((await open(bruno, "/access")).html).menu, both);
    await sql(`update public.membership_roles set revoked_at = now() where membership_id = '${brunoEs}' and revoked_at is null`);
    try {
      const { response, raw } = await open(bruno, "/access");
      assert.equal(response.status, 404);
      noFrame(raw);
      assert.deepEqual(frame((await open(bruno, "/workspace")).html).menu, basic);
    } finally {
      await sql(`insert into public.membership_roles (company_id, membership_id, role_id) values ('${es}', '${brunoEs}', '${adminEs}')`);
    }
    assert.deepEqual(frame((await open(bruno, "/workspace")).html).menu, both);
  });

  await t.test("conceder el rol abre la pantalla sin volver a iniciar sesión, pero no si se limita a una delegación", async () => {
    const madrid = await sql(`select id from public.branches where code = 'MAD' and company_id = '${es}'`);
    for (const [branch, status, menu] of [[`'${madrid}'`, 404, basic], ["null", 200, both]]) {
      await sql(`insert into public.membership_roles (company_id, membership_id, role_id, branch_id) values ('${es}', '${anaEs}', '${adminEs}', ${branch})`);
      try {
        assert.deepEqual(frame((await open(ana, "/workspace")).html).menu, menu, branch);
        assert.equal((await open(ana, "/access")).response.status, status, branch);
      } finally {
        await sql(`update public.membership_roles set revoked_at = now() where membership_id = '${anaEs}' and revoked_at is null`);
      }
    }
    assert.deepEqual(frame((await open(ana, "/workspace")).html).menu, basic);
  });

  await t.test("revocar la membresía con la pantalla abierta lleva a elegir sociedad sin datos", async () => {
    await sql(`update public.memberships set status = 'revoked', revoked_at = now() where id = '${brunoEs}'`);
    try {
      for (const path of paths) {
        const { response, raw } = await open(bruno, path);
        assert.match(location(response), /\/company\/reset$/, path);
        noFrame(raw, path);
        assert.doesNotMatch(raw, /Atlas ES|ATLAS-ES/, path);
      }
      const { html } = await open(bruno, "/company");
      assert.doesNotMatch(html, /ATLAS-ES|data-current/);
      assert.match(html, /ATLAS-CL/);
    } finally {
      await sql(`update public.memberships set status = 'active', revoked_at = null where id = '${brunoEs}'`);
      await sql(`insert into public.membership_roles (company_id, membership_id, role_id) values ('${es}', '${brunoEs}', '${adminEs}')`);
    }
    assert.equal((await open(bruno, "/access")).response.status, 200);
  });

  await t.test("la elección de sociedad identifica a la persona y permite continuar en la actual", async () => {
    const { html } = await open(bruno, "/company");
    assert.deepEqual(frame(html), { company: undefined, user: emails.bruno, menu: [], current: [], change: false, logout: true });
    assert.deepEqual([...html.matchAll(/data-current="([^"]+)"/g)].map(([, code]) => code), ["ATLAS-ES"]);
    const forms = Object.fromEntries(html.split("<form ").filter((part) => part.includes("data-company-code")).map((part) => [part.match(/data-company-code="([^"]+)"/)[1], part.split("</form>")[0]]));
    assert.match(forms["ATLAS-ES"], /Actual[\s\S]*<button[^>]*>Continuar<span[^>]*> Atlas ES<\/span><\/button>/);
    assert.match(forms["ATLAS-CL"], /<button[^>]*>Elegir<span[^>]*> Atlas CL<\/span><\/button>/);
    assert.doesNotMatch(forms["ATLAS-CL"], /Actual/);
    const jar = bruno.clone();
    assert.equal(location(await choose(jar, forms["ATLAS-ES"].match(/name="company_id" value="([^"]+)"/)[1])), `${origin}/workspace`);
    assert.equal(frame((await open(jar, "/workspace")).html).company, "ATLAS-ES");

    for (const value of [cl, "no-es-un-uuid"]) {
      const forged = ana.clone();
      forged.cookies.set("atlas_company", value);
      const { raw, html } = await open(forged, "/company");
      assert.match(html, /ATLAS-ES/);
      assert.doesNotMatch(html, /data-current|Actual|Continuar/, value);
      assert.doesNotMatch(raw, /ATLAS-CL|Atlas CL/, value);
    }

    const diego = await open(await login(emails.diego), "/company");
    assert.match(diego.html, /No tienes acceso a ninguna sociedad/);
    assert.deepEqual(frame(diego.html), { company: undefined, user: emails.diego, menu: [], current: [], change: false, logout: true });
  });

  await t.test("una pantalla denegada y una ruta inexistente muestran la misma página", async () => {
    const title = (raw) => raw.match(/<title>([^<]*)<\/title>/)?.[1];
    for (const jar of [ana, brunoCl]) {
      const [denied, missing] = await Promise.all([open(jar, "/access"), open(jar, "/no-existe")]);
      for (const { response, raw } of [denied, missing]) {
        assert.equal(response.status, 404);
        noFrame(raw);
        assert.doesNotMatch(raw, /Atlas ES|Atlas CL|Accesos de|This page could not be found/);
      }
      assert.equal(title(denied.raw), title(missing.raw));
      // La inexistente llega en el HTML. En la denegada, Next.js solo envía esta marca y el navegador muestra el mismo
      // not-found.tsx, el único que admite static.test.ts. Buscar su texto no probaría nada: va en todas las páginas.
      assert.match(denied.raw, notFoundMark);
      assert.match(missing.html, /<h1[^>]*>Página no encontrada<\/h1>[\s\S]*La dirección no existe o no tienes acceso a ella con la sociedad activa\./);
      assert.match(missing.html, /<a href="\/workspace"[^>]*>Ir al área de trabajo<\/a>[\s\S]*<a href="\/company"[^>]*>Cambiar de sociedad<\/a>/);
    }
    const anonymous = await open(undefined, "/no-existe");
    assert.equal(anonymous.response.status, 404);
    for (const [, path] of anonymous.html.matchAll(/<a href="([^"]+)"/g)) assert.match(location(await call(path)), /\/login$/, path);
  });

  await t.test("la carga interna de una pantalla denegada no contiene datos", async () => {
    // Next.js redirige primero a la misma ruta con ?_rsc: sin seguirla, la prueba miraría un cuerpo vacío (SR-D-13).
    const load = async (jar) => {
      let path = "/access";
      for (let hop = 0; hop < 3; hop += 1) {
        const response = await call(path, { jar, headers: { rsc: "1" } });
        if (response.status < 300 || response.status >= 400) {
          assert.match(response.headers.get("content-type") ?? "", /^text\/x-component/);
          return response.text();
        }
        const target = new URL(location(response), origin);
        assert.equal(target.pathname, "/access", "La carga interna debe permanecer en la pantalla.");
        path = `${target.pathname}${target.search}`;
      }
      return assert.fail("Demasiadas redirecciones.");
    };
    const allowed = await load(bruno);
    for (const text of ["Accesos de ", "data-member", "data-active-company", "ana@atlas.test"]) assert.ok(allowed.includes(text), `Control: ${text}`);
    assert.doesNotMatch(allowed, notFoundMark);
    for (const jar of [ana, brunoCl]) {
      const denied = await load(jar);
      assert.match(denied, notFoundMark);
      noFrame(denied);
      assert.doesNotMatch(denied, /Accesos|data-member|Atlas ES|Atlas CL/);
    }
  });

  await t.test("la portada lleva a donde corresponde según la sesión", async () => {
    const home = await open(bruno, "/");
    noFrame(home.raw, "La portada no lee la sesión.");
    const [, entry] = home.html.match(/<a href="([^"]+)"[^>]*>Entrar<\/a>/);
    assert.match(location(await call(entry)), /\/login$/);
    assert.match(location(await call(entry, { jar: await login(emails.bruno) })), /\/company$/);
    assert.equal((await call(entry, { jar: bruno })).status, 200);
  });

  assert.ok(!JSON.stringify(securityEvents()).includes("@"), "El correo no llega al registro de seguridad.");
}
