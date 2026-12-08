export async function register() {
  // The keeper runs inside the long-lived Node server (Railway `next start`), never on the edge.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Schema first: the keeper and the pages read the new columns.
    // A keeper on the old schema would send transactions it then can't record, so
    // it only starts once the migration has run. The site serves either way.
    const { migrate } = await import("./lib/db/migrate");
    for (let attempt = 1; ; attempt++) {
      try {
        await migrate();
        break;
      } catch (e) {
        console.error(`[migrate] attempt ${attempt} failed`, e);
        if (attempt >= 5) {
          console.error("[migrate] giving up; keeper not started");
          return;
        }
        await new Promise((r) => setTimeout(r, attempt * 5_000));
      }
    }
    const { startKeeper } = await import("./lib/keeper");
    startKeeper();
  }
}
