import type { Metadata } from "next";
import Link from "next/link";
import { AskBox } from "@/components/ask-box";
import { RightNow } from "@/components/right-now";
import { PageHead } from "@/components/ui";

export const metadata: Metadata = { title: "Start · Ruky" };

export default function Start() {
  return (
    <div className="space-y-10">
      <PageHead
        eyebrow="START"
        title="What do you want to do?"
        sub="Say it in a sentence. Ruky reads the amount and the time, then opens the ticket with them. Nothing is signed until you press the button on the ticket."
      >
        <AskBox />
        <p className="mt-10 font-mono text-[12px] text-white">
          New here? <Link href="/try" className="underline underline-offset-4">Try it in 3 steps with test money</Link>. Devnet only.
        </p>
      </PageHead>
      <RightNow />
    </div>
  );
}
