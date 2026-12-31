import type { NextConfig } from "next";

// Next.js inserta scripts en línea con la carga RSC, así que la política admite 'unsafe-inline' en scripts.
// En desarrollo, la recarga en caliente necesita además 'unsafe-eval'. frame-ancestors impide incrustar la
// aplicación en marcos ajenos (SR-D-08); form-action limita los formularios al propio origen.
const scriptSources = process.env.NODE_ENV === "development" ? "'self' 'unsafe-inline' 'unsafe-eval'" : "'self' 'unsafe-inline'";
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src ${scriptSources}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
];

const config: NextConfig = {
  devIndicators: false,
  // Mantener AGENTS.md bajo control del proyecto durante el desarrollo.
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Páginas con datos privados: nunca en cachés compartidas.
      ...["/login", "/company", "/workspace", "/access", "/access/actions"].map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      })),
    ];
  },
};

export default config;
