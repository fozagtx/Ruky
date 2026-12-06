/**
 * Ruky Cover program tests against the REAL pm-AMM program (cloned from devnet
 * by scripts/localnet.sh). Collateral is a local mint; pm-AMM accepts any mint.
 *
 * Phase A runs before the shared markets expire. Phase B waits for expiry
 * (pm-AMM markets last >= 300 s), resolves, then settles and rolls.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
  sendAndConfirmTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import {
  createMint,
  getAccount,
  getOrCreateAssociatedTokenAccount,
  mintTo,
} from "@solana/spl-token";
import { PmAmmClient } from "@pm-amm/sdk";

import { RukyClient, ata, configPda, coverPda } from "@/lib/solana/ruky-client";
import { PM_AMM_PROGRAM_ID, PROTOCOL_DAO } from "@/lib/solana/constants";
import { buildCreateMarket, buildResolveMarket, newMarketId } from "@/lib/solana/markets";

const conn = new Connection(process.env.RPC ?? "http://127.0.0.1:8899", "confirmed");
const load = (n: string) =>
  Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(`keys/${n}.json`, "utf8"))));

const admin = load("admin");
const keeper = load("keeper");
const builder = load("builder");
const rogue = Keypair.generate();
const owners = { long: Keypair.generate(), short: Keypair.generate(), closer: Keypair.generate() };

const USDC = (n: number) => BigInt(Math.round(n * 1e6));
let mint: PublicKey;
let ruky: RukyClient;
let pm: PmAmmClient;

async function send(ixs: TransactionInstruction[], signers: Keypair[]) {
  return sendAndConfirmTransaction(conn, new Transaction().add(...ixs), signers, { commitment: "confirmed" });
}

/** Expect a tx to fail with the named Anchor/program error. */
async function expectError(p: Promise<unknown>, name: string) {
  try {
    await p;
  } catch (e) {
    const logs = ((e as { logs?: string[] }).logs ?? []).join("\n");
    const msg = `${String(e)}\n${logs}`;
    expect(msg, `expected ${name}`).toContain(name);
    return;
  }
  throw new Error(`expected failure ${name}, but tx succeeded`);
}

const chainNow = async () => (await conn.getBlockTime(await conn.getSlot()))!;
const balance = async (a: PublicKey) => (await getAccount(conn, a)).amount;

async function airdrop(pk: PublicKey, sol: number) {
  await conn.confirmTransaction(await conn.requestAirdrop(pk, sol * LAMPORTS_PER_SOL), "confirmed");
}

async function createMarket(authority: Keypair, endTs: number, initialPriceBps = 6720) {
  const { market, init, seed } = await buildCreateMarket(pm, authority.publicKey, {
    marketId: newMarketId(),
    endTs,
    name: `test ${endTs}`,
    initialPriceBps,
    seedRaw: USDC(50),
  });
  await send(init, [authority]);
  await send(seed, [authority]);
  return market;
}

async function openCover(
  owner: Keypair,
  coverId: bigint,
  side: "long" | "short",
  over: Partial<{ periodSecs: number; periodsTotal: number; budget: bigint; cap: bigint }> = {},
) {
  const ixs = await ruky.ixOpenCover(owner.publicKey, {
    coverId,
    side,
    size: USDC(1000),
    entryPrice: USDC(56),
    coverBps: 7500,
    periodSecs: over.periodSecs ?? 600,
    periodsTotal: over.periodsTotal ?? 2,
    perPeriodCap: over.cap ?? USDC(10),
    budget: over.budget ?? USDC(50),
  });
  await send(ixs, [owner]);
  return coverPda(owner.publicKey, coverId);
}

const buy = (cover: PublicKey, market: PublicKey, amountIn: bigint, minOut: bigint, signer = keeper) =>
  ruky
    .ixBuyHedge({ keeper: signer.publicKey, cover, market, amountIn, minOut })
    .then((ixs) => send(ixs, [signer]));

// Minimum min_out allowed by the 0.80 price cap: amountIn / 0.8.
const capMinOut = (amountIn: bigint) => (amountIn * 100n + 79n) / 80n;

let marketA: PublicKey; // Ruky market, expires first
let rogueMarket: PublicKey; // wrong authority
let farMarket: PublicKey; // expiry beyond the cover's period window
let coverLong: PublicKey;
let coverShort: PublicKey;

beforeAll(async () => {
  for (const k of [admin, keeper, builder, rogue, ...Object.values(owners)]) await airdrop(k.publicKey, 5);
  mint = await createMint(conn, admin, admin.publicKey, null, 6);
  for (const k of [builder, rogue, ...Object.values(owners)]) {
    const a = await getOrCreateAssociatedTokenAccount(conn, admin, mint, k.publicKey);
    await mintTo(conn, admin, mint, a.address, admin, USDC(1000));
  }
  await getOrCreateAssociatedTokenAccount(conn, admin, mint, PROTOCOL_DAO, true);

  ruky = new RukyClient(conn, mint);
  pm = PmAmmClient.readOnly(conn, PM_AMM_PROGRAM_ID, mint);
  await send(
    await ruky.ixInitConfig({
      admin: admin.publicKey,
      keeper: keeper.publicKey,
      marketAuthority: builder.publicKey,
      allowTestPeriods: true,
    }),
    [admin],
  );

  const now = await chainNow();
  marketA = await createMarket(builder, now + 320);
  rogueMarket = await createMarket(rogue, now + 320);
  farMarket = await createMarket(builder, now + 3_000);
}, 600_000);

