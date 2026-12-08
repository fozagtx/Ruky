import "server-only";
import { EventEmitter } from "node:events";
import { and, desc, eq, gte, isNull, or, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";

export type Level = "info" | "warn" | "error";
export interface KeeperEvent {
  id?: number;
  level: Level;
  type: string;
  message: string;
  ref?: string | null;
  sig?: string | null;
  ts: string;
  repeatCount?: number;
  lastTs?: string | null;
}

/** The same event (type, message, ref) within this window bumps a counter instead of adding a line. */
const REPEAT_WINDOW_MS = 10 * 60_000;

const g = globalThis as unknown as { __rukyBus?: EventEmitter };
/** In-process bus feeding /api/stream (SSE). One per server process. */
export const bus = g.__rukyBus ?? new EventEmitter().setMaxListeners(1_000);
g.__rukyBus = bus;

/** logEvent calls run one at a time in this process (the keeper is one process), so the repeat check can't race. */
let queue: Promise<void> = Promise.resolve();

export function logEvent(level: Level, type: string, message: string, extra: { ref?: string; sig?: string } = {}): Promise<void> {
  const run = queue.then(() => writeEvent(level, type, message, extra));
  queue = run.catch(() => {});
  return run;
}

async function writeEvent(level: Level, type: string, message: string, extra: { ref?: string; sig?: string }): Promise<void> {
  const ev: KeeperEvent = { level, type, message, ref: extra.ref ?? null, sig: extra.sig ?? null, ts: new Date().toISOString() };
  const line = `[keeper] ${level.toUpperCase()} ${type}: ${message}${extra.sig ? ` sig=${extra.sig}` : ""}`;
  if (level === "error") console.error(line);
  else console.log(line);
  try {
    // Repeats carry no new transaction; one with a signature is always its own line.
    if (!extra.sig) {
      const since = new Date(Date.now() - REPEAT_WINDOW_MS);
      const prev = await db.query.events.findFirst({
        where: and(
          eq(schema.events.type, type),
          eq(schema.events.message, message),
          extra.ref ? eq(schema.events.ref, extra.ref) : isNull(schema.events.ref),
          isNull(schema.events.sig),
          or(gte(schema.events.ts, since), gte(schema.events.lastTs, since)),
        ),
        orderBy: desc(schema.events.id),
      });
      if (prev) {
        const [row] = await db
          .update(schema.events)
          .set({ repeatCount: sql`${schema.events.repeatCount} + 1`, lastTs: new Date() })
          .where(eq(schema.events.id, prev.id))
          .returning({ repeatCount: schema.events.repeatCount });
        bus.emit("event", { ...ev, id: prev.id, ts: prev.ts.toISOString(), repeatCount: row?.repeatCount, lastTs: ev.ts });
        return;
      }
    }
    const [row] = await db
      .insert(schema.events)
      .values({ level, type, message, ref: extra.ref, sig: extra.sig })
      .returning({ id: schema.events.id });
    ev.id = row?.id;
  } catch (e) {
    console.error("[keeper] failed to persist event", e);
  }
  bus.emit("event", ev);
}
