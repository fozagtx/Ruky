import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/rpc/route";

const HELIUS = "https://devnet.helius-rpc.com/?api-key=SECRET-KEY-123";
const call = (body: unknown, raw = false) =>
  POST(new Request("http://localhost/api/rpc", { method: "POST", body: raw ? (body as string) : JSON.stringify(body) }));

describe("/api/rpc", () => {
  beforeEach(() => {
    process.env.RPC_URL = HELIUS;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.RPC_URL;
  });

  it("forwards a call to RPC_URL unchanged", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response('{"jsonrpc":"2.0","id":1,"result":42}', { status: 200 }));
    const body = { jsonrpc: "2.0", id: 1, method: "getBalance", params: ["x"] };
    const res = await call(body);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('{"jsonrpc":"2.0","id":1,"result":42}');
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0]?.[0]).toBe(HELIUS);
    expect((f.mock.calls[0]?.[1] as RequestInit).body).toBe(JSON.stringify(body));
  });

  it("forwards a batch as one request, body intact", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("[]", { status: 200 }));
    const batch = [
      { jsonrpc: "2.0", id: 1, method: "getBalance", params: ["x"] },
      { jsonrpc: "2.0", id: 2, method: "getLatestBlockhash", params: [] },
    ];
    expect((await call(batch)).status).toBe(200);
    expect(f).toHaveBeenCalledTimes(1);
    expect((f.mock.calls[0]?.[1] as RequestInit).body).toBe(JSON.stringify(batch));
  });

  it("never shows the key to the caller", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response('{"jsonrpc":"2.0","id":1,"result":1}', { status: 200 }));
    const ok = await call({ jsonrpc: "2.0", id: 1, method: "getSlot", params: [] });
    expect(JSON.stringify([...ok.headers.entries()]) + (await ok.text())).not.toContain("SECRET-KEY");
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("connect to devnet.helius-rpc.com?api-key=SECRET-KEY-123 failed"));
    const down = await call({ jsonrpc: "2.0", id: 1, method: "getSlot", params: [] });
    expect(down.status).toBe(502);
    expect(await down.text()).not.toContain("SECRET-KEY");
  });

  it("refuses calls the app never makes, and any batch holding one", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    expect((await call({ jsonrpc: "2.0", id: 1, method: "requestAirdrop", params: [] })).status).toBe(403);
    expect((await call([{ jsonrpc: "2.0", id: 1, method: "getSlot" }, { jsonrpc: "2.0", id: 2, method: "getProgramAccounts" }])).status).toBe(403);
    expect((await call("nope", true)).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });

  it("tries the public endpoint only when the dedicated one is rate limited", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("busy", { status: 429 }))
      .mockResolvedValueOnce(new Response("busy", { status: 429 }))
      .mockResolvedValueOnce(new Response('{"jsonrpc":"2.0","id":1,"result":7}', { status: 200 }));
    const res = await call({ jsonrpc: "2.0", id: 1, method: "getSlot", params: [] });
    vi.useRealTimers();
    expect(res.status).toBe(200);
    expect(f.mock.calls.map((c) => c[0])).toEqual([HELIUS, HELIUS, "https://api.devnet.solana.com"]);
  });
});
