"use client";
/**
 * Connect Phantom or Solflare from a plain mobile browser (iPhone Safari, Android
 * Chrome) with their deeplink protocol: Ruky opens the wallet app, the visitor
 * approves, and the wallet sends them back to Ruky with an encrypted answer.
 * https://docs.phantom.com/phantom-deeplinks (Solflare implements the same API).
 *
 * Every hop is a full page load, so state lives in localStorage:
 *   - the dapp's x25519 keypair, made when connecting,
 *   - the session (wallet public key, session token, wallet's encryption key),
 *   - the transaction waiting for a signature and what to do once it is signed.
 */
import nacl from "tweetnacl";
import bs58 from "bs58";
import { Transaction, type PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { config } from "@/lib/config";

export type DeeplinkWallet = "phantom" | "solflare";

export const DEEPLINK_WALLETS: Record<DeeplinkWallet, { name: string; base: string; keyParam: string }> = {
  phantom: { name: "Phantom", base: "https://phantom.app/ul/v1/", keyParam: "phantom_encryption_public_key" },
  solflare: { name: "Solflare", base: "https://solflare.com/ul/v1/", keyParam: "solflare_encryption_public_key" },
};

export interface DeeplinkSession {
  wallet: DeeplinkWallet;
  publicKey: string;
  session: string;
  /** The wallet's x25519 key, base58. */
  walletKey: string;
}

/** What to do after the wallet returns a signed transaction. */
export type Resume = { kind: "open"; venue?: string } | { kind: "close"; cover: string };

export interface Pending {
  resume: Resume;
  blockhash: string;
  lastValidBlockHeight: number;
}

const K = { dapp: "ruky-dl-dapp", wallet: "ruky-dl-connecting", session: "ruky-dl-session", pending: "ruky-dl-pending" };
/** Query flag on our own redirect links, so a return trip is recognized. */
export const RETURN_PARAM = "rw";

const cluster = config.cluster === "mainnet-beta" ? "mainnet-beta" : "devnet";

function dappKeys(): nacl.BoxKeyPair {
  const saved = localStorage.getItem(K.dapp);
  if (saved) {
    const kp = nacl.box.keyPair.fromSecretKey(bs58.decode(saved));
    return kp;
  }
  const kp = nacl.box.keyPair();
  localStorage.setItem(K.dapp, bs58.encode(kp.secretKey));
  return kp;
}

function returnLink(step: "connect" | "sign"): string {
  const u = new URL(window.location.href);
  u.search = "";
  u.hash = "";
  u.searchParams.set(RETURN_PARAM, step);
  return u.toString();
}

const shared = (walletKey: string) => nacl.box.before(bs58.decode(walletKey), dappKeys().secretKey);

function encrypt(payload: unknown, walletKey: string) {
  const nonce = nacl.randomBytes(24);
  const box = nacl.box.after(new TextEncoder().encode(JSON.stringify(payload)), nonce, shared(walletKey));
  return { nonce: bs58.encode(nonce), payload: bs58.encode(box) };
}

function decrypt<T>(data: string, nonce: string, walletKey: string): T {
  const open = nacl.box.open.after(bs58.decode(data), bs58.decode(nonce), shared(walletKey));
  if (!open) throw new Error("Couldn't read the wallet's answer.");
  return JSON.parse(new TextDecoder().decode(open)) as T;
}

export function loadSession(): DeeplinkSession | null {
  try {
    const s = localStorage.getItem(K.session);
    return s ? (JSON.parse(s) as DeeplinkSession) : null;
  } catch {
    return null;
  }
}

export function forgetSession() {
  localStorage.removeItem(K.session);
  localStorage.removeItem(K.pending);
}

/** Leave for the wallet app to connect. */
export function startConnect(wallet: DeeplinkWallet) {
  localStorage.setItem(K.wallet, wallet);
  const q = new URLSearchParams({
    app_url: window.location.origin,
    dapp_encryption_public_key: bs58.encode(dappKeys().publicKey),
    redirect_link: returnLink("connect"),
    cluster,
  });
  window.location.href = `${DEEPLINK_WALLETS[wallet].base}connect?${q}`;
}

/** Back from the wallet's connect screen. */
export function finishConnect(params: URLSearchParams): DeeplinkSession {
  if (params.get("errorCode")) throw new Error(params.get("errorMessage") || "The wallet didn't connect.");
  const wallet = (localStorage.getItem(K.wallet) as DeeplinkWallet | null) ?? "phantom";
  const walletKey = params.get(DEEPLINK_WALLETS[wallet].keyParam) ?? params.get("phantom_encryption_public_key") ?? params.get("solflare_encryption_public_key");
  const nonce = params.get("nonce");
  const data = params.get("data");
  if (!walletKey || !nonce || !data) throw new Error("The wallet's answer was incomplete.");
  const { public_key, session } = decrypt<{ public_key: string; session: string }>(data, nonce, walletKey);
  const s: DeeplinkSession = { wallet, publicKey: public_key, session, walletKey };
  localStorage.setItem(K.session, JSON.stringify(s));
  localStorage.removeItem(K.wallet);
  return s;
}

/** Leave for the wallet app to sign `ixs`; `resume` runs when it sends the visitor back. */
export function startSign(
  s: DeeplinkSession,
  owner: PublicKey,
  ixs: TransactionInstruction[],
  latest: { blockhash: string; lastValidBlockHeight: number },
  resume: Resume,
) {
  // Legacy format: every wallet's deeplink signTransaction accepts it.
  const tx = new Transaction({ feePayer: owner, ...latest }).add(...ixs);
  const transaction = bs58.encode(tx.serialize({ requireAllSignatures: false, verifySignatures: false }));
  const pending: Pending = { resume, ...latest };
  localStorage.setItem(K.pending, JSON.stringify(pending));
  const { nonce, payload } = encrypt({ transaction, session: s.session }, s.walletKey);
  const q = new URLSearchParams({
    dapp_encryption_public_key: bs58.encode(dappKeys().publicKey),
    nonce,
    redirect_link: returnLink("sign"),
    payload,
  });
  window.location.href = `${DEEPLINK_WALLETS[s.wallet].base}signTransaction?${q}`;
}

/** Back from the wallet's sign screen: the signed transaction bytes and what to do next. */
export function finishSign(params: URLSearchParams): { signed: Uint8Array; pending: Pending } {
  const raw = localStorage.getItem(K.pending);
  localStorage.removeItem(K.pending);
  if (params.get("errorCode")) throw new Error(params.get("errorMessage") || "The wallet didn't sign.");
  const s = loadSession();
  if (!s || !raw) throw new Error("This signature has nothing waiting for it. Try again.");
  const nonce = params.get("nonce");
  const data = params.get("data");
  if (!nonce || !data) throw new Error("The wallet's answer was incomplete.");
  const { transaction } = decrypt<{ transaction: string }>(data, nonce, s.walletKey);
  return { signed: bs58.decode(transaction), pending: JSON.parse(raw) as Pending };
}
