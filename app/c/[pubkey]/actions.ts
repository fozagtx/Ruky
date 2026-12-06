"use server";
import { PublicKey } from "@solana/web3.js";
import { revalidatePath } from "next/cache";
import { readClient } from "@/lib/server/chain";
import { markClosed } from "@/lib/keeper/covers";
import { logEvent } from "@/lib/keeper/events";

/** Mark a cover closed only once the account is actually gone on-chain. */
export async function markCoverClosed(cover: string, sig: string): Promise<{ ok: boolean }> {
  let pk: PublicKey;
  try {
    pk = new PublicKey(cover);
  } catch {
    return { ok: false };
  }
  const acct = await readClient().connection.getAccountInfo(pk, "confirmed");
  if (acct) return { ok: false };
  await markClosed(cover);
  await logEvent("info", "close", "cover stopped by owner; budget returned", { ref: cover, sig: /^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(sig) ? sig : undefined });
  revalidatePath(`/c/${cover}`);
  return { ok: true };
}
