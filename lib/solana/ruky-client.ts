/**
 * Instruction builders for the Ruky Cover program. Shared by the browser
 * (open/close), the keeper (buy/claim/settle/pause) and the tests.
 */
import { AnchorProvider, BN, Program, type Wallet } from "@anchor-lang/core";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  type TransactionInstruction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { PmAmmClient, type MarketAccount } from "@pm-amm/sdk";

import idl from "./idl/ruky_cover.json";
import type { RukyCover } from "./idl/ruky_cover";
import { CU_LIMIT, PM_AMM_PROGRAM_ID, PROTOCOL_DAO, RUKY_PROGRAM_ID } from "./constants";

export type PositionSide = "long" | "short";

export interface OpenCoverInput {
  coverId: bigint;
  side: PositionSide;
  /** All amounts are raw base units (6 dp). */
  size: bigint;
  entryPrice: bigint;
  coverBps: number;
  periodSecs: number;
  periodsTotal: number;
  perPeriodCap: bigint;
  budget: bigint;
}

export interface CoverAccount {
  owner: PublicKey;
  coverId: BN;
  side: { long?: object; short?: object };
  size: BN;
  entryPrice: BN;
  coverBps: number;
  periodSecs: number;
  periodsTotal: number;
  periodsDone: number;
  perPeriodCap: BN;
  budget: BN;
  budgetLeft: BN;
  currentMarket: PublicKey;
  hedgeTokens: BN;
  totalPremium: BN;
  totalPayout: BN;
  status: { active?: object; exhausted?: object };
  openedTs: BN;
  bump: number;
}

const bn = (v: bigint | number) => new BN(v.toString());
const cu = (units: number) => ComputeBudgetProgram.setComputeUnitLimit({ units });

/** Read-only wallet stand-in: builders never sign. */
function readOnlyWallet(pk = Keypair.generate().publicKey): Wallet {
  return {
    publicKey: pk,
    signTransaction: async () => {
      throw new Error("read-only wallet");
    },
    signAllTransactions: async () => {
      throw new Error("read-only wallet");
    },
  } as unknown as Wallet;
}

export function configPda(programId = RUKY_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from("config")], programId)[0];
}

export function coverPda(owner: PublicKey, coverId: bigint, programId = RUKY_PROGRAM_ID): PublicKey {
  const id = Buffer.alloc(8);
  id.writeBigUInt64LE(coverId);
  return PublicKey.findProgramAddressSync([Buffer.from("cover"), owner.toBuffer(), id], programId)[0];
}

export const ata = (mint: PublicKey, owner: PublicKey) =>
  getAssociatedTokenAddressSync(mint, owner, true);

export const isLong = (c: Pick<CoverAccount, "side">) => c.side.long !== undefined;

export class RukyClient {
  readonly program: Program<RukyCover>;
  readonly pm: PmAmmClient;

  constructor(
    readonly connection: Connection,
    readonly collateralMint: PublicKey,
    wallet?: Wallet,
  ) {
    const provider = new AnchorProvider(connection, wallet ?? readOnlyWallet(), {
      commitment: "confirmed",
    });
    this.program = new Program<RukyCover>(idl as RukyCover, provider);
    this.pm = PmAmmClient.readOnly(connection, PM_AMM_PROGRAM_ID, collateralMint);
  }

  // ---------- reads ----------
  async fetchConfig() {
    return this.program.account.config.fetchNullable(configPda());
  }
  async fetchCover(cover: PublicKey): Promise<CoverAccount | null> {
    return (await this.program.account.cover.fetchNullable(cover)) as CoverAccount | null;
  }
  async fetchMarket(market: PublicKey): Promise<MarketAccount> {
    const m = await this.pm.fetchMarket(market);
    if (!m) throw new Error(`market ${market.toBase58()} not found`);
    return m;
  }

  // ---------- owner ----------
  async ixOpenCover(owner: PublicKey, p: OpenCoverInput): Promise<TransactionInstruction[]> {
    const ix = await this.program.methods
      .openCover(
        {
          coverId: bn(p.coverId),
          side: p.side === "long" ? { long: {} } : { short: {} },
          size: bn(p.size),
          entryPrice: bn(p.entryPrice),
          coverBps: p.coverBps,
          periodSecs: p.periodSecs,
          periodsTotal: p.periodsTotal,
          perPeriodCap: bn(p.perPeriodCap),
        },
        bn(p.budget),
      )
      .accountsPartial({
        owner,
        config: configPda(),
        cover: coverPda(owner, p.coverId),
        collateralMint: this.collateralMint,
        ownerUsdc: ata(this.collateralMint, owner),
        vaultUsdc: ata(this.collateralMint, coverPda(owner, p.coverId)),
      })
      .instruction();
    return [ix];
  }

  /** Close a cover. Adds the open-hedge accounts and the owner's YES/NO ATAs when needed. */
  async ixCloseCover(owner: PublicKey, cover: PublicKey): Promise<TransactionInstruction[]> {
    const c = await this.fetchCover(cover);
    if (!c) throw new Error("cover not found");
    const pre: TransactionInstruction[] = [];
    let hedge = {
      hedgeMarket: null as PublicKey | null,
      coverYes: null as PublicKey | null,
      coverNo: null as PublicKey | null,
      ownerYes: null as PublicKey | null,
      ownerNo: null as PublicKey | null,
    };
    if (!c.currentMarket.equals(PublicKey.default)) {
      const m = await this.fetchMarket(c.currentMarket);
      for (const mint of [m.yesMint, m.noMint]) {
        pre.push(createAssociatedTokenAccountIdempotentInstruction(owner, ata(mint, owner), owner, mint));
      }
      hedge = {
        hedgeMarket: c.currentMarket,
        coverYes: ata(m.yesMint, cover),
        coverNo: ata(m.noMint, cover),
        ownerYes: ata(m.yesMint, owner),
        ownerNo: ata(m.noMint, owner),
      };
    }
    const ix = await this.program.methods
      .closeCover()
      .accountsPartial({
        owner,
        cover,
        config: configPda(),
        collateralMint: this.collateralMint,
        vaultUsdc: ata(this.collateralMint, cover),
        ownerUsdc: ata(this.collateralMint, owner),
        ...hedge,
      })
      .instruction();
    return [cu(200_000), ...pre, ix];
  }

