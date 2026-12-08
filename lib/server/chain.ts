import "server-only";
import { config } from "@/lib/config";
import { Connection, PublicKey } from "@solana/web3.js";
import { RukyClient } from "@/lib/solana/ruky-client";
import { serverRpcUrl } from "@/lib/keeper/env";
import { PM_AMM_PROGRAM_ID, RUKY_PROGRAM_ID } from "@/lib/solana/constants";

const g = globalThis as unknown as { __rukyRead?: RukyClient };

/** Read-only chain client for pages and API routes (no keys). */
export function readClient(): RukyClient {
  if (!g.__rukyRead) {
    const conn = new Connection(serverRpcUrl(), "confirmed");
    g.__rukyRead = new RukyClient(conn, new PublicKey(config.collateralMint));
  }
  return g.__rukyRead;
}

export interface TrustFacts {
  admin: string;
  keeper: string;
  marketAuthority: string;
  paused: boolean;
  /** null: the program is immutable. */
  rukyUpgradeAuthority: string | null;
  pmAmmUpgradeAuthority: string | null;
}

/** An upgradeable program's authority, read from its ProgramData account. null = immutable. */
async function upgradeAuthority(program: PublicKey): Promise<string | null> {
  const conn = readClient().connection;
  const acct = await conn.getAccountInfo(program);
  if (!acct || acct.data.length < 36) throw new Error(`no program at ${program.toBase58()}`);
  const programData = new PublicKey(acct.data.subarray(4, 36));
  const pd = await conn.getAccountInfo(programData, { dataSlice: { offset: 0, length: 45 } });
  if (!pd) throw new Error(`no ProgramData for ${program.toBase58()}`);
  // ProgramData: u32 tag, u64 slot, Option<Pubkey> upgrade authority.
  return pd.data[12] === 1 ? new PublicKey(pd.data.subarray(13, 45)).toBase58() : null;
}

let trustCache: { at: number; value: TrustFacts | null } = { at: 0, value: null };
/** Who holds which key, read live from devnet (cached 60 s). */
export async function trustFacts(): Promise<TrustFacts | null> {
  if (Date.now() - trustCache.at < 60_000) return trustCache.value;
  const [cfg, ruky, pm] = await Promise.all([
    readClient().fetchConfig(),
    upgradeAuthority(RUKY_PROGRAM_ID),
    upgradeAuthority(PM_AMM_PROGRAM_ID),
  ]);
  const value = cfg
    ? {
        admin: cfg.admin.toBase58(),
        keeper: cfg.keeper.toBase58(),
        marketAuthority: cfg.marketAuthority.toBase58(),
        paused: cfg.paused,
        rukyUpgradeAuthority: ruky,
        pmAmmUpgradeAuthority: pm,
      }
    : null;
  trustCache = { at: Date.now(), value };
  return value;
}

let pausedCache = { at: 0, value: false };
export async function isPaused(): Promise<boolean> {
  if (Date.now() - pausedCache.at < 15_000) return pausedCache.value;
  const cfg = await readClient().fetchConfig();
  pausedCache = { at: Date.now(), value: cfg?.paused ?? false };
  return pausedCache.value;
}
