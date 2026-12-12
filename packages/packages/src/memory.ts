/**
 * In-memory store and a logger that keeps lines: for tests, and for an app that keeps nothing between starts.
 */
import type { Blobs, Logger, LogFields, Store } from "./ports.js";

export function memoryStore(
  initial: Record<string, unknown> = {},
): Store & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>(Object.entries(initial));
  return {
    data,
    async get<T>(key: string) {
      const v = data.get(key);
      return v === undefined ? undefined : (structuredClone(v) as T);
    },
    async set<T>(key: string, value: T) {
      data.set(key, structuredClone(value));
    },
  };
}

export interface LogLine {
  level: "debug" | "info" | "warn" | "error";
  message: string;
  fields: LogFields;
}

export function memoryLogger(): Logger & { lines: LogLine[] } {
  const lines: LogLine[] = [];
  const at =
    (level: LogLine["level"]) =>
    (message: string, fields: LogFields = {}) => {
      lines.push({ level, message, fields });
    };
  return { lines, debug: at("debug"), info: at("info"), warn: at("warn"), error: at("error") };
}

export function memoryBlobs(): Blobs & { data: Map<string, Uint8Array> } {
  const data = new Map<string, Uint8Array>();
  return {
    data,
    async get(key: string) {
      const v = data.get(key);
      return v && new Uint8Array(v);
    },
    async set(key: string, value: Uint8Array) {
      data.set(key, new Uint8Array(value));
    },
    async delete(key: string) {
      data.delete(key);
    },
  };
}
