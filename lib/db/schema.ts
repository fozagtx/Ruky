import {
  bigint,
  bigserial,
  boolean,
  doublePrecision,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/** Raw token amounts are stored as bigint base units (6 dp). */
const raw = (name: string) => bigint(name, { mode: "bigint" });

export const covers = pgTable(
  "covers",
  {
    pubkey: text("pubkey").primaryKey(),
    owner: text("owner").notNull(),
    coverId: raw("cover_id").notNull(),
    side: text("side", { enum: ["long", "short"] }).notNull(),
    size: doublePrecision("size").notNull(),
    entry: doublePrecision("entry").notNull(),
    periodSecs: integer("period_secs").notNull(),
    periodsTotal: integer("periods_total").notNull(),
    periodsDone: integer("periods_done").notNull().default(0),
    budget: raw("budget").notNull(),
    budgetLeft: raw("budget_left").notNull(),
    perPeriodCap: raw("per_period_cap").notNull(),
    coverPct: doublePrecision("cover_pct").notNull(),
    strike: doublePrecision("strike").notNull(),
    venue: text("venue"),
    status: text("status", { enum: ["active", "exhausted", "closed", "stalled", "needs_attention"] })
      .notNull()
      .default("active"),
    /** Why the keeper set `stalled` or `needs_attention`. */
    lastError: text("last_error"),
    openSig: text("open_sig").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ ownerIdx: index("covers_owner_idx").on(t.owner) }),
);

export const markets = pgTable(
  "markets",
  {
    pubkey: text("pubkey").primaryKey(),
    marketId: raw("market_id").notNull(),
    name: text("name").notNull(),
    strike: doublePrecision("strike").notNull(),
    endTs: integer("end_ts").notNull(),
    initBps: integer("init_bps").notNull(),
    seedAmount: raw("seed_amount").notNull(),
    status: text("status", { enum: ["pending", "live", "resolved", "unresolvable", "reclaimed"] })
      .notNull()
      .default("pending"),
    winningSide: text("winning_side", { enum: ["yes", "no"] }),
    resolveSampleId: bigint("resolve_sample_id", { mode: "number" }),
    resolvePrice: doublePrecision("resolve_price"),
    /** Which rule step gave the resolution price, and that price's timestamp. */
    resolveSource: text("resolve_source", { enum: ["pyth", "coinbase_logged", "coinbase_candle"] }),
    resolveTs: integer("resolve_ts"),
    initSig: text("init_sig"),
    seedSig: text("seed_sig"),
    resolveSig: text("resolve_sig"),
    reclaimSig: text("reclaim_sig"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ strikeEnd: uniqueIndex("markets_strike_end_idx").on(t.strike, t.endTs) }),
);

export const hedges = pgTable(
  "hedges",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    cover: text("cover").notNull(),
    market: text("market").notNull(),
    period: integer("period").notNull(),
    side: text("side", { enum: ["yes", "no"] }).notNull(),
    tokens: raw("tokens").notNull(),
    premium: raw("premium").notNull(),
    buySig: text("buy_sig").notNull(),
    payout: raw("payout"),
    claimSig: text("claim_sig"),
    status: text("status", { enum: ["open", "won", "lost", "returned", "unresolved"] }).notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    coverIdx: index("hedges_cover_idx").on(t.cover),
    coverMarket: uniqueIndex("hedges_cover_market_idx").on(t.cover, t.market),
  }),
);

export const demoPerps = pgTable("demo_perps", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  side: text("side", { enum: ["long", "short"] }).notNull(),
  entry: doublePrecision("entry").notNull(),
  size: doublePrecision("size").notNull(),
  stop: doublePrecision("stop").notNull(),
  strike: doublePrecision("strike").notNull(),
  periodSecs: integer("period_secs").notNull(),
  status: text("status", { enum: ["open", "closed"] }).notNull().default("open"),
  exit: doublePrecision("exit"),
  pnl: doublePrecision("pnl"),
  openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
  closedAt: timestamp("closed_at", { withTimezone: true }),
});

export const demoHedges = pgTable("demo_hedges", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  perpId: bigint("perp_id", { mode: "number" }).notNull(),
  market: text("market").notNull(),
  side: text("side", { enum: ["yes", "no"] }).notNull(),
  tokens: raw("tokens").notNull(),
  premium: raw("premium").notNull(),
  txSig: text("tx_sig").notNull(),
  payout: raw("payout"),
  claimSig: text("claim_sig"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const priceSamples = pgTable(
  "price_samples",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    asset: text("asset").notNull(),
    price: doublePrecision("price").notNull(),
    conf: doublePrecision("conf"),
    publishTime: integer("publish_time").notNull(),
    source: text("source", { enum: ["pyth", "coinbase"] }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    lookup: index("price_samples_lookup_idx").on(t.asset, t.source, t.publishTime),
    uniq: uniqueIndex("price_samples_uniq_idx").on(t.asset, t.source, t.publishTime),
  }),
);

export const events = pgTable(
  "events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    level: text("level", { enum: ["info", "warn", "error"] }).notNull(),
    type: text("type").notNull(),
    message: text("message").notNull(),
    ref: text("ref"),
    sig: text("sig"),
    ts: timestamp("ts", { withTimezone: true }).notNull().defaultNow(),
    /** The same event again within 10 minutes bumps this instead of adding a row. */
    repeatCount: integer("repeat_count").notNull().default(1),
    lastTs: timestamp("last_ts", { withTimezone: true }),
  },
  (t) => ({ tsIdx: index("events_ts_idx").on(t.ts) }),
);

