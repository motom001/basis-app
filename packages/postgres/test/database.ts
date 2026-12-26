import type postgres from "postgres";
import { inject } from "vitest";
import { connect } from "../src/client.js";
import { settingsFromUrl, urlFromSettings } from "../src/settings.js";

export const server = inject("postgres");

let count = 0;

export interface OwnDatabase {
  name: string;
  url: string;
  sql: postgres.Sql;
  end(): Promise<void>;
}

async function asAdmin(command: string): Promise<void> {
  const sql = connect(server, { max: 1 });
  try {
    await sql.unsafe(command);
  } finally {
    await sql.end();
  }
}

export const dropDatabase = (name: string): Promise<void> =>
  asAdmin(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);

/** An empty database for one test; `end()` drops it. */
export async function ownDatabase(max = 4): Promise<OwnDatabase> {
  const name = `basis_test_${process.pid}_${Date.now().toString(36)}_${++count}`;
  await asAdmin(`CREATE DATABASE "${name}"`);
  const settings = settingsFromUrl(server);
  if (!settings) throw new Error("TEST_DATABASE_URL is no address of a PostgreSQL.");
  const url = urlFromSettings(settings, name);
  const sql = connect(url, { max });
  return {
    name,
    url,
    sql,
    end: async () => {
      await sql.end({ timeout: 1 });
      await dropDatabase(name);
    },
  };
}

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** Waits until `ready`, at most two seconds. */
export async function until(ready: () => boolean | Promise<boolean>): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (await ready()) return;
    await sleep(20);
  }
  throw new Error("Waited two seconds in vain.");
}
