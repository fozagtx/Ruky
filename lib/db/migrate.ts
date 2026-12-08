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
  `create table if not exists batches (
     end_ts integer primary key,
     status text not null,
     rebate_status text not null default 'pending',
     settled_at timestamp with time zone)`,
  `create table if not exists backer_positions (
     id bigserial primary key,
     wallet text not null,
     end_ts integer not null,
     market text not null,
     mode text not null,
     side text,
     amount_in bigint not null,
     tokens bigint,
     shares numeric(40,0),
     tx_sig text not null,
     collected_sig text,
     returned bigint,
     pnl double precision,
     created_at timestamp with time zone not null default now())`,
  `create unique index if not exists backer_positions_sig_market_idx on backer_positions (tx_sig, market)`,
  // LP shares are u128; an earlier build created this column as bigint.
  `alter table backer_positions alter column shares type numeric(40,0)`,
  `create index if not exists backer_positions_wallet_idx on backer_positions (wallet)`,
  `create index if not exists backer_positions_end_idx on backer_positions (end_ts)`,
  `create table if not exists batch_rebates (
     id bigserial primary key,
     end_ts integer not null,
     wallet text not null,
     amount bigint not null,
     tx_sig text,
     created_at timestamp with time zone not null default now())`,
  `create unique index if not exists batch_rebates_end_wallet_idx on batch_rebates (end_ts, wallet)`,
  `create table if not exists chain_txs (
     sig text primary key,
     slot bigint not null,
     block_time integer,
     signer text not null,
     actor text not null,
     program text not null,
     ix text not null,
     pm_ix text,
     market text,
     usdc_amount bigint,
     creator_fee bigint,
     payout bigint,
     ok boolean not null default true)`,
  `alter table chain_txs add column if not exists actor text`,
  `alter table chain_txs add column if not exists pm_ix text`,
  `alter table chain_txs add column if not exists payout bigint`,
  `create index if not exists chain_txs_actor_idx on chain_txs (actor)`,
  `create table if not exists indexer_cursors (
     address text primary key,
     last_sig text,
     done boolean not null default false,
     updated_at timestamp with time zone not null default now())`,
  `create index if not exists chain_txs_market_idx on chain_txs (market)`,
  `create index if not exists chain_txs_time_idx on chain_txs (block_time)`,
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
