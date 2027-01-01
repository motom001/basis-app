/**
 * The overview on the server: cards and notices of every area the person may manage, and the
 * acceptances ("known, leave it") per installation with who and when. From Ablago (motom001/dms),
 * paths server/src/werkbank/meldungen.ts and the overview route of server/src/werkbank/.
 */
import { OVERVIEW, type AreaList } from "../areas.js";
import { compareVersions, shortVersion } from "../versions/versions.js";
import {
  checkAcceptance,
  NOTICE_KEY,
  type Accepted,
  type Acceptance,
  type Level,
  type LiftCause,
  type OverviewCard,
  type OverviewNotice,
  type ShownSuggestion,
} from "../overview.js";
import type { AppInfo, Logger, OverviewSource, Store } from "../ports.js";

const ACCEPTED = "workbench.overview.accepted";
const DONE = "workbench.overview.done";

/** What `GET <api>/overview` answers. */
export interface OverviewAnswer {
  /** When the server looked (ISO 8601). */
  readonly checkedAt: string;
  readonly cards: readonly OverviewCard[];
  readonly notices: readonly OverviewNotice[];
  readonly accepted: Accepted;
  /** Things that may fit (#311), at most `SUGGESTIONS_SHOWN`; missing from servers before it. */
  readonly suggestions?: readonly ShownSuggestion[];
}

/** At most this many suggestions stand on the overview, so that it stays calm. */
export const SUGGESTIONS_SHOWN = 3;

export class OverviewError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export interface OverviewOptions {
  readonly areas: AreaList;
  readonly sources: readonly OverviewSource[];
  readonly store: Store;
  readonly app?: AppInfo;
  readonly logger: Logger;
  readonly now?: () => Date;
}

/** The area the version card leads to (#576), when the app has it and the person may open it. */
const VERSIONS = "versions";

