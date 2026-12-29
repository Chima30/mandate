import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  OWNER_SESSION_COOKIE,
  checkRateLimit,
  createOwnerSessionToken,
  isAdminTokenRequired,
  isOwnerAuthenticated,
} from "@/lib/auth";

export async function GET(req: NextRequest) {
  const tokenRequired = isAdminTokenRequired();
  const res = NextResponse.json({
    authenticated: isOwnerAuthenticated(req),
    requiresToken: tokenRequired,
    tokenRequired,
    mutationsDisabled: process.env.DISABLE_PUBLIC_OWNER_MUTATIONS === "true",
  });
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, "owner-session", 20);
  if (limited) return limited;

  if (process.env.DISABLE_PUBLIC_OWNER_MUTATIONS === "true") {
    return NextResponse.json(
      { error: "Owner mutations are disabled on this public deployment." },
      { status: 403 }
    );
  }

  const adminToken = process.env.OWNER_ADMIN_TOKEN?.trim();
  if (adminToken) {
    const body = (await req.json().catch(() => ({}))) as { token?: string };
    const provided = body.token?.trim() || "";
    const a = Buffer.from(provided);
    const b = Buffer.from(adminToken);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return NextResponse.json({ error: "Invalid owner admin token." }, { status: 401 });
    }
  }

  const sessionToken = createOwnerSessionToken();
  const res = NextResponse.json({
    authenticated: true,
    requiresToken: Boolean(adminToken),
    tokenRequired: Boolean(adminToken),
  });
  res.headers.set("Cache-Control", "no-store");
  res.cookies.set(OWNER_SESSION_COOKIE, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.headers.set("Cache-Control", "no-store");
  res.cookies.set(OWNER_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
