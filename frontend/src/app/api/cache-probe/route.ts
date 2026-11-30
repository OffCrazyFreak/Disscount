import { NextResponse } from "next/server";

// Temporary probe for Cloudflare's free-plan cache lifetime; deleted once the test is done.
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(
    { servedAt: new Date().toISOString() },
    {
      headers: {
        "Cache-Control": "public, max-age=60, stale-while-revalidate=86400",
      },
    },
  );
}
