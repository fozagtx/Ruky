import { describe, expect, it } from "vitest";
import { WELCOME_MIN_SOL, WELCOME_USDC, needsWelcome, received, welcomeFailureMatters, welcomeText } from "@/lib/client/welcome";
import { config } from "@/lib/config";

describe("welcome test money", () => {
  it("a wallet with nothing yet needs it", () => {
    expect(needsWelcome(null)).toBe(true);
    expect(needsWelcome({ sol: 0, usdc: 0 })).toBe(true);
  });

  it("a funded wallet is left alone", () => {
    expect(needsWelcome({ sol: 0.02, usdc: WELCOME_USDC })).toBe(false);
    expect(needsWelcome({ sol: 1, usdc: 500 })).toBe(false);
  });

  it("short on either mUSDC or SOL needs it", () => {
    expect(needsWelcome({ sol: 0.02, usdc: WELCOME_USDC - 0.01 })).toBe(true);
    expect(needsWelcome({ sol: WELCOME_MIN_SOL - 0.001, usdc: 200 })).toBe(true);
  });

  it("the welcome amount fits inside what the server will send one wallet", () => {
    expect(WELCOME_USDC).toBeLessThanOrEqual(config.testFunds.maxUsdcPerWallet);
    expect(config.testFunds.solPerWallet).toBeGreaterThanOrEqual(WELCOME_MIN_SOL);
  });

  it("a refused top-up is only shown to someone who cannot open a cover", () => {
    expect(welcomeFailureMatters(null)).toBe(true);
    expect(welcomeFailureMatters({ sol: 0.02, usdc: 1 })).toBe(true);
    expect(welcomeFailureMatters({ sol: 0.001, usdc: 40 })).toBe(true);
    expect(welcomeFailureMatters({ sol: 0.02, usdc: 30 })).toBe(false);
  });

  it("says what they got, and does not tell them to do anything", () => {
    expect(welcomeText({ kind: "working" })).toBe("Adding free test money to your wallet…");
    const done = welcomeText({ kind: "done", usdc: 50 });
    expect(done).toBe("You just got 50.00 free test mUSDC to try Ruky. It is devnet money, not real.");
    expect(done).not.toMatch(/open a cover/i);
    expect(welcomeText({ kind: "failed", detail: "Ruky's test money is used up for today." })).toBe("Ruky's test money is used up for today.");
    expect(welcomeText({ kind: "failed", detail: "" })).toBe("Couldn't add test money. Try again in a minute.");
  });

  it("reports what was received, not the whole balance", () => {
    expect(received({ sol: 0.01, usdc: 20 }, { sol: 0.02, usdc: 50 })).toBe(30);
    expect(received(null, { sol: 0.02, usdc: 50 })).toBe(50);
    expect(received({ sol: 0, usdc: 80 }, { sol: 0.02, usdc: 50 })).toBe(0);
  });
});
