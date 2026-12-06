import { bus, type KeeperEvent } from "@/lib/keeper/events";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Server-sent events: every keeper event as it happens, plus a 20 s heartbeat. */
export async function GET(req: Request) {
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (s: string) => {
        try {
          controller.enqueue(enc.encode(s));
        } catch {
          cleanup();
        }
      };
      const onEvent = (e: KeeperEvent) => send(`data: ${JSON.stringify(e)}\n\n`);
      const hb = setInterval(() => send(": hb\n\n"), 20_000);
      bus.on("event", onEvent);
      cleanup = () => {
        clearInterval(hb);
        bus.off("event", onEvent);
      };
      req.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {}
      });
      send("retry: 5000\n\n");
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" },
  });
}
