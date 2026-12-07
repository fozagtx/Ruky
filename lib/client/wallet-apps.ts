/**
 * Links that open a page inside a wallet app's built-in browser. There the wallet
 * injects itself and connects like a desktop extension, so any Solana wallet with a
 * browser works, even from a phone browser that has no wallet. Ruky only asks the
 * wallet to sign; Ruky sends to devnet itself, so the wallet's network setting doesn't matter.
 *
 * Formats from each wallet's docs: Backpack / Phantom / Solflare "browse" deeplinks,
 * Trust "open_url" (coin 501 = Solana), Coinbase "dapp?cb_url", OKX "wallet/dapp/url"
 * behind its download universal link, Bitget BKConnect "action=dapp".
 */
const enc = encodeURIComponent;

export type WalletApp = { name: string; href: (url: string) => string };

const ref = (url: string) => enc(new URL(url).origin);

export const WALLET_APPS: WalletApp[] = [
  { name: "Backpack", href: (u) => `https://backpack.app/ul/v1/browse/${enc(u)}?ref=${ref(u)}` },
  { name: "Trust Wallet", href: (u) => `https://link.trustwallet.com/open_url?coin_id=501&url=${enc(u)}` },
  { name: "Coinbase Wallet", href: (u) => `https://go.cb-w.com/dapp?cb_url=${enc(u)}` },
  { name: "OKX Wallet", href: (u) => `https://web3.okx.com/download?deeplink=${enc(`okx://wallet/dapp/url?dappUrl=${enc(u)}`)}` },
  { name: "Bitget Wallet", href: (u) => `https://bkcode.vip?action=dapp&url=${enc(u)}` },
  { name: "Phantom", href: (u) => `https://phantom.app/ul/browse/${enc(u)}?ref=${ref(u)}` },
  { name: "Solflare", href: (u) => `https://solflare.com/ul/v1/browse/${enc(u)}?ref=${ref(u)}` },
];
