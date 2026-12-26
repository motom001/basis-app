import type postgres from "postgres";

/** From Ablago (motom001/dms), path server/src/datenbank/pg-version.ts: which PostgreSQL an app runs on. */

/** `server_version_num` (180001, 170012, 90624) to the major version (18, 17, 9); 0 when it is no number. */
export function majorVersion(num: string | number): number {
  const value = Number(num);
  return Number.isFinite(value) && value > 0 ? Math.floor(value / 10_000) : 0;
}

/** What an app supports: older than `min` it refuses, from `tested` to `testedUpTo` its tests run. */
export interface SupportedVersions {
  min: number;
  tested: number;
  testedUpTo: number;
}

export type VersionVerdict = "ok" | "too-old" | "older" | "newer";

export function judgeVersion(major: number, supported: SupportedVersions): VersionVerdict {
  if (major < supported.min) return "too-old";
  if (major < supported.tested) return "older";
  return major > supported.testedUpTo ? "newer" : "ok";
}

export async function serverMajorVersion(sql: postgres.Sql): Promise<number> {
  const [row] = await sql`SELECT current_setting('server_version_num') AS num`;
  return majorVersion(String(row?.num));
}
