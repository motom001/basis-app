// From Ablago (motom001/dms), the backup commands of `dms` (list, start, check) in docs/handbuch/admin/docs/konsole.md.
/**
 * Functions a command line can call (`… backup list|now|check <name>`); the package has no bin entry yet. They
 * return plain data and never print.
 */
import type { Backups } from "./backups.js";
import type { CheckResult, Metadata } from "./plan.js";
import type { Actor, Message } from "./ports.js";

/** The backups in the folder, newest first, in short form. */
export async function listBackups(backups: Backups) {
  return (await backups.list()).map((e) => ({
    name: e.name,
    bytes: e.bytes,
    kind: e.metadata?.kind ?? null,
    start: e.metadata?.start ?? null,
    reason: e.metadata?.reason ?? null,
    fingerprint: e.fingerprint,
    check: e.check ?? null,
    test: e.test ?? null,
  }));
}

/** Make a backup by hand; with `wait` (default) resolve at its end. */
export async function startBackup(
  backups: Backups,
  options: { reason?: string; actor?: Actor | null; wait?: boolean } = {},
): Promise<{ ok: boolean; metadata: Metadata | null; error: Message | null }> {
  const { finished } = await backups.create(
    "manual",
    options.actor ?? null,
    options.reason ? { reason: options.reason } : {},
  );
  if (options.wait === false) return { ok: true, metadata: null, error: null };
  const metadata = await finished;
  return {
    ok: !!metadata,
    metadata,
    error: metadata ? null : (backups.currentRun()?.error ?? null),
  };
}

/** Check one backup (checksum and decrypt test) and wait for the result. */
export async function checkBackup(
  backups: Backups,
  name: string,
  actor: Actor | null = null,
): Promise<{ ok: boolean; result: CheckResult | null; error: Message | null }> {
  const { finished } = backups.check(name, actor);
  const result = await finished;
  return { ok: !!result?.ok, result, error: result ? null : (backups.currentRun()?.error ?? null) };
}
