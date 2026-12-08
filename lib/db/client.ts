import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

// One pool per server process; reused across hot reloads in dev.
const g = globalThis as unknown as { __rukySql?: postgres.Sql };
export const sql = g.__rukySql ?? postgres(url, { max: 10, prepare: false, onnotice: (n) => {
  // The startup migration's "already exists, skipping" notices are expected; keep the rest.
  if (!/already exists|skipping/i.test(String(n.message))) console.warn("[db notice]", n.message);
} });
if (process.env.NODE_ENV !== "production") g.__rukySql = sql;

export const db = drizzle(sql, { schema });
export { schema };
