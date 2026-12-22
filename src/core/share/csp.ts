// VN-GEN-009, ADR-0005: the app's Content Security Policy, set as a meta tag by the build (vite.config.ts) on the app
// page and on the preset preview pages (og.ts). Nothing but the app's own origin; no inline or evaluated script.
// VN-WEB-007: no frame-ancestors, on purpose. Any site may put the app in an iframe (?embed=1), and browsers ignore that
// directive in a meta tag anyway; a host that sets headers must not send one, nor X-Frame-Options.
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "connect-src 'self'",
  "img-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");
