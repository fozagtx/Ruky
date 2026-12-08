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
