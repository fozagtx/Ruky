"use client";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface PayoffPoint {
  price: number;
  unhedged: number;
  hedged: number;
}

/** P&L at expiry versus SOL price, with and without the Ruky hedge. */
export function PayoffChart({ data, entry, strike, stop }: { data: PayoffPoint[]; entry: number; strike: number; stop?: number }) {
  return (
    <div className="w-full" role="img" aria-label="Payoff at expiry with and without cover">
      <div className="h-[300px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 16, right: 28, bottom: 4, left: 0 }}>
          <CartesianGrid stroke="rgb(var(--ink) / 0.08)" vertical={false} />
          <XAxis
            dataKey="price"
            type="number"
            domain={["dataMin", "dataMax"]}
            tickFormatter={(v: number) => `$${v.toFixed(1)}`}
            tick={{ fontFamily: "var(--font-mono)", fontSize: 11, fill: "rgb(var(--ink) / 0.7)" }}
            stroke="rgb(var(--ink) / 0.25)"
          />
          <YAxis
            tickFormatter={(v: number) => v.toFixed(0)}
            tick={{ fontFamily: "var(--font-mono)", fontSize: 11, fill: "rgb(var(--ink) / 0.7)" }}
            stroke="rgb(var(--ink) / 0.25)"
            width={44}
          />
          <ReferenceLine y={0} stroke="rgb(var(--ink) / 0.25)" />
          <ReferenceLine x={strike} stroke="rgb(var(--ink))" strokeDasharray="3 3" label={{ value: "K", position: "top", fontFamily: "var(--font-mono)", fontSize: 11 }} />
          {stop !== undefined && stop !== strike ? <ReferenceLine x={stop} stroke="rgb(var(--error))" strokeDasharray="2 4" label={{ value: "reference stop", position: "insideBottomLeft", fill: "rgb(var(--error))", fontFamily: "var(--font-mono)", fontSize: 11 }} /> : null}
          <ReferenceLine x={entry} stroke="rgb(var(--ink) / 0.4)" label={{ value: "entry", position: "top", fill: "rgb(var(--ink) / 0.7)", fontFamily: "var(--font-mono)", fontSize: 11 }} />
          <Tooltip
            formatter={(v, n) => { const x = Number(v); return [`${x >= 0 ? "+" : ""}${x.toFixed(2)}`, n === "hedged" ? "With cover" : "Without cover"]; }}
            labelFormatter={(v) => `SOL $${Number(v).toFixed(2)}`}
            contentStyle={{ background: "rgb(var(--cream))", border: "1px solid rgb(var(--ink))", borderRadius: 6, fontFamily: "var(--font-mono)", fontSize: 12 }}
          />
          <Line type="linear" dataKey="unhedged" stroke="rgb(var(--ink) / 0.5)" strokeWidth={1.5} dot={false} isAnimationActive={false} />
          <Line type="linear" dataKey="hedged" stroke="rgb(var(--violet))" strokeWidth={2.5} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
      </div>
      <div className="mt-3 flex gap-6 font-mono text-[12px] text-ink-soft">
        <span className="flex items-center gap-2"><span className="h-0.5 w-5 bg-ink-mute" />Without cover</span>
        <span className="flex items-center gap-2"><span className="h-0.5 w-5 bg-violet" />With cover</span>
      </div>
    </div>
  );
}
