/**
 * Markets left waiting for a price: show what each step of the resolution rule
 * would use, then hand them back to the keeper.
 *
 *   pnpm tsx scripts/recover-unresolved.ts          # dry run: print only
 *   pnpm tsx scripts/recover-unresolved.ts --apply  # also set them back to live
 *
 * The keeper already retries these every minute, so --apply is only needed if
 * you want them picked up on the very next tick. Needs DATABASE_URL.
 */
import "dotenv/config";
import postgres from "postgres";
import { chooseResolution, RESOLVE_RULES, SOURCE_LABEL } from "../lib/keeper/rules";
import { readCoinbaseCandle } from "../lib/solana/pyth";

const apply = process.argv.includes("--apply");
const sql = postgres(process.env.DATABASE_URL!, { prepare: false });

type Sample = { id: number; price: number; conf: number | null; publish_time: number };
const pick = (s: Sample | undefined) => (s ? { id: Number(s.id), price: s.price, conf: s.conf, publishTime: s.publish_time } : null);

async function newest(source: "pyth" | "coinbase", from: number, to: number) {
  const [row] = await sql<Sample[]>`
    select id, price, conf, publish_time from price_samples
    where asset = 'SOL' and source = ${source} and publish_time between ${from} and ${to}
    order by publish_time desc limit 1`;
  return pick(row);
}

async function main() {
  const markets = await sql<{ pubkey: string; name: string; strike: number; end_ts: number }[]>`
    select pubkey, name, strike, end_ts from markets where status = 'unresolvable' order by end_ts`;
  if (markets.length === 0) console.log("No markets waiting for a price.");
  for (const m of markets) {
    const end = m.end_ts;
    const pyth = await newest("pyth", end - RESOLVE_RULES.maxStaleSecs, end);
    const check = await newest("coinbase", end - RESOLVE_RULES.coinbaseBeforeSecs, end + RESOLVE_RULES.coinbaseAfterSecs);
    const logged = await newest("coinbase", end - RESOLVE_RULES.maxStaleSecs, end);
    const candle = await readCoinbaseCandle(end).catch((e) => {
      console.log(`  candle error: ${(e as Error).message}`);
      return null;
    });
    const { resolution: r, reason } = chooseResolution({ pyth, coinbaseCheck: check, coinbaseLogged: logged, candle });
    console.log(`\n${m.name}  (${m.pubkey})  ends ${new Date(end * 1000).toISOString()}`);
    console.log(`  1. Pyth:            ${pyth ? `$${pyth.price} at ${pyth.publishTime} (conf ${pyth.conf})` : "none"}`);
    console.log(`  2. Coinbase logged: ${logged ? `$${logged.price} at ${logged.publishTime}` : "none"}`);
    console.log(`  3. Coinbase candle: ${candle ? `$${candle.close}` : "none"}`);
    console.log(
      r
        ? `  → ${SOURCE_LABEL[r.source]} $${r.price} → ${r.price > m.strike ? "YES" : "NO"} wins (K = ${m.strike})`
        : `  → still no price: ${reason}`,
    );
    if (apply && r) {
      await sql`update markets set status = 'live' where pubkey = ${m.pubkey} and status = 'unresolvable'`;
      console.log("  set back to live; the keeper resolves it on its next tick");
    }
  }
  await sql.end();
}

void main();
