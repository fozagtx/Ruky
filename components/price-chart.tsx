"use client";
import { useEffect, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PYTH_SOL_USD_FEED } from "@/lib/solana/constants";
import { solscanAccount, usd } from "@/components/ui";

interface Data {
  hours: number;
  points: { t: number; p: number }[];
  markets: { pubkey: string; name: string; strike: number; endTs: number }[];
}

const RANGES = [1, 6, 24] as const;
const hhmm = (t: number) => new Date(t * 1000).toISOString().slice(11, 16);
const axisTick = { fontFamily: "var(--font-mono)", fontSize: 11, fill: "rgb(var(--ink) / 0.7)" };

/** SOL/USD over time from the Pyth prices the keeper logs every 10 s, with open markets' strikes. */
export function PriceChart({
  initialHours = 6,
  strike = null,
  strikeLabel,
  showMarkets = true,
}: {
  initialHours?: (typeof RANGES)[number];
  /** A strike to draw in place of (or beside) the open markets' strikes, e.g. the quote's. */
  strike?: number | null;
  strikeLabel?: string;
  showMarkets?: boolean;
}) {
  const [hours, setHours] = useState<number>(initialHours);
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch(`/api/prices?hours=${hours}`, { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<Data>) : Promise.reject(new Error(String(r.status)))))
        .then((d) => {
          if (!live) return;
          setData(d);
          setFailed(false);
        })
        .catch(() => {
          if (live) setFailed(true);
        });
    void load();
    const id = setInterval(load, 15_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [hours]);

  const pts = data?.hours === hours ? data.points : [];
  const last = pts.length ? pts[pts.length - 1] : null;
  const first = pts.length ? pts[0] : null;
  const change = last && first ? last.p - first.p : null;
  const strikes = showMarkets ? (data?.markets ?? []).filter((m, i, a) => a.findIndex((x) => x.strike === m.strike) === i) : [];
  const ps = pts
    .map((x) => x.p)
    .concat(strikes.map((m) => m.strike))
    .concat(strike ? [strike] : []);
  const lo = ps.length ? Math.min(...ps) : 0;
  const hi = ps.length ? Math.max(...ps) : 1;
  const pad = Math.max((hi - lo) * 0.08, 0.05);

  return (
    <div className="rounded-[8px] border border-ink-line bg-cream p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="font-mono text-[13px] text-ink-soft">
          SOL/USD ·{" "}
          <a className="tx" href={solscanAccount(PYTH_SOL_USD_FEED.toBase58())} target="_blank" rel="noreferrer">
            Pyth feed ↗
          </a>
          <div className="mt-1 font-sans text-[28px] leading-none text-ink">
            {last ? usd(last.p) : "…"}
            {change !== null && first ? (
              <span className={`ml-3 font-mono text-[13px] ${change >= 0 ? "text-payout" : "text-error"}`}>
                {change >= 0 ? "+" : ""}
                {change.toFixed(2)} ({((change / first.p) * 100).toFixed(2)}%) in {hours} h
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex gap-1 font-mono text-[12px]">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setHours(r)}
              className={`rounded-[6px] border px-2.5 py-1 ${r === hours ? "border-ink bg-ink text-cream" : "border-ink-line text-ink-soft hover:border-ink"}`}
            >
              {r}h
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 h-[260px] w-full" role="img" aria-label={`SOL price over the last ${hours} hours`}>
        {pts.length < 2 ? (
          <p className="pt-24 text-center font-mono text-[13px] text-ink-soft">{failed ? "Could not load prices. Retrying." : "Loading prices…"}</p>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={pts} margin={{ top: 8, right: 24, bottom: 4, left: 0 }}>
              <CartesianGrid stroke="rgb(var(--ink) / 0.08)" vertical={false} />
              <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} tickFormatter={hhmm} tick={axisTick} stroke="rgb(var(--ink) / 0.25)" minTickGap={40} />
              <YAxis domain={[lo - pad, hi + pad]} tickFormatter={(v: number) => `$${v.toFixed(2)}`} tick={axisTick} stroke="rgb(var(--ink) / 0.25)" width={58} />
              {strikes.map((m) => (
                <ReferenceLine
                  key={m.pubkey}
                  y={m.strike}
                  stroke="rgb(var(--violet))"
                  strokeDasharray="4 4"
                  label={{ value: `${usd(m.strike)} @ ${hhmm(m.endTs)}`, position: "insideTopLeft", fill: "rgb(var(--violet))", fontFamily: "var(--font-mono)", fontSize: 10 }}
                />
              ))}
              {strike ? (
                <ReferenceLine
                  y={strike}
                  stroke="rgb(var(--violet))"
                  strokeWidth={1.5}
                  strokeDasharray="6 3"
                  label={{ value: strikeLabel ?? usd(strike), position: "insideBottomLeft", fill: "rgb(var(--violet))", fontFamily: "var(--font-mono)", fontSize: 11 }}
                />
              ) : null}
              <Tooltip
                formatter={(v) => [usd(Number(v)), "SOL"]}
                labelFormatter={(t) => `${hhmm(Number(t))} GMT`}
                contentStyle={{ background: "rgb(var(--cream))", border: "1px solid rgb(var(--ink))", borderRadius: 6, fontFamily: "var(--font-mono)", fontSize: 12 }}
              />
              <Line type="linear" dataKey="p" stroke="rgb(var(--ink))" strokeWidth={1.75} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
      <p className="mt-3 font-mono text-[12px] text-ink-soft">
        Real Pyth prices that Ruky logs every 10 s and uses to settle markets. Times in GMT.
        {strike ? " Dashed line: where this cover starts to pay." : strikes.length ? " Dashed lines: strikes of the markets open now." : ""}
      </p>
    </div>
  );
}
