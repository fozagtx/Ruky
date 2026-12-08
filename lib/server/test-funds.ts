import "server-only";
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createTransferInstruction, getAccount } from "@solana/spl-token";
import { and, count, eq, gte, max } from "drizzle-orm";
import { config } from "@/lib/config";
import { db, schema } from "@/lib/db/client";
import { ata } from "@/lib/solana/ruky-client";
import { keeperEnv } from "@/lib/keeper/env";
import { logEvent } from "@/lib/keeper/events";
import { sendOnce } from "@/lib/keeper/tx";

/**
 * Test money. The builder wallet sends a visitor's wallet just enough devnet SOL and
 * mUSDC to open covers, as soon as they sign in. (The pm-AMM devnet faucet is switched
 * off, so this is the main source.) Limits are in config.testFunds.
 */
const EVENT = "test-funds";
const DAY_MS = 86_400_000;
const cfg = config.testFunds;

export type TestFundsResult = { ok: true; sig: string | null } | { ok: false; error: string };

/** One request at a time, so two clicks can't both pass the limits. */
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

/** Per-IP claims in this process (one instance on Render). Wallet and daily limits are in the DB. */
const byIp = new Map<string, number[]>();
function ipClaims(ip: string): number[] {
  const recent = (byIp.get(ip) ?? []).filter((t) => Date.now() - t < DAY_MS);
  byIp.set(ip, recent);
  return recent;
}

async function claimsSince(wallet?: string): Promise<number> {
  const since = new Date(Date.now() - DAY_MS);
  const where = wallet
    ? and(eq(schema.events.type, EVENT), eq(schema.events.ref, wallet), gte(schema.events.ts, since))
    : and(eq(schema.events.type, EVENT), gte(schema.events.ts, since));
  const [row] = await db.select({ n: count() }).from(schema.events).where(where);
  return row?.n ?? 0;
}

/** When this wallet last got test money (within the last day), if it did. */
async function lastClaim(wallet: string): Promise<Date | null> {
  const since = new Date(Date.now() - DAY_MS);
  const [row] = await db
    .select({ at: max(schema.events.ts) })
    .from(schema.events)
    .where(and(eq(schema.events.type, EVENT), eq(schema.events.ref, wallet), gte(schema.events.ts, since)));
  return row?.at ?? null;
}

const fmt = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function sendTestFunds(walletStr: string, needUsdc: number, ip: string | null): Promise<TestFundsResult> {
  return serial(async () => {
    if (config.cluster !== "devnet") return { ok: false, error: "Test money exists on devnet only." };
    let wallet: PublicKey;
    try {
      wallet = new PublicKey(walletStr);
    } catch {
      return { ok: false, error: "Not a wallet address." };
    }
    // Test and connected wallets are ordinary keypairs; refuse program addresses.
    if (!PublicKey.isOnCurve(wallet.toBytes())) return { ok: false, error: "Not a wallet address." };
    if (!Number.isFinite(needUsdc) || needUsdc <= 0) return { ok: false, error: "Nothing to fund." };

    const { conn, builder, mint } = keeperEnv();
    const [lamports, usdc] = await Promise.all([
      conn.getBalance(wallet),
      getAccount(conn, ata(mint, wallet)).then((a) => Number(a.amount) / 1e6).catch(() => 0),
    ]);
    const usdcGap = Math.max(0, Math.ceil((needUsdc - usdc) * 100) / 100);
    const solGap = Math.max(0, cfg.solPerWallet - lamports / LAMPORTS_PER_SOL);
    if (usdcGap === 0 && solGap < 0.001) return { ok: true, sig: null };
    if (usdcGap > cfg.maxUsdcPerWallet) {
      return {
        ok: false,
        error: `This cover needs ${fmt(needUsdc)} mUSDC; test money covers up to ${fmt(cfg.maxUsdcPerWallet)}. Lower the size or the number of periods.`,
      };
    }

    const [last, dayClaims] = await Promise.all([lastClaim(wallet.toBase58()), claimsSince()]);
    if (last) {
      const leftMs = cfg.walletCooldownMin * 60_000 - (Date.now() - last.getTime());
      if (leftMs > 0) return { ok: false, error: `This wallet got test money ${Math.max(1, cfg.walletCooldownMin - Math.ceil(leftMs / 60_000))} min ago. It can get more in ${Math.ceil(leftMs / 60_000)} min, or try a smaller size.` };
    }
    if (dayClaims >= cfg.claimsPerDay) return { ok: false, error: "Ruky's test money is used up for today." };
    if (ip && ipClaims(ip).length >= cfg.claimsPerIpPerDay) return { ok: false, error: `Test money is limited to ${cfg.claimsPerIpPerDay} top-ups per visitor a day.` };

    const usdcRaw = BigInt(Math.round(usdcGap * 1e6));
    const lamportsOut = Math.round(solGap * LAMPORTS_PER_SOL);
    const [bSol, bUsdc] = await Promise.all([
      conn.getBalance(builder.publicKey),
      getAccount(conn, ata(mint, builder.publicKey)).then((a) => a.amount).catch(() => 0n),
    ]);
    // Never dip into what the keeper needs to create and seed markets.
    if (bUsdc - usdcRaw < BigInt(Math.round(cfg.builderReserveUsdc * 1e6)) || bSol - lamportsOut < cfg.builderReserveSol * LAMPORTS_PER_SOL) {
      return { ok: false, error: "Ruky's test money is low right now." };
    }

    const sig = await sendOnce(
      conn,
      `${EVENT}:${wallet.toBase58()}:${Date.now()}`,
      "test_funds",
      async () => ({
        ixs: [
          ...(lamportsOut > 0 ? [SystemProgram.transfer({ fromPubkey: builder.publicKey, toPubkey: wallet, lamports: lamportsOut })] : []),
          ...(usdcRaw > 0n
            ? [
                createAssociatedTokenAccountIdempotentInstruction(builder.publicKey, ata(mint, wallet), wallet, mint),
                createTransferInstruction(ata(mint, builder.publicKey), ata(mint, wallet), builder.publicKey, usdcRaw),
              ]
            : []),
        ],
        signers: [builder],
      }),
      // A visitor's top-up is housekeeping: it must never trip the keeper's circuit breaker.
      { critical: false },
    );
    if (ip) byIp.set(ip, [...ipClaims(ip), Date.now()]);
    await logEvent(
      "info",
      EVENT,
      `sent ${fmt(usdcGap)} mUSDC + ${(lamportsOut / LAMPORTS_PER_SOL).toFixed(3)} SOL devnet test money to ${wallet.toBase58().slice(0, 4)}…${wallet.toBase58().slice(-3)}`,
      { ref: wallet.toBase58(), sig: sig ?? undefined },
    );
    return { ok: true, sig };
  });
}
