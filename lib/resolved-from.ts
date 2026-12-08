/** Where a market's resolution price came from, in words. Safe on server and client. */
export function resolvedFrom(m: { resolveSource?: string | null; resolveTs?: number | null; resolvePrice?: number | null }): string | null {
  if (m.resolvePrice == null) return null;
  const at = m.resolveTs ? ` at ${new Date(m.resolveTs * 1000).toISOString().slice(11, 19)} GMT` : "";
  switch (m.resolveSource) {
    case "coinbase_logged":
      return `Coinbase sample (Pyth missing)${at}`;
    case "coinbase_candle":
      return `Coinbase 1m candle (Pyth missing)${at}`;
    default:
      return `Pyth${at}`;
  }
}