  // ---------- keeper ----------
  private feeAccounts(market: MarketAccount) {
    return {
      daoUsdc: ata(this.collateralMint, PROTOCOL_DAO),
      creatorUsdc: ata(this.collateralMint, market.authority),
    };
  }

  async ixBuyHedge(args: {
    keeper: PublicKey;
    cover: PublicKey;
    market: PublicKey;
    amountIn: bigint;
    minOut: bigint;
    marketAccount?: MarketAccount;
  }): Promise<TransactionInstruction[]> {
    const m = args.marketAccount ?? (await this.fetchMarket(args.market));
    const ix = await this.program.methods
      .buyHedge(bn(args.amountIn), bn(args.minOut))
      .accountsPartial({
        keeper: args.keeper,
        config: configPda(),
        cover: args.cover,
        market: args.market,
        collateralMint: this.collateralMint,
        yesMint: m.yesMint,
        noMint: m.noMint,
        marketVault: m.vault,
        vaultUsdc: ata(this.collateralMint, args.cover),
        coverYes: ata(m.yesMint, args.cover),
        coverNo: ata(m.noMint, args.cover),
        ...this.feeAccounts(m),
        pmAmmProgram: PM_AMM_PROGRAM_ID,
      })
      .instruction();
    return [cu(CU_LIMIT.buy), ix];
  }

  private async oldMarketAccounts(cover: PublicKey, c: CoverAccount) {
    const old = await this.fetchMarket(c.currentMarket);
    return {
      oldMarket: c.currentMarket,
      oldYesMint: old.yesMint,
      oldNoMint: old.noMint,
      oldMarketVault: old.vault,
      coverOldYes: ata(old.yesMint, cover),
      coverOldNo: ata(old.noMint, cover),
    };
  }

  async ixClaimAndRoll(args: {
    keeper: PublicKey;
    cover: PublicKey;
    newMarket: PublicKey;
    amountIn: bigint;
    minOut: bigint;
    ownerUsdc?: PublicKey;
  }): Promise<TransactionInstruction[]> {
    const c = await this.fetchCover(args.cover);
    if (!c) throw new Error("cover not found");
    const nm = await this.fetchMarket(args.newMarket);
    const ix = await this.program.methods
      .claimAndRoll(bn(args.amountIn), bn(args.minOut))
      .accountsPartial({
        keeper: args.keeper,
        config: configPda(),
        cover: args.cover,
        collateralMint: this.collateralMint,
        vaultUsdc: ata(this.collateralMint, args.cover),
        ownerUsdc: args.ownerUsdc ?? ata(this.collateralMint, c.owner),
        ...(await this.oldMarketAccounts(args.cover, c)),
        newMarket: args.newMarket,
        newYesMint: nm.yesMint,
        newNoMint: nm.noMint,
        newMarketVault: nm.vault,
        coverNewYes: ata(nm.yesMint, args.cover),
        coverNewNo: ata(nm.noMint, args.cover),
        ...this.feeAccounts(nm),
        pmAmmProgram: PM_AMM_PROGRAM_ID,
      })
      .instruction();
    return [cu(CU_LIMIT.claimAndRoll), ix];
  }

  async ixSettleHedge(args: {
    keeper: PublicKey;
    cover: PublicKey;
    ownerUsdc?: PublicKey;
  }): Promise<TransactionInstruction[]> {
    const c = await this.fetchCover(args.cover);
    if (!c) throw new Error("cover not found");
    const ix = await this.program.methods
      .settleHedge()
      .accountsPartial({
        keeper: args.keeper,
        config: configPda(),
        cover: args.cover,
        collateralMint: this.collateralMint,
        vaultUsdc: ata(this.collateralMint, args.cover),
        ownerUsdc: args.ownerUsdc ?? ata(this.collateralMint, c.owner),
        ...(await this.oldMarketAccounts(args.cover, c)),
        pmAmmProgram: PM_AMM_PROGRAM_ID,
      })
      .instruction();
    return [cu(CU_LIMIT.settle), ix];
  }

  async ixSetPaused(authority: PublicKey, paused: boolean): Promise<TransactionInstruction[]> {
    const ix = await this.program.methods
      .setPaused(paused)
      .accountsPartial({ authority, config: configPda() })
      .instruction();
    return [ix];
  }

  // ---------- admin ----------
  async ixInitConfig(args: {
    admin: PublicKey;
    keeper: PublicKey;
    marketAuthority: PublicKey;
    allowTestPeriods: boolean;
  }): Promise<TransactionInstruction[]> {
    const ix = await this.program.methods
      .initConfig({
        keeper: args.keeper,
        pmAmmProgram: PM_AMM_PROGRAM_ID,
        marketAuthority: args.marketAuthority,
        allowTestPeriods: args.allowTestPeriods,
      })
      .accountsPartial({ admin: args.admin, config: configPda(), collateralMint: this.collateralMint })
      .instruction();
    return [ix];
  }
}
