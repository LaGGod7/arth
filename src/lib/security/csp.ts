/**
 * Content-Security-Policy. Next.js adds small inline scripts of its own, so scripts and styles allow
 * 'unsafe-inline' (a nonce-based policy would force every page to render dynamically). Everything else
 * is locked down: no plugins, no framing, no foreign form targets, no foreign connections, and images only
 * from this site, the OpenStreetMap tiles the branch map draws and Cloudinary.
 * Set CSP_REPORT_ONLY=true to log violations without blocking while checking a new deployment.
 */
export function buildCsp({ dev = false }: { dev?: boolean } = {}): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", "https://*.tile.openstreetmap.org", "https://res.cloudinary.com"],
    "font-src": ["'self'", "data:"],
    "connect-src": ["'self'", ...(dev ? ["ws:", "wss:"] : [])],
    "media-src": ["'self'", "blob:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
    ...(dev ? {} : { "upgrade-insecure-requests": [] }),
  };
  return Object.entries(directives)
    .map(([name, values]) => (values.length ? `${name} ${values.join(" ")}` : name))
    .join("; ");
}

export function cspHeader(env: { NODE_ENV?: string; CSP_REPORT_ONLY?: string }) {
  return {
    key: env.CSP_REPORT_ONLY === "true" ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy",
    value: buildCsp({ dev: env.NODE_ENV !== "production" }),
  };
}