export function createOverview(options: OverviewOptions) {
  const { areas, sources, store, logger } = options;
  const now = options.now ?? (() => new Date());

  async function accepted(): Promise<Record<string, Acceptance>> {
    const value = await store.get<Record<string, Acceptance>>(ACCEPTED);
    return value && typeof value === "object" && !Array.isArray(value) ? { ...value } : {};
  }
  async function done(): Promise<string[]> {
    const value = await store.get<string[]>(DONE);
    return Array.isArray(value) ? value : [];
  }

  /** The version card: everyone sees it; it leads to the versions for those who may open them. */
  async function versionCard(managed: readonly string[] | null): Promise<OverviewCard[]> {
    const app = options.app;
    if (!app) return [];
    let latest: string | null = null;
    // Say why the update state is unknown (#153): not checked at all, or the check failed.
    let why: "no-check" | "check-failed" | "unknown" = app.latestVersion ? "unknown" : "no-check";
    try {
      latest = (await app.latestVersion?.()) ?? null;
    } catch (error) {
      why = "check-failed";
      logger.warn(
        "Workbench overview: update check failed",
        { error: String(error) },
        "workbench.log.line.overview-updates-failed",
      );
    }
    const newer = latest !== null && compareVersions(latest, app.version) > 0;
    return [
      {
        id: "version",
        area: OVERVIEW,
        title: { key: "workbench.overview.card.version" },
        value: shortVersion(app.version),
        ...(areas.get(VERSIONS) && areas.mayOpen(managed, VERSIONS)
          ? { href: areas.href(VERSIONS) }
          : {}),
        sub:
          latest === null
            ? { key: `workbench.overview.card.version.${why}` }
            : newer
              ? { key: "workbench.overview.card.version.newer", values: { version: latest } }
              : { key: "workbench.overview.card.version.current" },
      },
    ];
  }

  async function collect(request: Request, managed: readonly string[] | null) {
    const mine = sources.filter((s) => areas.mayOpen(managed, s.area));
    const failed: OverviewNotice[] = [];
    const ask = async <T extends { area: string }>(
      source: OverviewSource,
      get: ((request: Request) => Promise<readonly T[]>) | undefined,
    ): Promise<readonly T[]> => {
      if (!get) return [];
      try {
        // A source speaks only for its own area.
        return (await get.call(source, request)).filter((x) => x.area === source.area);
      } catch (error) {
        logger.warn(
          "Workbench overview: a source failed",
          {
            area: source.area,
            error: String(error),
          },
          "workbench.log.line.overview-source-failed",
        );
        failed.push({
          key: `overview.source-failed:${source.area}`,
          level: "warn",
          area: source.area,
          text: { key: "workbench.overview.source-failed", values: { area: source.area } },
          action: { label: { key: "workbench.overview.open-area" }, href: areas.href(source.area) },
        });
        return [];
      }
    };
    const [notices, cards, suggested] = await Promise.all([
      Promise.all(mine.map((s) => ask(s, s.notices))),
      Promise.all(mine.map((s) => ask(s, s.cards))),
      Promise.all(mine.map((s) => ask(s, s.suggestions))),
    ]);
    const gone = new Set(await done());
    const fresh = (key: string) => NOTICE_KEY.test(key) && !gone.has(key);
    const seen = new Set<string>();
    const suggestions: ShownSuggestion[] = [];
    for (const x of suggested.flat()) {
      if (!fresh(x.key) || seen.has(x.key) || suggestions.length >= SUGGESTIONS_SHOWN) continue;
      seen.add(x.key);
      suggestions.push({ ...x, href: areas.href(x.area, x.entry) });
    }
    return {
      notices: [...notices.flat(), ...failed].filter((n) => fresh(n.key)),
      cards: [...(await versionCard(managed)), ...cards.flat()],
      suggestions,
    };
  }

  return {
    async load(request: Request, managed: readonly string[] | null): Promise<OverviewAnswer> {
      const { notices, cards, suggestions } = await collect(request, managed);
      const all = await accepted();
      const keys = new Set(notices.map((n) => n.key));
      // Only acceptances of notices the person may see; the rest stays stored.
      const visible = Object.fromEntries(Object.entries(all).filter(([k]) => keys.has(k)));
      return { checkedAt: now().toISOString(), cards, notices, accepted: visible, suggestions };
    },

    /** The small button of a card: its source fetches again, then the whole overview as it is now. */
    async reload(
      request: Request,
      managed: readonly string[] | null,
      by: string,
      input: { readonly area?: unknown; readonly id?: unknown },
    ): Promise<OverviewAnswer> {
      const { area, id } = input;
      if (typeof area !== "string" || typeof id !== "string")
        throw new OverviewError(400, "invalid");
      const { cards } = await collect(request, managed);
      if (!cards.some((card) => card.area === area && card.id === id && card.reload))
        throw new OverviewError(404, "unknown-card");
      const able = sources.filter((source) => source.area === area && source.reload);
      try {
        for (const source of able)
          if ((await source.cards?.(request))?.some((card) => card.id === id && card.reload))
            await source.reload?.(request, id);
      } catch (error) {
        logger.warn(
          "Workbench overview: a card could not be reloaded",
          { area, card: id, by, error: String(error) },
          "workbench.log.line.overview-card-failed",
        );
        throw new OverviewError(502, "reload-failed");
      }
      logger.info(
        "Overview card reloaded",
        { area, card: id, by },
        "workbench.log.line.overview-card-reloaded",
      );
      return this.load(request, managed);
    },

    /** "Acknowledge": only a notice the person sees now, never a red one. */
    async accept(
      request: Request,
      managed: readonly string[] | null,
      by: string,
      input: { readonly key?: unknown; readonly level?: unknown; readonly reason?: unknown },
    ): Promise<Accepted> {
      const refused = checkAcceptance(input);
      if (refused) throw new OverviewError(400, refused);
      const { notices } = await collect(request, managed);
      const notice = notices.find((n) => n.key === input.key);
      if (!notice) throw new OverviewError(404, "unknown-notice");
      const reason =
        typeof input.reason === "string" && input.reason.trim() ? input.reason.trim() : undefined;
      const all = await accepted();
      all[notice.key] = {
        level: input.level as Level,
        by,
        at: now().toISOString(),
        ...(reason ? { reason } : {}),
      };
      await store.set(ACCEPTED, all);
      logger.info(
        "Overview notice accepted",
        {
          notice: notice.key,
          level: input.level,
          by,
          ...(reason ? { reason } : {}),
        },
        "workbench.log.line.notice-accepted",
      );
      return all;
    },

    /** Lift acceptances: shown again by hand, or the overview found them fixed or worse. */
    async lift(
      by: string,
      input: { readonly keys?: unknown; readonly cause?: unknown },
    ): Promise<Accepted> {
      const keys = Array.isArray(input.keys) ? input.keys : [input.keys];
      const cause: LiftCause =
        input.cause === "fixed" || input.cause === "worse" ? input.cause : "shown";
      if (
        keys.length === 0 ||
        keys.length > 200 ||
        keys.some((k) => typeof k !== "string" || !NOTICE_KEY.test(k))
      )
        throw new OverviewError(400, "invalid");
      const all = await accepted();
      const gone = (keys as string[]).filter((k) => Object.hasOwn(all, k));
      if (gone.length === 0) return all;
      for (const key of gone) {
        const was = all[key] as Acceptance;
        logger.info(
          cause === "shown"
            ? "Accepted overview notice shown again"
            : cause === "fixed"
              ? "Accepted overview notice is fixed, acceptance lifted"
              : "Accepted overview notice got worse, acceptance lifted",
          { notice: key, by, acceptedBy: was.by, acceptedAt: was.at },
          cause === "shown"
            ? "workbench.log.line.notice-shown-again"
            : cause === "fixed"
              ? "workbench.log.line.notice-fixed"
              : "workbench.log.line.notice-worse",
        );
        delete all[key];
      }
      await store.set(ACCEPTED, Object.keys(all).length ? all : null);
      return all;
    },

    /** "No, thanks" or "Read": the notice does not come back; "Not now" puts a suggestion away the same way. */
    async done(
      request: Request,
      managed: readonly string[] | null,
      by: string,
      input: { readonly key?: unknown },
    ): Promise<void> {
      if (typeof input.key !== "string" || !NOTICE_KEY.test(input.key))
        throw new OverviewError(400, "invalid");
      const { notices, suggestions } = await collect(request, managed);
      const notice = notices.find((n) => n.key === input.key);
      const suggestion = suggestions.find((n) => n.key === input.key);
      if (!notice?.done && !suggestion) throw new OverviewError(404, "unknown-notice");
      await store.set(DONE, [...(await done()), input.key]);
      if (suggestion)
        logger.info(
          "Overview suggestion put away",
          { suggestion: input.key, by },
          "workbench.log.line.suggestion-away",
        );
      else
        logger.info(
          "Overview notice done",
          { notice: input.key, by },
          "workbench.log.line.notice-done",
        );
    },
  };
}
