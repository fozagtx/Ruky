export const dynamic = "force-dynamic";

/** Liveness for the host's health check. /api/health reports system state and can be 503 while the app is fine. */
export function GET() {
  return new Response("ok", { headers: { "content-type": "text/plain" } });
}