/**
 * Idempotent sends: a signed transaction is stored BEFORE it is sent. On a
 * retry the same bytes are re-sent until confirmed or the blockhash expires;
 * only then is the action rebuilt.
 */
export const txIntents = pgTable("tx_intents", {
  key: text("key").primaryKey(),
  kind: text("kind").notNull(),
  signedTx: text("signed_tx").notNull(),
  sig: text("sig").notNull(),
  lastValidBlockHeight: bigint("last_valid_block_height", { mode: "number" }).notNull(),
  attempt: integer("attempt").notNull().default(1),
  status: text("status", { enum: ["sent", "confirmed", "failed", "expired"] }).notNull(),
  error: text("error"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const keeperState = pgTable("keeper_state", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  boolValue: boolean("bool_value"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A batch: every Ruky market with the same end time. Rows exist once a batch has settled. */
export const batches = pgTable("batches", {
  endTs: integer("end_ts").primaryKey(),
  status: text("status", { enum: ["open", "closing", "settling", "settled"] }).notNull(),
  rebateStatus: text("rebate_status", { enum: ["pending", "paid", "none"] }).notNull().default("pending"),
  settledAt: timestamp("settled_at", { withTimezone: true }),
});

/** Outside wallets taking the other side of covers: selling protection (a swap) or backing a batch (liquidity). */
export const backerPositions = pgTable(
  "backer_positions",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    wallet: text("wallet").notNull(),
    endTs: integer("end_ts").notNull(),
    market: text("market").notNull(),
    mode: text("mode", { enum: ["sell", "lp"] }).notNull(),
    /** Token side bought when selling protection. */
    side: text("side", { enum: ["yes", "no"] }),
    amountIn: raw("amount_in").notNull(),
    tokens: raw("tokens"),
    /** pm-AMM LP shares are u128 (about 1e21 per 5 mUSDC), past bigint: stored as a decimal string. */
    shares: numeric("shares", { precision: 40, scale: 0 }),
    txSig: text("tx_sig").notNull(),
    collectedSig: text("collected_sig"),
    /** mUSDC back from collect (or withdraw), raw. */
    returned: raw("returned"),
    pnl: doublePrecision("pnl"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    sigMarket: uniqueIndex("backer_positions_sig_market_idx").on(t.txSig, t.market),
    walletIdx: index("backer_positions_wallet_idx").on(t.wallet),
    endIdx: index("backer_positions_end_idx").on(t.endTs),
  }),
);

/** Ruky's creator-fee share paid to a batch's liquidity backers, from the builder wallet (off-chain promise). */
export const batchRebates = pgTable(
  "batch_rebates",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    endTs: integer("end_ts").notNull(),
    wallet: text("wallet").notNull(),
    amount: raw("amount").notNull(),
    txSig: text("tx_sig"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ uniq: uniqueIndex("batch_rebates_end_wallet_idx").on(t.endTs, t.wallet) }),
);

/** Every transaction on a Ruky market or the Ruky program, decoded once by the indexer. */
export const chainTxs = pgTable(
  "chain_txs",
  {
    sig: text("sig").primaryKey(),
    slot: bigint("slot", { mode: "number" }).notNull(),
    blockTime: integer("block_time"),
    signer: text("signer").notNull(),
    /** Who the tx acts for: the signer, or a cover's owner when the keeper signs for the cover. */
    actor: text("actor").notNull(),
    program: text("program", { enum: ["pm_amm", "ruky", "other"] }).notNull(),
    /** Main instruction: the Ruky one if any, else the pm-AMM one. */
    ix: text("ix").notNull(),
    /** The pm-AMM instruction inside (top-level or CPI); "swap" when the tx swaps. */
    pmIx: text("pm_ix"),
    market: text("market"),
    /** mUSDC that moved in the main leg (raw, absolute). */
    usdcAmount: raw("usdc_amount"),
    /** Builder's mUSDC increase in this tx when someone else swapped (raw). */
    creatorFee: raw("creator_fee"),
    /** mUSDC a cover owner received in this tx (settle_hedge, claim_and_roll). */
    payout: raw("payout"),
    ok: boolean("ok").notNull().default(true),
  },
  (t) => ({
    marketIdx: index("chain_txs_market_idx").on(t.market),
    timeIdx: index("chain_txs_time_idx").on(t.blockTime),
  }),
);

/** Where the indexer stopped for each address (newest signature stored). */
export const indexerCursors = pgTable("indexer_cursors", {
  address: text("address").primaryKey(),
  lastSig: text("last_sig"),
  /** Market settled and fully read: not polled again. */
  done: boolean("done").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
