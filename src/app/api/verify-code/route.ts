import { NextRequest, NextResponse } from "next/server";
import { COOKIE_NAME, getExpectedToken, getValidCodes } from "@/lib/session";

export async function POST(req: NextRequest) {
  let code = "";
  try {
    const body = await req.json();
    code = String(body?.code || "").trim().toUpperCase();
  } catch {
    return NextResponse.json({ ok: false, error: "Ogiltig förfrågan." }, { status: 400 });
  }

  if (!code) {
    return NextResponse.json({ ok: false, error: "Ingen kod angavs." }, { status: 400 });
  }

  const validCodes = getValidCodes();
  if (!validCodes.includes(code)) {
    // Litet artificiellt dröjsmål mot enkel brute-force-gissning.
    await new Promise((r) => setTimeout(r, 400));
    return NextResponse.json({ ok: false, error: "Fel kod." }, { status: 401 });
  }

  const token = await getExpectedToken();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365, // 1 år
  });
  return res;
}
