"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { solscanTx } from "./ui";

interface StreamEvent {
  type: string;
  message: string;
  ref?: string | null;
  sig?: string | null;
}

/**
 * Subscribes to /api/stream (SSE) and refreshes server data when an event concerns
 * this page. With `ref_`, only events for that account; otherwise all.
 * Payout events show the brand toast: "Paid you 9.00 mUSDC · tx ↗".
 */
export function LiveRefresh({ ref_ }: { ref_?: string }) {
  const router = useRouter();
  const [toast, setToast] = useState<StreamEvent | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    const es = new EventSource("/api/stream");
    es.onmessage = (m) => {
      let e: StreamEvent;
      try {
        e = JSON.parse(m.data) as StreamEvent;
      } catch {
        return;
      }
      if (ref_ && e.ref !== ref_) return;
      if (e.type === "payout") {
        setToast(e);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setToast(null), 8_000);
        window.dispatchEvent(new Event("ruky:balances"));
      }
      router.refresh();
    };
    return () => {
      es.close();
      clearTimeout(timer.current);
    };
  }, [ref_, router]);

  if (!toast) return null;
  return (
    <div role="status" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-[8px] border border-payout bg-cream px-5 py-3 font-mono text-[14px] shadow-[0_8px_30px_rgba(21,19,15,0.15)]">
      <span className="text-payout">{toast.message}</span>
      {toast.sig ? (
        <>
          {" · "}
          <a className="tx" href={solscanTx(toast.sig)} target="_blank" rel="noreferrer">
            tx ↗
          </a>
        </>
      ) : null}
    </div>
  );
}
