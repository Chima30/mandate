import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export const OWNER_SESSION_COOKIE = "mandate_owner_session";
const SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour

// Ephemeral fallback secret per server process if OWNER_SESSION_SECRET is not set
const FALLBACK_SESSION_SECRET = crypto.randomBytes(32).toString("hex");

function getSigningSecret(): string {
  return (
    process.env.OWNER_SESSION_SECRET?.trim() ||
    process.env.OWNER_ADMIN_TOKEN?.trim() ||
    FALLBACK_SESSION_SECRET
  );
}

export function isAdminTokenRequired(): boolean {
  return Boolean(process.env.OWNER_ADMIN_TOKEN?.trim());
}

export function createOwnerSessionToken(): string {
  const payload = JSON.stringify({
    role: "owner",
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
    nonce: crypto.randomBytes(12).toString("hex"),
  });
  const encoded = Buffer.from(payload, "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyOwnerSessionToken(token: string | undefined): boolean {
  if (!token || !token.includes(".")) return false;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return false;
  const expected = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as {
      role?: string;
      exp?: number;
    };
    if (parsed.role !== "owner") return false;
    if (!parsed.exp || Date.now() > parsed.exp) return false;
    return true;
  } catch {
    return false;
  }
}

export function isOwnerAuthenticated(req: NextRequest): boolean {
  // 1. Check Authorization: Bearer <OWNER_ADMIN_TOKEN>
  const adminToken = process.env.OWNER_ADMIN_TOKEN?.trim();
  const authHeader = req.headers.get("authorization")?.trim();
  if (adminToken && authHeader?.startsWith("Bearer ")) {
    const provided = authHeader.slice(7).trim();
    const a = Buffer.from(provided);
    const b = Buffer.from(adminToken);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }

  // 2. Check signed HttpOnly owner session cookie
  const cookieVal = req.cookies.get(OWNER_SESSION_COOKIE)?.value;
  return verifyOwnerSessionToken(cookieVal);
}

export function requireOwnerAuth(req: NextRequest): NextResponse | null {
  if (process.env.DISABLE_PUBLIC_OWNER_MUTATIONS === "true") {
    return NextResponse.json(
      { error: "Owner mutations are disabled on this public deployment." },
      { status: 403 }
    );
  }
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json(
      {
        error:
          "Unauthorized: valid Owner session or Bearer admin token required for treasury mutations.",
      },
      { status: 401 }
    );
  }
  return null;
}

// ── Simple sliding-window in-memory rate limiter ────────────────────────────
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(
  req: NextRequest,
  bucketName: string,
  maxRequestsPerMinute: number
): NextResponse | null {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "local";
  const key = `${bucketName}:${ip}`;
  const now = Date.now();
  const windowMs = 60_000;
  const timestamps = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequestsPerMinute) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait a moment before retrying." },
      { status: 429 }
    );
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return null;
}
