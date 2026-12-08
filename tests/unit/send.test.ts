import { describe, expect, it, vi } from "vitest";
import { friendlyTxError, isBlockhashLag, sendSigned } from "@/lib/client/send";

const lag = () => new Error("Simulation failed. Message: Transaction simulation failed: Blockhash not found. Logs: []");

describe("sendSigned", () => {
  it("sends once when the node accepts it", async () => {
    const conn = { sendRawTransaction: vi.fn().mockResolvedValue("SIG"), getBlockHeight: vi.fn() };
    expect(await sendSigned(conn, new Uint8Array(1), 100, { waitMs: 0 })).toBe("SIG");
    expect(conn.sendRawTransaction).toHaveBeenCalledTimes(1);
  });

  it("sends the same bytes again when the node has not seen the blockhash yet", async () => {
    const raw = new Uint8Array([1, 2, 3]);
    const conn = {
      sendRawTransaction: vi.fn().mockRejectedValueOnce(lag()).mockRejectedValueOnce(lag()).mockResolvedValue("SIG"),
      getBlockHeight: vi.fn().mockResolvedValue(50),
    };
    expect(await sendSigned(conn, raw, 100, { waitMs: 0 })).toBe("SIG");
    expect(conn.sendRawTransaction).toHaveBeenCalledTimes(3);
    expect(conn.sendRawTransaction.mock.calls.every((c) => c[0] === raw)).toBe(true);
  });

  it("skips the pre-flight check on the last try", async () => {
    const conn = { sendRawTransaction: vi.fn().mockRejectedValue(lag()), getBlockHeight: vi.fn().mockResolvedValue(50) };
    await expect(sendSigned(conn, new Uint8Array(1), 100, { tries: 3, waitMs: 0 })).rejects.toThrow(/blockhash not found/i);
    expect(conn.sendRawTransaction.mock.calls[2]?.[1]).toEqual({ skipPreflight: true });
  });

  it("stops at once when the blockhash has really expired", async () => {
    const conn = { sendRawTransaction: vi.fn().mockRejectedValue(lag()), getBlockHeight: vi.fn().mockResolvedValue(101) };
    await expect(sendSigned(conn, new Uint8Array(1), 100, { waitMs: 0 })).rejects.toThrow();
    expect(conn.sendRawTransaction).toHaveBeenCalledTimes(1);
  });

  it("does not retry other errors", async () => {
    const conn = { sendRawTransaction: vi.fn().mockRejectedValue(new Error("custom program error: 0x1771")), getBlockHeight: vi.fn() };
    await expect(sendSigned(conn, new Uint8Array(1), 100, { waitMs: 0 })).rejects.toThrow(/0x1771/);
    expect(conn.sendRawTransaction).toHaveBeenCalledTimes(1);
  });
});

describe("friendlyTxError", () => {
  it("never shows the raw blockhash error", () => {
    const m = friendlyTxError(lag());
    expect(m).toMatch(/nothing was charged/i);
    expect(m).not.toMatch(/simulation|blockhash/i);
    expect(isBlockhashLag(lag())).toBe(true);
  });
  it("explains an expired transaction", () => {
    expect(friendlyTxError(new Error("Signature abc has expired: block height exceeded."))).toMatch(/try again/i);
  });
  it("explains a wallet that is short of money", () => {
    expect(friendlyTxError(new Error("Transaction simulation failed: custom program error: 0x1"))).toMatch(/enough test money/i);
  });
  it("hides any other simulation failure", () => {
    expect(friendlyTxError(new Error("Simulation failed. Message: something odd"))).not.toMatch(/simulation/i);
  });
  it("keeps messages that are already plain", () => {
    expect(friendlyTxError(new Error("You cancelled it in your wallet."))).toBe("You cancelled it in your wallet.");
    expect(friendlyTxError(new Error("Sign in with the account that owns this cover."))).toBe("Sign in with the account that owns this cover.");
  });
});
