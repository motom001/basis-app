import type { DatabaseSync } from "node:sqlite";
import type { RequestDetails, RequestDetailsRepo } from "../log/requests.js";

/** Details of the request log (#338) in the SQLite file, one row per line of the log. */
export function sqliteRequestDetails(db: DatabaseSync): RequestDetailsRepo {
  return {
    async put(seq, at, details) {
      const body = JSON.stringify(details);
      db.prepare(
        "INSERT OR REPLACE INTO request_details (seq, at, size, body) VALUES (?, ?, ?, ?)",
      ).run(seq, at, Buffer.byteLength(body), body);
    },
    async get(seqs) {
      const found = new Map<number, RequestDetails>();
      // In batches, to stay below the number of parameters SQLite takes.
      for (let i = 0; i < seqs.length; i += 500) {
        const part = seqs.slice(i, i + 500);
        const rows = db
          .prepare(
            `SELECT seq, body FROM request_details WHERE seq IN (${part.map(() => "?").join(",")})`,
          )
          .all(...part) as { seq: number; body: string }[];
        for (const r of rows) found.set(Number(r.seq), JSON.parse(r.body) as RequestDetails);
      }
      return found;
    },
    async trim(before, maxBytes) {
      let removed = Number(
        db.prepare("DELETE FROM request_details WHERE at < ?").run(before).changes,
      );
      const total = Number(
        (
          db.prepare("SELECT COALESCE(SUM(size), 0) AS n FROM request_details").get() as {
            n: number;
          }
        ).n,
      );
      if (total > maxBytes) {
        // Keep the newest that fit; everything up to the first that does not goes.
        let sum = 0;
        let cutAt: number | null = null;
        for (const r of db
          .prepare("SELECT seq, size FROM request_details ORDER BY seq DESC")
          .iterate() as Iterable<{ seq: number; size: number }>) {
          sum += Number(r.size);
          if (sum > maxBytes) {
            cutAt = Number(r.seq);
            break;
          }
        }
        if (cutAt !== null)
          removed += Number(
            db.prepare("DELETE FROM request_details WHERE seq <= ?").run(cutAt).changes,
          );
      }
      return removed;
    },
    async clear() {
      return Number(db.prepare("DELETE FROM request_details").run().changes);
    },
    async rewrite(change) {
      // What a changed row held before is overwritten with zeros, and the write-ahead log is emptied.
      const { secure_delete } = db.prepare("PRAGMA secure_delete").get() as {
        secure_delete: number;
      };
      db.exec("PRAGMA secure_delete = ON");
      let changed = 0;
      try {
        const put = db.prepare("UPDATE request_details SET size = ?, body = ? WHERE seq = ?");
        const seqs = db.prepare("SELECT seq FROM request_details").all() as { seq: number }[];
        const one = db.prepare("SELECT body FROM request_details WHERE seq = ?");
        for (const [i, { seq }] of seqs.entries()) {
          // Many details take a while; other calls get their turn in between.
          if (i % 50 === 49) await new Promise((resolve) => setImmediate(resolve));
          const row = one.get(seq) as { body: string } | undefined;
          if (!row) continue;
          const body = JSON.stringify(change(JSON.parse(row.body) as RequestDetails));
          if (body === row.body) continue;
          put.run(Buffer.byteLength(body), body, seq);
          changed++;
        }
        if (changed) db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
      } finally {
        db.exec(`PRAGMA secure_delete = ${Number(secure_delete)}`);
      }
      return changed;
    },
    async usage() {
      const r = db
        .prepare("SELECT COUNT(*) AS count, COALESCE(SUM(size), 0) AS bytes FROM request_details")
        .get() as { count: number; bytes: number };
      return { count: Number(r.count), bytes: Number(r.bytes) };
    },
  };
}
