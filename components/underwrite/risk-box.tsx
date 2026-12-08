/** What a backer signs up for. Copy is fixed; keep it plain. */
export function RiskBox() {
  return (
    <section className="rounded-[10px] border border-ink-line bg-cream px-5 py-5 sm:px-6">
      <p className="label">What you are signing up for</p>
      <ul className="mt-4 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-ink-soft">
        <li>If SOL falls below a strike, covers get paid and that money comes from the side you took.</li>
        <li>Selling protection: the most you can lose is what you paid.</li>
        <li>
          Backing a batch: you can lose part of what you put in. You can withdraw until the batch closes; after that your money stays in until it
          settles.
        </li>
        <li>
          Settlement uses the Pyth SOL price at the end time. If no Pyth sample exists in the last minute before it, Ruky uses Coinbase and says so
          on the market.
        </li>
        <li>The creator-fee payout is sent by Ruky after settlement. It is not enforced by a program.</li>
        <li>Devnet only. mUSDC has no value.</li>
      </ul>
    </section>
  );
}
