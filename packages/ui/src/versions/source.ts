/** Where versions come from (#625); `httpVersions` reads the routes of `@basis-app/server`. */
export interface VersionEntry {
  readonly number: number;
  readonly name: string;
  readonly who: string;
  /** Milliseconds since 1970. */
  readonly startedAt: number;
  readonly endedAt: number;
  /** What changed since the version before, in sentences. */
  readonly changes: readonly string[];
  readonly deleted: { readonly at: number; readonly who: string } | null;
  /** The state it has now. */
  readonly current: boolean;
}

export interface VersionsAnswer {
  readonly versions: readonly VersionEntry[];
  readonly state: string | null;
}

export interface VersionsSource {
  list(): Promise<VersionsAnswer>;
  compare(from: number, to: number): Promise<readonly string[]>;
  /** What restoring would change, and what to mind. */
  preview(number: number): Promise<{
    readonly changes: readonly string[];
    readonly warnings: readonly string[];
    readonly state: string | null;
  }>;
  /** The new list, or a question the app asks first; answered with yes, it comes again `confirmed`. */
  restore(
    number: number,
    options: { readonly state: string | null; readonly confirmed: boolean },
  ): Promise<VersionsAnswer | { readonly question: string }>;
}

/**
 * Versions of one item from the routes of `@basis-app/server`. `load` replaces `fetch`, for apps that
 * add something to every request. Create it outside of the component or keep it with `useMemo`.
 */
export function httpVersions(
  kind: string,
  item: string,
  {
    prefix = "/api/versions",
    load = (path, init) => fetch(path, init),
    language,
  }: {
    readonly prefix?: string;
    readonly load?: (path: string, init?: RequestInit) => Promise<Response>;
    /** Language of the sentences; without it the one of the browser. */
    readonly language?: string;
  } = {},
): VersionsSource {
  const base = `${prefix}/${encodeURIComponent(kind)}/${encodeURIComponent(item)}`;
  async function call<T>(path: string, body?: unknown): Promise<T> {
    const headers = {
      ...(language ? { "accept-language": language } : {}),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    };
    const answer = await load(
      base + path,
      body === undefined ? { headers } : { method: "POST", headers, body: JSON.stringify(body) },
    );
    const read = (await answer.json().catch(() => ({}))) as { error?: string; question?: string };
    if (!answer.ok && !read.question)
      throw new Error(read.error ?? `HTTP ${String(answer.status)}`);
    return read as T;
  }
  return {
    list: () => call(""),
    compare: async (from, to) =>
      (await call<{ changes: string[] }>(`/compare?from=${String(from)}&to=${String(to)}`)).changes,
    preview: (number) => call(`/${String(number)}`),
    restore: (number, options) => call(`/${String(number)}/restore`, options),
  };
}
