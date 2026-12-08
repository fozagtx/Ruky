import "server-only";
import { config } from "@/lib/config";
import { randomUUID } from "node:crypto";
import { eq, sql as dsql } from "drizzle-orm";
import { Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { db, schema } from "@/lib/db/client";
import { keeperEnv } from "./env";
import { logEvent } from "./events";
import { logPrices } from "./price-logger";
import { runHedger } from "./hedger";
import { runReclaimer, runResolver } from "./resolver";
import { runRebates } from "./rebates";
import { runIndexer } from "@/lib/proof/indexer";
import { runRoller } from "./roller";
import { runDemoBook } from "./demo-book";
import { onTxOutcome } from "./tx";
import { recordStepError, stepErrors, type StepErrorView } from "./state";

const TICK_MS = 10_000;
const LEASE_SECS = 45;
const BREAKER_THRESHOLD = 3;
let warnedNoConfig = false;

interface KeeperState {
  started: boolean;
  instance: string;
  leader: boolean;
  running: boolean;
  lastTickAt: number;
  /** Failed sends in a row; only these trip the breaker. */
  consecutiveFailures: number;
  timer?: NodeJS.Timeout;
}

/** Errors per step in the last hour, including errors before any send. */
export const keeperStepErrors = (): Record<string, StepErrorView> => stepErrors();

const g = globalThis as unknown as { __rukyKeeper?: KeeperState };
export const keeper: KeeperState = (g.__rukyKeeper ??= {
  started: false,
  instance: randomUUID(),
  leader: false,
  running: false,
  lastTickAt: 0,
  consecutiveFailures: 0,
});

async function getFlag(key: string): Promise<boolean> {
  const row = await db.query.keeperState.findFirst({ where: eq(schema.keeperState.key, key) });
  return row?.boolValue === true;
}

async function setFlag(key: string, value: boolean, note = "") {
  await db
    .insert(schema.keeperState)
    .values({ key, value: note, boolValue: value })
    .onConflictDoUpdate({ target: schema.keeperState.key, set: { value: note, boolValue: value, updatedAt: new Date() } });
}

export const isHalted = () => getFlag("halted");

/** Lease-based leader election: works through a connection pooler, survives crashes. */
async function acquireLease(): Promise<boolean> {
  const rows = await db.execute<{ value: string }>(dsql`
    insert into keeper_state (key, value, updated_at) values ('leader', ${keeper.instance}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()
      where keeper_state.value = ${keeper.instance}
         or keeper_state.updated_at < now() - (${LEASE_SECS} || ' seconds')::interval
    returning value`);
  return rows.length > 0;
}

/** Pause on-chain with the keeper key (keeper may pause, only the admin may unpause) and stop acting. */
export async function halt(reason: string): Promise<string | null> {
  const { conn, keeper: kp, ruky } = keeperEnv();
  await setFlag("halted", true, reason);
  let sig: string | null = null;
  try {
    const cfg = await ruky.fetchConfig();
    if (cfg && !cfg.paused) {
      sig = await sendAndConfirmTransaction(conn, new Transaction().add(...(await ruky.ixSetPaused(kp.publicKey, true))), [kp]);
    }
  } catch (e) {
    await logEvent("error", "breaker", `set_paused failed: ${(e as Error).message}`);
  }
  await logEvent("error", "breaker", `keeper halted: ${reason}`, { sig: sig ?? undefined });
  return sig;
}

async function step(name: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (e) {
    recordStepError(name, (e as Error).message);
    await logEvent("error", name, (e as Error).message);
  }
}

async function tick() {
  if (keeper.running) return;
  keeper.running = true;
  try {
    keeper.leader = await acquireLease();
    if (!keeper.leader) return;
    await step("price", logPrices);
    if (await isHalted()) return;
    const cfg = await keeperEnv().ruky.fetchConfig();
    if (!cfg) {
      if (!warnedNoConfig) await logEvent("warn", "config", "Ruky config not initialized on-chain; keeper idle");
      warnedNoConfig = true;
      return;
    }
    warnedNoConfig = false;
    if (cfg.paused) return;
    await step("resolve", runResolver);
    await step("roll", runRoller);
    await step("hedge", runHedger);
    await step("demo", runDemoBook);
    await step("reclaim", runReclaimer);
    // The indexer reads many transactions; it runs beside the tick, never in its way.
    void runIndexer().catch((e: unknown) => recordStepError("index", e instanceof Error ? e.message : String(e)));
    await step("rebate", runRebates);
  } finally {
    keeper.lastTickAt = Date.now();
    keeper.running = false;
  }
}

export function startKeeper() {
  if (keeper.started) return;
  if (!config.keeperEnabled) {
    console.log("[keeper] disabled (config.keeperEnabled is false)");
    return;
  }
  keeper.started = true;
  onTxOutcome((outcome, kind, err) => {
    if (outcome === "confirmed") {
      keeper.consecutiveFailures = 0;
      return;
    }
    keeper.consecutiveFailures += 1;
    if (keeper.consecutiveFailures === BREAKER_THRESHOLD) {
      void halt(`${BREAKER_THRESHOLD} consecutive failed transactions (last: ${kind}: ${err ?? "?"})`);
    }
  });
  void logEvent("info", "keeper", `started (instance ${keeper.instance.slice(0, 8)})`);
  keeper.timer = setInterval(() => void tick(), TICK_MS);
  void tick();
}
