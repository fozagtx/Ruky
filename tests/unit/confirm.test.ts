import { describe, expect, it, vi } from "vitest";
import { confirmSignature } from "@/lib/rpc";

const status = (v: unknown) => ({ value: [v] }) as never;

describe("confirmSignature", () => {
  it("resolves once the status is confirmed, polling only getSignatureStatuses", async () => {
    const conn = {
      getSignatureStatuses: vi.fn().mockResolvedValueOnce(status(null)).mockResolvedValueOnce(status({ err: null, confirmationStatus: "processed" })).mockResolvedValue(status({ err: null, confirmationStatus: "confirmed" })),
      getBlockHeight: vi.fn().mockResolvedValue(10),
    };
    expect(await confirmSignature(conn, "SIG", 100, { pollMs: 0 })).toEqual({ err: null });
    expect(conn.getSignatureStatuses).toHaveBeenCalledTimes(3);
  });

  it("returns the transaction's error", async () => {
    const conn = { getSignatureStatuses: vi.fn().mockResolvedValue(status({ err: { InstructionError: [0, "Custom"] }, confirmationStatus: "confirmed" })), getBlockHeight: vi.fn() };
    expect(await confirmSignature(conn, "SIG", 100, { pollMs: 0 })).toEqual({ err: { InstructionError: [0, "Custom"] } });
  });

  it("keeps asking through a busy RPC", async () => {
    const conn = {
      getSignatureStatuses: vi.fn().mockRejectedValueOnce(new Error("429")).mockResolvedValue(status({ err: null, confirmationStatus: "finalized" })),
      getBlockHeight: vi.fn(),
    };
    expect(await confirmSignature(conn, "SIG", 100, { pollMs: 0 })).toEqual({ err: null });
  });

  it("gives up once the blockhash has expired and the signature never showed", async () => {
    const conn = { getSignatureStatuses: vi.fn().mockResolvedValue(status(null)), getBlockHeight: vi.fn().mockResolvedValue(101) };
    await expect(confirmSignature(conn, "SIG", 100, { pollMs: 0 })).rejects.toThrow(/expired/);
  });

  it("times out", async () => {
    const conn = { getSignatureStatuses: vi.fn().mockResolvedValue(status(null)), getBlockHeight: vi.fn().mockResolvedValue(10) };
    await expect(confirmSignature(conn, "SIG", 100, { pollMs: 0, timeoutMs: 20 })).rejects.toThrow(/Timed out/);
  });
});
