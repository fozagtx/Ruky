"use client";
import { createContext, useContext } from "react";
import type { DeeplinkSession, DeeplinkWallet } from "./deeplink";

/** The connect/account sheet, shared by the navbar, Protect, /me and Stop cover. */
export interface WalletUi {
  open: boolean;
  /** Open the sheet: the connect view when no wallet is in use, else the account view. */
  show: () => void;
  hide: () => void;
  /** The visitor chose the in-browser test wallet (it is created on their first cover). */
  testChosen: boolean;
  chooseTest: () => void;
  /** Stop using the test wallet. Its key stays in this browser, so choosing it again brings it back. */
  leaveTest: () => void;
  /** Phantom / Solflare connected from a plain mobile browser (deeplinks). */
  deeplink: DeeplinkSession | null;
  connectDeeplink: (wallet: DeeplinkWallet) => void;
  forgetDeeplink: () => void;
}

export const WalletUiContext = createContext<WalletUi>({
  open: false,
  show: () => {},
  hide: () => {},
  testChosen: false,
  chooseTest: () => {},
  leaveTest: () => {},
  deeplink: null,
  connectDeeplink: () => {},
  forgetDeeplink: () => {},
});

export const useWalletUi = () => useContext(WalletUiContext);

/** Fired once when a visitor has just finished signing in (Privy, test wallet, or a wallet app). */
export const SIGNED_IN_EVENT = "ruky:signed-in";

/**
 * Where to leave someone after they sign in. Signing in from the landing page sends them to the Start
 * page. A sign-in that is part of opening a cover keeps them where they are, so the cover can open.
 */
export const signInIntent = { stay: false };
