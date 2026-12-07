"use client";
import { createContext, useContext } from "react";

/** The connect/account sheet, shared by the navbar, Protect, /me and Stop cover. */
export interface WalletUi {
  open: boolean;
  /** Open the sheet: the connect view when no wallet is in use, else the account view. */
  show: () => void;
  hide: () => void;
  /** The visitor chose the in-browser test wallet (it is created on their first cover). */
  testChosen: boolean;
  chooseTest: () => void;
}

export const WalletUiContext = createContext<WalletUi>({
  open: false,
  show: () => {},
  hide: () => {},
  testChosen: false,
  chooseTest: () => {},
});

export const useWalletUi = () => useContext(WalletUiContext);
