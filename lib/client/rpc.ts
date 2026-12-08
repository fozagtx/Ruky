import { Connection } from "@solana/web3.js";
import { config } from "@/lib/config";

/** Confirmations listen on the public websocket: it carries no per-request limit that hurts here. */
export const PUBLIC_WS = config.rpcUrl.replace(/^http/, "ws");

/**
 * The browser's RPC: Ruky's own /api/rpc, which forwards to the dedicated devnet RPC (its key stays on the
 * server). On the server (no window) it is the public endpoint.
 */
export const browserRpc = () => (typeof window === "undefined" ? config.rpcUrl : `${window.location.origin}/api/rpc`);

export const browserConnection = () => new Connection(browserRpc(), { commitment: "confirmed", wsEndpoint: PUBLIC_WS });
