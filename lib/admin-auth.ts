/**
 * Admin session auth, verified on the server only.
 *
 * - The password comes from the ADMIN_PASSWORD env var (never in code).
 * - The cookie holds a signed, expiring token `<expiresAt>.<hmac>`, not the
 *   password. The HMAC key is derived from ADMIN_PASSWORD, so rotating the
 *   password invalidates every session.
 * - Uses Web Crypto so it works in both `proxy.ts` and Node route handlers.
 * - If ADMIN_PASSWORD is missing, everything fails closed.
 */
export const ADMIN_COOKIE_NAME = "admin_session";
export const ADMIN_SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 hours

const encoder = new TextEncoder();

function getSecret(): string | null {
  const secret = process.env.ADMIN_PASSWORD;
  return secret && secret.length > 0 ? secret : null;
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

/** Constant-time comparison of two equal-or-different length byte arrays. */
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(`admin-session:${secret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

/** Compares the submitted password with ADMIN_PASSWORD in constant time. */
export async function checkAdminPassword(input: unknown): Promise<boolean> {
  const secret = getSecret();
  if (!secret || typeof input !== "string") return false;
  // Hash both sides so length differences don't leak through timing.
  return timingSafeEqual(await sha256(input), await sha256(secret));
}

export async function createSessionToken(): Promise<string | null> {
  const secret = getSecret();
  if (!secret) return null;
  const expiresAt = String(Math.floor(Date.now() / 1000) + ADMIN_SESSION_TTL_SECONDS);
  return `${expiresAt}.${await hmacHex(secret, expiresAt)}`;
}

export async function verifySessionToken(token: string | undefined): Promise<boolean> {
  const secret = getSecret();
  if (!secret || !token) return false;
  const [expiresAt, signature, ...rest] = token.split(".");
  if (!expiresAt || !signature || rest.length > 0) return false;
  if (!/^\d{1,12}$/.test(expiresAt)) return false;
  if (Number(expiresAt) < Math.floor(Date.now() / 1000)) return false;
  const expected = await hmacHex(secret, expiresAt);
  return timingSafeEqual(encoder.encode(signature), encoder.encode(expected));
}

/** For route handlers: true only with a valid admin session cookie. */
export async function isAdminRequest(request: Request): Promise<boolean> {
  const header = request.headers.get("cookie") ?? "";
  const match = header
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${ADMIN_COOKIE_NAME}=`));
  return verifySessionToken(match?.slice(ADMIN_COOKIE_NAME.length + 1));
}

export function getClientIp(headers: Headers): string {
  return (
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip") ||
    "unknown"
  );
}
