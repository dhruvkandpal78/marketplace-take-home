import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  if (process.env.RELAY_HOSTED_DEMO !== "yes") return NextResponse.next();
  // Health checks receive no catalogue, order, or user data.
  if (request.nextUrl.pathname === "/healthz")
    return new NextResponse("ok", { headers: { "Cache-Control": "no-store" } });
  const password = process.env.RELAY_VISITOR_PASSWORD;
  if (!password || password.length < 20)
    return new NextResponse("Demo access is not configured", { status: 503 });
  const expected = Buffer.from("Basic " + Buffer.from("relay:" + password).toString("base64"));
  const actual = Buffer.from(request.headers.get("authorization") || "");
  if (actual.length === expected.length && timingSafeEqual(actual, expected))
    return NextResponse.next();
  return new NextResponse("Relay reviewer demo: enter your access code.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Relay demo", charset="UTF-8"', "Cache-Control": "no-store" },
  });
}
