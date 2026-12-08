"use client";
import { RukyClient } from "@/lib/solana/ruky-client";
import { MINT } from "@/lib/client/burner";
import type { useRukyWallet } from "@/lib/client/wallet";
import { recordCover, type PositionInput, type QuoteResult } from "@/app/actions";

type RukyWallet = ReturnType<typeof useRukyWallet>;

/**
 * Fund the wallet in use if it is short, sign one open_cover, and record it.
 * Shared by the Protect form on / and step 2 of /try. Returns the cover and its owner.
 */
export async function openCover(
  wallet: RukyWallet,
  quote: QuoteResult,
  input: PositionInput,
  opts: { venue?: string; onBusy: (text: string) => void },
): Promise<{ pubkey: string; owner: string }> {
  const own = wallet.kind === "wallet";
  const budget = Math.ceil(quote.budget * 1e6) / 1e6;
  opts.onBusy(own ? "Checking your wallet…" : wallet.publicKey ? "Checking your test wallet…" : "Creating your test wallet…");
  const owner = await wallet.ensure(budget);
  opts.onBusy(wallet.viaApp ? `Opening ${wallet.walletName}…` : own ? "Approve in your wallet…" : "Signing once…");
  const ruky = new RukyClient(wallet.conn, MINT);
  const ixs = await ruky.ixOpenCover(owner, {
    coverId: BigInt(Date.now()),
    side: input.side,
    size: BigInt(Math.round(input.size * 1e6)),
    entryPrice: BigInt(Math.round(quote.entry * 1e6)),
    coverBps: Math.round(input.coverPct * 10_000),
    periodSecs: input.periodSecs,
    periodsTotal: input.periods,
    perPeriodCap: BigInt(Math.ceil(Math.min(quote.perPeriodCap, budget) * 1e6)),
    budget: BigInt(Math.round(budget * 1e6)),
  });
  const sig = await wallet.send(ixs, owner, () => opts.onBusy("Confirming on devnet…"), { kind: "open", venue: opts.venue });
  opts.onBusy("Recording your cover…");
  const res = await recordCover(sig, opts.venue);
  if (!res.ok) throw new Error(res.error);
  return { pubkey: res.pubkey, owner: owner.toBase58() };
}
