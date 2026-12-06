export async function register() {
  // The keeper runs inside the long-lived Node server (Railway `next start`), never on the edge.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startKeeper } = await import("./lib/keeper");
    startKeeper();
  }
}
