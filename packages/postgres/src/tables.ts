import type postgres from "postgres";

/** From Ablago (motom001/dms), path server/src/sicherung/datenbankabzug.ts: the tables of a schema, parents first. */

export interface Table {
  name: string;
  /** Without generated columns: PostgreSQL fills those itself. */
  columns: string[];
  /** Divided into partitions; its rows are read and written through the table itself. */
  partitioned: boolean;
}

/**
 * The tables of a schema in the order in which they can be filled: a table comes after those it refers to. When
 * tables refer to each other in a circle, the first by name comes first.
 */
export async function tablesIn(
  sql: postgres.Sql | postgres.TransactionSql,
  schema: string,
): Promise<Table[]> {
  const rows = await sql`
    SELECT c.relname AS name, c.relkind = 'p' AS partitioned,
      coalesce(array_agg(a.attname::text ORDER BY a.attnum) FILTER (WHERE a.attname IS NOT NULL), '{}') AS columns
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    LEFT JOIN pg_attribute a
      ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = ''
    WHERE n.nspname = ${schema} AND c.relkind IN ('r', 'p') AND NOT c.relispartition
    GROUP BY c.oid, c.relname, c.relkind`;
  const references = await sql`
    SELECT child.relname AS child, parent.relname AS parent
    FROM pg_constraint f
    JOIN pg_class child ON child.oid = f.conrelid
    JOIN pg_class parent ON parent.oid = f.confrelid
    JOIN pg_namespace n ON n.oid = f.connamespace
    WHERE f.contype = 'f' AND n.nspname = ${schema} AND f.conrelid <> f.confrelid`;
  const open = new Map(
    rows
      .map((row) => ({
        name: String(row.name),
        columns: row.columns as string[],
        partitioned: Boolean(row.partitioned),
      }))
      .sort((a, b) => (a.name < b.name ? -1 : 1))
      .map((table) => [table.name, table]),
  );
  const sorted: Table[] = [];
  while (open.size > 0) {
    const waiting = new Set(
      references.filter((r) => open.has(String(r.parent))).map((r) => String(r.child)),
    );
    const ready = [...open.values()].filter((table) => !waiting.has(table.name));
    for (const table of ready.length > 0 ? ready : [...open.values()].slice(0, 1)) {
      sorted.push(table);
      open.delete(table.name);
    }
  }
  return sorted;
}
