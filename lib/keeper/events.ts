import "server-only";
import { EventEmitter } from "node:events";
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
}

const g = globalThis as unknown as { __rukyBus?: EventEmitter };
/** In-process bus feeding /api/stream (SSE). One per server process. */
export const bus = g.__rukyBus ?? new EventEmitter().setMaxListeners(1_000);
g.__rukyBus = bus;

export async function logEvent(
  level: Level,
  type: string,
  message: string,
  extra: { ref?: string; sig?: string } = {},
): Promise<void> {
  const ev: KeeperEvent = { level, type, message, ref: extra.ref ?? null, sig: extra.sig ?? null, ts: new Date().toISOString() };
  const line = `[keeper] ${level.toUpperCase()} ${type}: ${message}${extra.sig ? ` sig=${extra.sig}` : ""}`;
  if (level === "error") console.error(line);
  else console.log(line);
  try {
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
