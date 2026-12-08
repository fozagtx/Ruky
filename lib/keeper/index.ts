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
import { runTreasury } from "./treasury";
import { onTxOutcome } from "./tx";
import { configPda } from "@/lib/solana/ruky-client";
import { accountKeys, decodeIxs } from "@/lib/solana/decode";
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

const g = globalThis as unknown as { __rukyKeeper?: KeeperState; __rukyResumeCheckAt?: number };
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

/**
 * The breaker pauses the program and halts the keeper; only the admin key can
 * unpause. When the program is unpaused and the admin signed a set_paused after
 * the halt, the admin chose to resume, so the keeper does. If the breaker's own
 * pause never landed, there is no such transaction and the keeper stays halted.
 */
async function resumeAfterUnpause(): Promise<boolean> {
  if (Date.now() - (g.__rukyResumeCheckAt ?? 0) < 60_000) return false;
  g.__rukyResumeCheckAt = Date.now();
  const { conn, ruky } = keeperEnv();
  const cfg = await ruky.fetchConfig().catch(() => null);
  if (!cfg || cfg.paused) return false;
  const row = await db.query.keeperState.findFirst({ where: eq(schema.keeperState.key, "halted") });
  const haltedAt = Math.floor((row?.updatedAt.getTime() ?? 0) / 1000);
  const sigs = await conn.getSignaturesForAddress(configPda(), { limit: 25 }, "confirmed").catch(() => []);
  for (const s of sigs) {
    if (s.err || (s.blockTime ?? 0) < haltedAt) continue;
    const tx = await conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }).catch(() => null);
    if (!tx || accountKeys(tx)[0] !== config.wallets.admin) continue;
    if (!decodeIxs(tx).some((i) => i.program === "ruky" && i.name === "set_paused")) continue;
    await setFlag("halted", false, `admin unpaused in ${s.signature}`);
    keeper.consecutiveFailures = 0;
    await logEvent("info", "breaker", "The admin unpaused the program. The keeper resumes.", { sig: s.signature });
    return true;
  }
  return false;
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
    await step("treasury", runTreasury);
    // The indexer only reads the chain, so /proof stays current while the keeper is halted or paused.
    // It reads many transactions; it runs beside the tick, never in its way.
    void runIndexer().catch((e: unknown) => recordStepError("index", e instanceof Error ? e.message : String(e)));
    if ((await isHalted()) && !(await resumeAfterUnpause())) return;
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
