/**
 * The RPC the server and the scripts use: the dedicated endpoint from RPC_URL (it holds an API key), else the
 * public devnet one. Server and scripts only: never import this from browser code. The browser talks to
 * /api/rpc (lib/rpc.ts), so neither this endpoint nor its key is ever in a browser bundle.
 */
export const PUBLIC_DEVNET_RPC = "https://api.devnet.solana.com";

export const serverRpcUrl = () => process.env.RPC_URL?.trim() || PUBLIC_DEVNET_RPC;
