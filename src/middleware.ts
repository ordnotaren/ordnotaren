import { NextRequest, NextResponse } from "next/server";
import { COOKIE_NAME, getExpectedToken } from "@/lib/session";

export async function middleware(req: NextRequest) {
  const cookie = req.cookies.get(COOKIE_NAME)?.value;
  const expected = await getExpectedToken();

  if (cookie === expected) {
    return NextResponse.next();
  }

  const url = req.nextUrl.clone();
  url.pathname = "/unlock";
  url.searchParams.set("next", req.nextUrl.pathname);
  return NextResponse.redirect(url);
}

// Skydda allt UTOM startsidan för kodinmatning, dess API, och statiska filer.
export const config = {
  matcher: ["/((?!unlock|api/verify-code|_next/static|_next/image|favicon.ico).*)"],
};
