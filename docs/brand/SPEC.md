# Ruky: brand, UI spec and copy

Source: https://ruky-brand-ui-spec-and-copy-k7gp.pages.grok.bot/ (captured 2026-12-06).
Screenshots in this folder: open-cover-1440/1280/1920.png, adjust-drawer-1440.png, open-cover-390-mobile.png (top half only).
All numbers are EXAMPLE values.

## Direction
Light, warm-greige brand in the Rysk taste: one sentence, one input, one outcome box, one button.
Everything else sits behind an Adjust link. **Light only, no dark mode** (owner's choice; overrides BUILD.md "dark").

## Positioning
Ruky is sign-once cover for your Solana perp: fund a budget, and an on-chain vault buys a hedge every
period, pays you when it wins, and rolls the next one until you stop it.

## Headline formula
`Get paid if <ASSET> <drops to | rises past> [$K]`
- Long: Get paid if SOL drops to [$55.80]
- Short: Get paid if SOL rises past [$K]
- `[$K]` renders as an ink block (cream text on ink, rounded).

## Screen rule
One sentence, one input, one outcome box, one button. Defaults shown as one summary line plus Adjust.

## Wordmark
`Ruky`, capitalized (owner changed this from lowercase on 2026-12-06), Instrument Sans 600, beside a strike glyph (ink rounded square, 4 cream dots + a violet dot) and a DEVNET badge.

## Metaphor
Cover slips: cards with an ink header showing their route, e.g. `ruky/cover/new` (blinking block cursor),
right side of the header shows meta (`quote · 12s ago`, `next 14:00`).

## Palette
| Token | Hex |
|---|---|
| Page greige | #E2DACA (with a faint light grid) |
| Card cream | #F2ECE0 |
| Ink | #15130F |
| Live violet | #5B47E0 (the one sparing accent; means "now") |
| Payout green | #17794A (only for mUSDC paid to you) |
| Error | #B8301F |

## Type
| Role | Font | Use |
|---|---|---|
| Meaning | Instrument Sans | Headline 400, clamp(46px, 4.9vw, 84px); body 16px+ |
| Data | JetBrains Mono | Labels 12px+ (uppercase, tracked), numbers, buttons, conditions; input value up to 40px |
| Badges | Silkscreen | DEVNET, SIMULATED, PAUSED only |

## Open-cover screen (1440)
- Top bar (cream, ink bottom border): logo + DEVNET badge; nav `Protect · My covers · Live · Markets · Traction` (mono, active underlined); right: wallet pill `7f3a…c21 · 1,000.00 mUSDC`.
- Left column: eyebrow `PROTECT YOUR PERP`; headline; sub; live line `● SOL now $56.04 · Pyth, 13:42:00` (violet dot).
- Below left: outcome slip `ruky/at-each-period-end` / `next 14:00`.
- Right column: slip `ruky/cover/new▌` / `quote · 12s ago`: `POSITION SIZE` input (white, large mono `1,000`, `USD` suffix), chips `+100 +1K +10K`, dotted rule, summary `SOL long · entry $56.00` / `every 1h × 24 · 75% cover` + `Adjust` link.
- CTA: full-width ink button `Open cover · sign once` (mono, cream text).
- Note under CTA (mono, small, muted).
- 1920: wider margins, type scales with clamp(). 390: one column: headline, input, outcome, button.

## The outcome box
```
ruky/at-each-period-end                               next 14:00
Ruky pays you ~9.00 mUSDC                                 [→ wallet]
IF SOL AT OR BELOW
· · · · · · · · · · · · · · · · · · · · · · · · · · · ·  [$55.80]
IF SOL ABOVE
Hedge expires · ~3.01 mUSDC spent                         [↻]
THEN RUKY BUYS THE NEXT HEDGE · 23 OF 24 LEFT
```

## Adjust sheet (right drawer, header `ruky/cover/adjust` + Close)
SIDE (Long | Short segmented) · ENTRY PRICE (input + `use live $56.04`) · HEDGE EVERY (1h | 4h | 24h) ·
FOR (`24 periods` + `covers ~24h`) · COVER (25% 50% 75% 100%; selected = soft amber) with hint
"How much of the loss at the reference stop the hedge pays back." · VENUE (OPTIONAL) select (Drift…) with
"For the receipt only." · footer: `Reset to defaults` link + ink `Done` button. Page behind is blurred/dimmed.

## Pages
| Route | Contents | One CTA |
|---|---|---|
| / | Headline, size input, outcome, Adjust sheet | Open cover · sign once |
| /c/[pubkey] | Budget left, current hedge, payouts, proofs | Stop cover |
| /me | Your covers and payouts | Protect a perp (empty state) |
| /live | SIMULATED paper perps with real hedges, delta gauge, log | None |
| /markets | Ruky-made markets and their status | None |
| /traction | Covered wallets, hedges, volume, fees, resolved | None |
| /how | Steps, hedge math, payoff with and without cover, guards, why pm-AMM | Protect your perp |

## Key copy
| Where | Copy |
|---|---|
| Eyebrow | Protect your perp |
| Headline | Get paid if SOL drops to [$55.80] |
| Sub | Sign once. Ruky buys a hedge every hour for 24 hours, pays you when one wins, and rolls the next. |
| Summary | SOL long · entry $56.00 / every 1h × 24 · 75% cover — Adjust |
| CTA | Open cover · sign once |
| Note | One signature moves ~72.24 mUSDC into your vault. Only you can withdraw. Ruky doesn't touch your perp. |
| Price cap error | HEDGE PRICE ABOVE 0.80. TRY A LONGER PERIOD OR LESS COVER |
| Payout toast | Paid you 9.00 mUSDC · tx ↗ |

Launch post (draft only, nothing posted):
> Ruky: sign once, your SOL perp stays covered.
> Fund a budget. Each period a vault buys a hedge on pm-AMM, settles it from Pyth, pays you if it wins, and rolls.
> Example: $1,000 SOL long, 1h. Worst loss $12.00 → ~$6.58 for ~$3.01.
> Devnet: {url}

## Decisions noted where BUILD.md was unclear
- Cover % (25–100%) defaults to 75% behind Adjust.
- $12.00 → $6.58 is measured at a reference stop; Ruky never stops the user's perp.
- The burner wallet is created on the Open cover button, not on page load.
- No minimum size or per-period cap value given.
- Light only.

## Files referenced by the spec (not published on the page)
design/BRAND.md, UI-SPEC.md, COPY.md, tokens.json, tokens.css, tailwind.theme.ts, mockup.html.
