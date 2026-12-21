import { cookies } from "next/headers";

import { createAuthClient, writableCookieStore } from "@/server/auth";
import { getConfig } from "@/server/config";
import { companyCookie, rejectForeignOrigin, seeOther } from "@/server/http";
import { loginLimiter } from "@/server/limiter-instance";
import type { EvaluationOutcome } from "@/server/login-limiter";
import { accountKey, correlationIdFor, logSecurityEvent, normalizeEmail } from "@/server/security-log";

// Todas las respuestas de fallo tardan al menos esto, más una variación pequeña, para no distinguir por tiempo
// una cuenta existente (que paga bcrypt) de una inexistente (SR-D-04).
const minimumFailureMs = 700;

async function padFailure(started: number) {
  const target = minimumFailureMs + Math.floor(Math.random() * 100);
  const elapsed = Date.now() - started;
  if (elapsed < target) await new Promise((resolve) => setTimeout(resolve, target - elapsed));
}

export async function POST(request: Request) {
  const started = Date.now();
  const correlationId = correlationIdFor(request);
  const config = getConfig();
  const rejected = rejectForeignOrigin(request, config, correlationId);
  if (rejected || !config) return rejected ?? new Response(null, { status: 403 });

  const cookieStore = await cookies();
  // Un inicio de sesión descarta la sociedad del usuario anterior (SR-D-09).
  cookieStore.delete(companyCookie);

  const form = await request.formData().catch(() => null);
  const email = form?.get("email");
  const password = form?.get("password");
  const valid =
    typeof email === "string" && typeof password === "string" && email.length <= 254 && email.includes("@") && password.length > 0 && password.length <= 1024;
  const account = typeof email === "string" ? accountKey(email, config.hmacKey) : "";

  let code = "invalid_input";
  let userId = "";
  const attempt = valid
    ? await loginLimiter.attempt(account, async (): Promise<EvaluationOutcome> => {
        try {
          const supabase = createAuthClient(config, await writableCookieStore());
          const { data, error } = await supabase.auth.signInWithPassword({ email: normalizeEmail(email), password });
          if (!error) {
            userId = data.user?.id ?? "";
            return "success";
          }
          code = error.code ?? String(error.status ?? "unknown");
          // 400 incluye credenciales no válidas y usuario bloqueado: Auth evaluó el intento.
          return error.status === 400 ? "failure" : "error";
        } catch {
          code = "exception";
          return "error";
        }
      })
    : null;

  if (attempt?.outcome === "success") {
    logSecurityEvent("login.success", { account, user: userId, correlationId });
    return seeOther(config, "/company");
  }
  if (attempt?.outcome === "limited") {
    logSecurityEvent("login.limited", { account, reason: attempt.reason, correlationId });
  } else {
    if (attempt && attempt.storeFull) logSecurityEvent("limiter.store_full", { correlationId });
    logSecurityEvent("login.failure", { account, code, result: attempt?.outcome ?? "invalid", correlationId });
  }
  // Misma respuesta para cualquier fallo: credenciales, usuario bloqueado, límite o error de Auth.
  await padFailure(started);
  return seeOther(config, "/login?error=1");
}
