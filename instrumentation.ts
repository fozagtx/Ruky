export async function register() {
  // The keeper runs inside the long-lived Node server (Railway `next start`), never on the edge.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Schema first: the keeper and the pages read the new columns.
    const { migrate } = await import("./lib/db/migrate");
    await migrate().catch((e) => console.error("[migrate] failed", e));
    const { startKeeper } = await import("./lib/keeper");
    startKeeper();
  }
}