describe("phase A: open and buy", () => {
  it("open_cover moves the budget into the vault", async () => {
    coverLong = await openCover(owners.long, 1n, "long");
    expect(await balance(ata(mint, coverLong))).toBe(USDC(50));
    const c = await ruky.fetchCover(coverLong);
    expect(c!.budgetLeft.toString()).toBe(USDC(50).toString());
    expect(c!.currentMarket.equals(PublicKey.default)).toBe(true);
  });

  it("rejects an unsupported period", async () => {
    await expectError(openCover(owners.long, 99n, "long", { periodSecs: 1234 }), "InvalidPeriod");
  });

  it("rejects a cap above the budget", async () => {
    await expectError(openCover(owners.long, 98n, "long", { cap: USDC(60) }), "InvalidParams");
  });

  it("rejects a non-keeper signer", async () => {
    const amt = USDC(3);
    await expectError(buy(coverLong, marketA, amt, capMinOut(amt), owners.long), "NotKeeper");
  });

  it("rejects a market from another authority", async () => {
    const amt = USDC(3);
    await expectError(buy(coverLong, rogueMarket, amt, capMinOut(amt)), "WrongMarketAuthority");
  });

  it("rejects a market that expires after the period window", async () => {
    const amt = USDC(3);
    await expectError(buy(coverLong, farMarket, amt, capMinOut(amt)), "BadMarketExpiry");
  });

  it("rejects amount_in above the per-period cap", async () => {
    const amt = USDC(11);
    await expectError(buy(coverLong, marketA, amt, capMinOut(amt)), "OverBudget");
  });

  it("rejects min_out = 0", async () => {
    await expectError(buy(coverLong, marketA, USDC(3), 0n), "MinOutRequired");
  });

  it("rejects an implied price above 0.80", async () => {
    await expectError(buy(coverLong, marketA, USDC(5), USDC(5)), "PriceAboveCap");
  });

  it("long cover buys NO with the vault budget", async () => {
    const amt = USDC(3.01);
    await buy(coverLong, marketA, amt, capMinOut(amt));
    const c = (await ruky.fetchCover(coverLong))!;
    const m = await ruky.fetchMarket(marketA);
    const no = await balance(ata(m.noMint, coverLong));
    const yes = await balance(ata(m.yesMint, coverLong));
    expect(c.currentMarket.equals(marketA)).toBe(true);
    expect(c.periodsDone).toBe(1);
    expect(yes).toBe(0n);
    expect(no).toBeGreaterThan(capMinOut(amt));
    expect(c.hedgeTokens.toString()).toBe(no.toString());
    expect(c.budgetLeft.toString()).toBe((USDC(50) - amt).toString());
  });

  it("rejects a second hedge while one is open", async () => {
    const amt = USDC(1);
    await expectError(buy(coverLong, marketA, amt, capMinOut(amt)), "HedgeAlreadyOpen");
  });

  it("short cover buys YES", async () => {
    coverShort = await openCover(owners.short, 1n, "short", { periodsTotal: 1 });
    const amt = USDC(3);
    await buy(coverShort, marketA, amt, capMinOut(amt));
    const m = await ruky.fetchMarket(marketA);
    expect(await balance(ata(m.yesMint, coverShort))).toBeGreaterThan(0n);
    expect(await balance(ata(m.noMint, coverShort))).toBe(0n);
  });

  it("keeper can pause, cannot unpause; admin can unpause", async () => {
    const closerCover = await openCover(owners.closer, 1n, "long");
    await send(await ruky.ixSetPaused(keeper.publicKey, true), [keeper]);
    const amt = USDC(2);
    await expectError(buy(closerCover, marketA, amt, capMinOut(amt)), "Paused");
    await expectError(send(await ruky.ixSetPaused(keeper.publicKey, false), [keeper]), "PauseNotAllowed");
    await expectError(send(await ruky.ixSetPaused(owners.long.publicKey, true), [owners.long]), "PauseNotAllowed");
    await send(await ruky.ixSetPaused(admin.publicKey, false), [admin]);
    await buy(closerCover, marketA, amt, capMinOut(amt));
  });

  it("only the owner can close; close mid-hedge returns tokens and budget even while paused", async () => {
    const closerCover = coverPda(owners.closer.publicKey, 1n);
    // A stranger cannot close someone else's cover (seeds/has_one bind it to the owner).
    const stranger = owners.long;
    const ixs = await ruky.ixCloseCover(owners.closer.publicKey, closerCover);
    const forged = ixs.map((ix) => {
      if (!ix.programId.equals(ruky.program.programId)) return ix;
      ix.keys = ix.keys.map((k) =>
        k.pubkey.equals(owners.closer.publicKey) ? { ...k, pubkey: stranger.publicKey } : k,
      );
      return ix;
    });
    await expectError(send(forged.slice(-1), [stranger]), "Error");

    await send(await ruky.ixSetPaused(keeper.publicKey, true), [keeper]);
    const m = await ruky.fetchMarket(marketA);
    const before = await balance(ata(mint, owners.closer.publicKey));
    const vaultLeft = await balance(ata(mint, closerCover));
    const tokens = (await ruky.fetchCover(closerCover))!.hedgeTokens.toString();
    await send(await ruky.ixCloseCover(owners.closer.publicKey, closerCover), [owners.closer]);
    expect(await balance(ata(mint, owners.closer.publicKey))).toBe(before + vaultLeft);
    expect((await balance(ata(m.noMint, owners.closer.publicKey))).toString()).toBe(tokens);
    expect(await conn.getAccountInfo(closerCover)).toBeNull();
    expect(await conn.getAccountInfo(ata(mint, closerCover))).toBeNull();
    await send(await ruky.ixSetPaused(admin.publicKey, false), [admin]);
  });
});

