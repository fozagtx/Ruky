import "server-only";
import { sql } from "./client";

/**
 * Additive, idempotent schema changes, run once at server start. The deploy
 * never runs `pnpm db:push`, so new columns and tables land here. Every
 * statement must be safe to run again; nothing here drops or rewrites data.
 * Keep names and types identical to lib/db/schema.ts.
 */
const STATEMENTS = [
  `alter table covers add column if not exists last_error text`,
  `alter table markets add column if not exists resolve_source text`,
  `alter table markets add column if not exists resolve_ts integer`,
  `alter table events add column if not exists repeat_count integer not null default 1`,
  `alter table events add column if not exists last_ts timestamp with time zone`,
  // Markets resolved before the source was recorded were all resolved from Pyth.
  `update markets m set resolve_source = 'pyth', resolve_ts = s.publish_time from price_samples s
     where m.resolve_sample_id = s.id and m.resolve_source is null and s.source = 'pyth'`,
  // Paid demo hedges were cashed by the builder's claim_winnings when it reclaimed the market.
  `update demo_hedges d set claim_sig = m.reclaim_sig from markets m
     where d.market = m.pubkey and d.payout > 0 and d.claim_sig is null and m.reclaim_sig is not null`,
];

export async function migrate(): Promise<void> {
  for (const s of STATEMENTS) await sql.unsafe(s);
}
