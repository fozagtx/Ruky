import { describe, expect, it } from "vitest";
import { amountOf, askHref, askSummary, parseAsk, periodOf } from "@/lib/ask";

describe("Start page sentence", () => {
  it("reads the amount, ignoring durations", () => {
    expect(amountOf("insure $2,000 of SOL for 24 hours")).toBe(2000);
    expect(amountOf("cover 5k of SOL for 4h")).toBe(5000);
    expect(amountOf("protect 1.5m")).toBe(1_500_000);
    expect(amountOf("insure my SOL for the next 4 hours")).toBeNull();
    expect(amountOf("24h cover")).toBeNull();
  });

  it("reads the period", () => {
    expect(periodOf("for 24 hours")).toBe(86_400);
    expect(periodOf("for a day")).toBe(86_400);
    expect(periodOf("next 4 hours")).toBe(14_400);
    expect(periodOf("for the weekend")).toBeNull();
  });

  it("sends a cover request to the ticket with its settings", () => {
    const a = parseAsk("insure $5,000 of SOL for the next 24 hours");
    expect(a).toEqual({ kind: "protect", size: 5000, periodSecs: 86_400, side: "long" });
    expect(askHref(a)).toBe("/?size=5000&period=24h#protect");
  });

  it("reads a short", () => {
    const a = parseAsk("protect my $2,000 SOL short for 24 hours");
    expect(a).toMatchObject({ kind: "protect", size: 2000, periodSecs: 86_400, side: "short" });
    expect(askHref(a)).toBe("/?size=2000&period=24h&side=short#protect");
  });

  it("a bare cover request opens the ticket with its defaults", () => {
    expect(askHref(parseAsk("insure my SOL"))).toBe("/#protect");
  });

  it("routes the other intents", () => {
    expect(parseAsk("show my covers").kind).toBe("covers");
    expect(parseAsk("stop my cover").kind).toBe("covers");
    expect(parseAsk("earn by backing other people's covers").kind).toBe("earn");
    expect(parseAsk("back the next batch with 50 mUSDC").kind).toBe("earn");
    expect(parseAsk("show the proof").kind).toBe("proof");
    expect(parseAsk("how does Ruky pay out").kind).toBe("how");
  });

  it("does not guess when it cannot read it", () => {
    expect(parseAsk("").kind).toBe("unknown");
    expect(parseAsk("hello there").kind).toBe("unknown");
    expect(askHref(parseAsk("hello there"))).toBeNull();
    expect(askSummary(parseAsk("hello there"))).toBeNull();
  });

  it("says what it understood", () => {
    expect(askSummary(parseAsk("insure $1,000 of SOL for 4 hours"))).toBe("Cover $1,000 of SOL for the next 4 hours. You review the ticket first.");
  });
});
