/**
 * One-off record fixes (safe to run again):
 * - covers recorded as "discovered": look up the tx that opened them;
 * - paid demo hedges: link the claim_winnings tx that cashed them.
 *
 *   pnpm tsx scripts/backfill-sigs.ts
 *
 * The server also runs the demo-claim update and the open-signature lookup on
 * its own (lib/db/migrate.ts, lib/keeper/hedger.ts). Needs DATABASE_URL; RPC_URL optional.
 */
import "dotenv/config";
import postgres from "postgres";
import { Connection, PublicKey } from "@solana/web3.js";
import { config } from "../lib/config";

const sql = postgres(process.env.DATABASE_URL!, { prepare: false });
const conn = new Connection(process.env.RPC_URL?.trim() || config.rpcUrl, "confirmed");

async function oldestSig(addr: PublicKey): Promise<string | null> {
  let before: string | undefined;
  let oldest: string | null = null;
  for (;;) {
    const sigs = await conn.getSignaturesForAddress(addr, { before, limit: 1000 });
    if (sigs.length === 0) break;
    // Newest first: the last successful one on the page is the oldest so far.
    for (const s of sigs) if (!s.err) oldest = s.signature;
    if (sigs.length < 1000) break;
    before = sigs[sigs.length - 1]!.signature;
  }
  return oldest;
}

async function main() {
  const covers = await sql<{ pubkey: string }[]>`select pubkey from covers where open_sig = 'discovered'`;
  for (const c of covers) {
    try {
      const sig = await oldestSig(new PublicKey(c.pubkey));
      if (!sig) {
        console.log(`${c.pubkey}: no signatures found`);
        continue;
      }
      await sql`update covers set open_sig = ${sig} where pubkey = ${c.pubkey} and open_sig = 'discovered'`;
      console.log(`${c.pubkey}: opened in ${sig}`);
    } catch (err) {
      console.log(`${c.pubkey}: lookup failed, left as discovered: ${(err as Error).message}`);
    }
  }
  const res = await sql`
    update demo_hedges d set claim_sig = m.reclaim_sig from markets m
    where d.market = m.pubkey and d.payout > 0 and d.claim_sig is null and m.reclaim_sig is not null`;
  console.log(`demo hedges linked to their claim tx: ${res.count}`);
  await sql.end();
}

void main();
