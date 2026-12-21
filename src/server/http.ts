import "server-only";

import { NextResponse } from "next/server";

import type { AppConfig } from "./config-rules.ts";
import { logSecurityEvent } from "./security-log.ts";

export const companyCookie = "atlas_company";

// CSRF: cada POST exige el origen configurado. Sin configuración, todo POST se rechaza (SR-D-08).
export function rejectForeignOrigin(request: Request, config: AppConfig | null, correlationId?: string): Response | null {
  const origin = request.headers.get("origin");
  if (config && origin === config.appOrigin) return null;
  logSecurityEvent("origin.rejected", { reason: config ? (origin ? "foreign" : "missing") : "unconfigured", correlationId });
  return new Response(null, { status: 403 });
}

// Redirección 303 construida desde el origen configurado, nunca desde la cabecera Host.
export function seeOther(config: AppConfig, path: `/${string}`): NextResponse {
  return NextResponse.redirect(new URL(path, config.appOrigin), 303);
}

export function companyCookieOptions(config: AppConfig) {
  return { httpOnly: true, sameSite: "lax" as const, path: "/", secure: config.secureCookies };
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseUuid(value: unknown): string | null {
  return typeof value === "string" && uuidPattern.test(value) ? value.toLowerCase() : null;
}
