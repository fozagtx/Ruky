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
          <CartesianGrid stroke="#15130F14" vertical={false} />
          <XAxis
            dataKey="price"
            type="number"
            domain={["dataMin", "dataMax"]}
            tickFormatter={(v: number) => `$${v.toFixed(1)}`}
            tick={{ fontFamily: "var(--font-mono)", fontSize: 11, fill: "#15130FB3" }}
            stroke="#15130F40"
          />
          <YAxis
            tickFormatter={(v: number) => v.toFixed(0)}
            tick={{ fontFamily: "var(--font-mono)", fontSize: 11, fill: "#15130FB3" }}
            stroke="#15130F40"
            width={44}
          />
          <ReferenceLine y={0} stroke="#15130F40" />
          <ReferenceLine x={strike} stroke="#15130F" strokeDasharray="3 3" label={{ value: "K", position: "top", fontFamily: "var(--font-mono)", fontSize: 11 }} />
          {stop !== undefined && stop !== strike ? <ReferenceLine x={stop} stroke="#B8301F" strokeDasharray="2 4" label={{ value: "reference stop", position: "insideBottomLeft", fill: "#B8301F", fontFamily: "var(--font-mono)", fontSize: 11 }} /> : null}
          <ReferenceLine x={entry} stroke="#15130F66" label={{ value: "entry", position: "top", fill: "#15130FB3", fontFamily: "var(--font-mono)", fontSize: 11 }} />
          <Tooltip
            formatter={(v, n) => { const x = Number(v); return [`${x >= 0 ? "+" : ""}${x.toFixed(2)}`, n === "hedged" ? "With cover" : "Without cover"]; }}
            labelFormatter={(v) => `SOL $${Number(v).toFixed(2)}`}
            contentStyle={{ background: "#F2ECE0", border: "1px solid #15130F", borderRadius: 6, fontFamily: "var(--font-mono)", fontSize: 12 }}
          />
          <Line type="linear" dataKey="unhedged" stroke="#15130F80" strokeWidth={1.5} dot={false} isAnimationActive={false} />
          <Line type="linear" dataKey="hedged" stroke="#5B47E0" strokeWidth={2.5} dot={false} isAnimationActive={false} />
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
