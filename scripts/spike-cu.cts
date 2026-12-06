/**
 * Phase 0 spike: measure real compute units of pm-AMM swap + claim_winnings
 * on a local validator that has the devnet pm-AMM program cloned.
 * Uses a local collateral mint (pm-AMM accepts any SPL mint).
 *
 *   RPC=http://127.0.0.1:8899 pnpm spike
 */
const { readFileSync } = require("node:fs");
const {
  Connection, Keypair, PublicKey, LAMPORTS_PER_SOL, Transaction, ComputeBudgetProgram,
} = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const spl = require("@solana/spl-token");
const { PmAmmClient, PROTOCOL_DAO } = require("@pm-amm/sdk");

const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const rpc = process.env.RPC ?? "http://127.0.0.1:8899";
const conn = new Connection(rpc, "confirmed");
const load = (n: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(`keys/${n}.json`, "utf8"))));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function airdrop(pk: any, sol: number) {
  const sig = await conn.requestAirdrop(pk, sol * LAMPORTS_PER_SOL);
  await conn.confirmTransaction(sig, "confirmed");
}

async function simulateCu(payer: any, ixs: any[], label: string) {
  const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }), ...ixs);
  tx.feePayer = payer.publicKey;
  tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
  tx.sign(payer);
  const sim = await conn.simulateTransaction(tx);
  console.log(`[${label}] CU=${sim.value.unitsConsumed} err=${JSON.stringify(sim.value.err)} size=${tx.serialize().length}B`);
  if (sim.value.err) console.log(sim.value.logs?.slice(-15).join("\n"));
  return sim.value.unitsConsumed as number;
}

async function main() {
  const builder = load("builder");
  const player = load("spike-player");
  await airdrop(builder.publicKey, 10);
  await airdrop(player.publicKey, 2);

  const mint = await spl.createMint(conn, builder, builder.publicKey, null, 6);
  for (const owner of [builder.publicKey, player.publicKey]) {
    const ata = await spl.getOrCreateAssociatedTokenAccount(conn, builder, mint, owner);
    await spl.mintTo(conn, builder, mint, ata.address, builder, 1_000_000_000n);
  }
  await spl.getOrCreateAssociatedTokenAccount(conn, builder, mint, PROTOCOL_DAO, true);

  const bClient = PmAmmClient.fromProvider(
    new AnchorProvider(conn, new Wallet(builder), { commitment: "confirmed" }), PROGRAM_ID, mint);
  const pClient = PmAmmClient.fromProvider(
    new AnchorProvider(conn, new Wallet(player), { commitment: "confirmed" }), PROGRAM_ID, mint);

  const { sendAndConfirmTransaction } = require("@solana/web3.js");
  const marketId = Date.now();
  const nowTs = (await conn.getBlockTime(await conn.getSlot()))!;
  const cu = () => ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 });
  await sendAndConfirmTransaction(conn, new Transaction().add(cu(), await bClient.ix.initializeMarket({
    authority: builder.publicKey, marketId, endTs: nowTs + 305, name: "SOL > 55.80 @ spike", initialPriceBps: 6720,
  })), [builder]);
  const market = bClient.marketPda(marketId);
  await sendAndConfirmTransaction(conn, new Transaction().add(cu(), await bClient.ix.depositLiquidity({
    signer: builder.publicKey, market, amount: 50_000_000,
  })), [builder]);
  console.log("market", market.toBase58());

  // Ensure player's YES/NO ATAs exist (ix.* does not create them).
  for (const m of [pClient.yesMint(market), pClient.noMint(market)]) {
    await spl.getOrCreateAssociatedTokenAccount(conn, player, m, player.publicKey);
  }

  const swapIx = await pClient.ix.swap({
    signer: player.publicKey, market, direction: "usdcToNo", amountIn: 3_010_000, minOutput: 1,
  });
  const swapCu = await simulateCu(player, [swapIx], "swap usdcToNo 3.01 (non-creator, 2% fee)");
  await sendAndConfirmTransaction(conn, new Transaction().add(cu(), swapIx), [player]);

  const acct = await bClient.fetchMarket(market);
  const waitMs = (Number(acct!.endTs) - Math.floor(Date.now() / 1000) + 3) * 1000;
  console.log(`waiting ${Math.round(waitMs / 1000)}s for expiry...`);
  await sleep(Math.max(0, waitMs));
  await sendAndConfirmTransaction(conn, new Transaction().add(await bClient.ix.resolveMarket({ signer: builder.publicKey, market, side: "no" })), [builder]);

  const claimIx = await pClient.ix.claimWinnings({ signer: player.publicKey, market });
  const claimCu = await simulateCu(player, [claimIx], "claim_winnings (winner)");

  console.log(JSON.stringify({ swapCu, claimCu, total: swapCu + claimCu, budget: 1_400_000 }));
}

main().catch((e) => { console.error(e); process.exit(1); });