describe("phase B: settle and roll", () => {
  let nextMarket: PublicKey;

  beforeAll(async () => {
    const end = Number((await ruky.fetchMarket(marketA)).endTs);
    while ((await chainNow()) <= end) await new Promise((r) => setTimeout(r, 5_000));
    // NO wins: price ended at or below the strike, so the long hedge pays.
    await send(await buildResolveMarket(pm, builder.publicKey, marketA, "no"), [builder]);
    nextMarket = await createMarket(builder, (await chainNow()) + 305);
  }, 900_000);

  it("rejects paying a non-owner", async () => {
    const amt = USDC(3);
    const ixs = await ruky.ixClaimAndRoll({
      keeper: keeper.publicKey,
      cover: coverLong,
      newMarket: nextMarket,
      amountIn: amt,
      minOut: capMinOut(amt),
      ownerUsdc: ata(mint, owners.short.publicKey),
    });
    await expectError(send(ixs, [keeper]), "WrongTokenAccount");
  });

  it("claim_and_roll pays the owner 1 mUSDC per winning token and buys the next hedge", async () => {
    const c0 = (await ruky.fetchCover(coverLong))!;
    const ownerBefore = await balance(ata(mint, owners.long.publicKey));
    const keeperLamports = await conn.getBalance(keeper.publicKey);
    const amt = USDC(3);
    await send(
      await ruky.ixClaimAndRoll({
        keeper: keeper.publicKey,
        cover: coverLong,
        newMarket: nextMarket,
        amountIn: amt,
        minOut: capMinOut(amt),
      }),
      [keeper],
    );
    const c1 = (await ruky.fetchCover(coverLong))!;
    const paid = (await balance(ata(mint, owners.long.publicKey))) - ownerBefore;
    expect(paid.toString()).toBe(c0.hedgeTokens.toString());
    expect(c1.totalPayout.toString()).toBe(c0.hedgeTokens.toString());
    expect(c1.currentMarket.equals(nextMarket)).toBe(true);
    expect(c1.periodsDone).toBe(2);
    // pm-AMM closed the old YES/NO accounts; their rent went back to the keeper.
    const old = await ruky.fetchMarket(marketA);
    expect(await conn.getAccountInfo(ata(old.noMint, coverLong))).toBeNull();
    const coverInfo = (await conn.getAccountInfo(coverLong))!;
    expect(coverInfo.lamports).toBe(await conn.getMinimumBalanceForRentExemption(coverInfo.data.length));
    expect(await conn.getBalance(keeper.publicKey)).toBeGreaterThan(keeperLamports - 0.03 * LAMPORTS_PER_SOL);
  });

  it("settle_hedge on a losing hedge pays nothing and exhausts the final period", async () => {
    const before = await balance(ata(mint, owners.short.publicKey));
    await send(await ruky.ixSettleHedge({ keeper: keeper.publicKey, cover: coverShort }), [keeper]);
    const c = (await ruky.fetchCover(coverShort))!;
    expect(await balance(ata(mint, owners.short.publicKey))).toBe(before);
    expect(c.currentMarket.equals(PublicKey.default)).toBe(true);
    expect(c.status.exhausted).toBeDefined();
    const amt = USDC(1);
    await expectError(buy(coverShort, nextMarket, amt, capMinOut(amt)), "CoverNotActive");
  });

  it("config is a singleton PDA", async () => {
    expect((await conn.getAccountInfo(configPda()))?.owner.equals(ruky.program.programId)).toBe(true);
  });
});
