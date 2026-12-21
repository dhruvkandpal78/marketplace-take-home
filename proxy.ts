import { NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/healthz")
    return new NextResponse("ok", { headers: { "Cache-Control": "no-store" } });
  // The shop is public. Account and seller permissions remain in the API.
  return NextResponse.next();
}
