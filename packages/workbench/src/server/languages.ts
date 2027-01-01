/**
 * Languages on the server: the setting, each person's choice, and the language packs, kept through
 * the `Store` port. From Ablago (motom001/dms), paths server/src/sprache/sprachwahl.ts and
 * sprachpakete.ts.
 */
import {
  BUILT_IN_LANGUAGES,
  BUILT_IN_LOCALES,
  checkPackTexts,
  coverage,
  LANGUAGE_CODE,
  languageFor,
  languageName,
  readLanguageSetting,
  type Coverage,
  type LanguagePack,
  type LanguageSetting,
} from "../languages.js";
import type { Logger, Store } from "../ports.js";
import type { Dictionary } from "../texts/texts.js";

const SETTING = "workbench.languages";
/** Each person's choice, person → language; kept even when the language is no longer allowed. */
const CHOSEN = "workbench.languages.chosen";

export class LanguageError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly details: Readonly<Record<string, unknown>> = {},
  ) {
    super(code);
  }
}

export interface LanguageEntry {
  readonly code: string;
  /** In the asking person's language. */
  readonly name: string;
  /** In the language itself ("Français"). */
  readonly ownName: string;
  readonly builtIn: boolean;
  readonly locale: string;
  /** People who chose it. */
  readonly people: number;
  readonly pack?: {
    readonly id: string;
    readonly name: string;
    readonly version: string;
    readonly madeFor: string;
    readonly machine: boolean;
    readonly reviewedBy?: string;
    readonly coverage: Coverage;
    readonly dropped: number;
  };
}

/** What `GET <api>/languages` answers. */
export interface LanguagesAnswer {
  readonly setting: LanguageSetting;
  readonly languages: readonly LanguageEntry[];
}

/** What every page gets: the language that holds and what the person may choose. */
export interface LanguageLook {
  readonly language: string;
  readonly locale: string;
  readonly installation: string;
  readonly allowed: readonly { readonly code: string; readonly ownName: string }[];
  /** The person's own choice (also one no longer allowed); missing without a signed-in person. */
  readonly mine?: string | null;
}

/** Texts of a pack language for the browser (`GET /api/look/texts/<code>`). */
export interface PackTexts {
  readonly language: string;
  readonly locale: string;
  readonly machine: boolean;
  readonly texts: Dictionary;
}

export function createLanguages({
  store,
  logger,
  source,
  packs,
}: {
  readonly store: Store;
  readonly logger: Logger;
  /** Every German text of the app (the Workbench's and its own), for checking packs and coverage. */
  readonly source: Dictionary;
  /** Installed language packs. */
  readonly packs?: () => Promise<readonly LanguagePack[]>;
}) {
  /** The installed packs, checked against this version: what no longer fits falls away. */
  async function loaded() {
    const result = new Map<string, { pack: LanguagePack; texts: Dictionary; dropped: number }>();
    for (const pack of (await packs?.().catch(() => [])) ?? []) {
      if (
        !LANGUAGE_CODE.test(pack.language) ||
        (BUILT_IN_LANGUAGES as readonly string[]).includes(pack.language)
      )
        continue;
      if (result.has(pack.language)) continue;
      const checked = checkPackTexts(source, pack.texts);
      if (checked.problems.length) {
        logger.warn(
          "Language pack not loaded",
          {
            language: pack.language,
            problems: checked.problems.length,
          },
          "workbench.log.line.language-pack-failed",
        );
        continue;
      }
      result.set(pack.language, { pack, texts: checked.texts, dropped: checked.dropped.length });
    }
    return result;
  }
  async function available() {
    const pk = await loaded();
    return { pk, codes: [...BUILT_IN_LANGUAGES, ...pk.keys()] };
  }
  async function setting(codes?: readonly string[]) {
    return readLanguageSetting(await store.get(SETTING), codes ?? (await available()).codes);
  }
  const chosen = async () => (await store.get<Record<string, string>>(CHOSEN)) ?? {};
  const peopleFor = (all: Readonly<Record<string, string>>, code: string) =>
    Object.values(all).filter((c) => c === code).length;
  const localeOf = (code: string, pk: Awaited<ReturnType<typeof loaded>>) =>
    BUILT_IN_LOCALES[code] ?? pk.get(code)?.pack.locale ?? code;

  async function answer(language: string): Promise<LanguagesAnswer> {
    const { pk, codes } = await available();
    const all = await chosen();
    return {
      setting: await setting(codes),
      languages: codes.map((code) => {
        const p = pk.get(code);
        return {
          code,
          name: languageName(code, language),
          ownName: languageName(code, code),
          builtIn: !p,
          locale: localeOf(code, pk),
          people: peopleFor(all, code),
          ...(p
            ? {
                pack: {
                  id: p.pack.pack?.id ?? code,
                  name: p.pack.pack?.name ?? languageName(code, language),
                  version: p.pack.pack?.version ?? "",
                  madeFor: p.pack.madeFor,
                  machine: p.pack.machine,
                  ...(p.pack.reviewedBy ? { reviewedBy: p.pack.reviewedBy } : {}),
                  coverage: coverage(source, p.texts),
                  dropped: p.dropped,
                },
              }
            : {}),
        };
      }),
    };
  }

  return {
    answer,
    setting: () => setting(),

    /**
     * Saves the setting. Taking away a language someone chose asks first (409 "people-chose" with
     * the counts); `confirm: true` goes ahead. Their choice is kept.
     */
    async save(input: unknown, language: string, actor: string): Promise<LanguagesAnswer> {
      const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
      const { codes } = await available();
      const old = await setting(codes);
      const installation = o.installation ?? old.installation;
      const allowed = o.allowed ?? old.allowed;
      if (
        typeof installation !== "string" ||
        !codes.includes(installation) ||
        !Array.isArray(allowed) ||
        !allowed.every((l) => typeof l === "string" && codes.includes(l))
      )
        throw new LanguageError(422, "language-unknown");
      if (!allowed.includes(installation)) throw new LanguageError(422, "installation-not-allowed");
      const next = readLanguageSetting({ installation, allowed }, codes);
      const all = await chosen();
      const people = Object.fromEntries(
        old.allowed
          .filter((l) => !next.allowed.includes(l))
          .map((l) => [l, peopleFor(all, l)] as const)
          .filter(([, n]) => n > 0),
      );
      if (Object.keys(people).length && o.confirm !== true)
        throw new LanguageError(409, "people-chose", { people });
      await store.set(SETTING, next);
      logger.info(
        "Languages set",
        {
          installation: next.installation,
          allowed: next.allowed.join(", "),
          by: actor,
        },
        "workbench.log.line.languages-set",
      );
      return answer(language);
    },

    async look(person: string | null, acceptLanguage: string | null): Promise<LanguageLook> {
      const { pk, codes } = await available();
      const current = await setting(codes);
      const mine = person === null ? undefined : ((await chosen())[person] ?? null);
      const language = languageFor(current, mine, acceptLanguage);
      return {
        language,
        locale: localeOf(language, pk),
        installation: current.installation,
        allowed: current.allowed.map((code) => ({ code, ownName: languageName(code, code) })),
        ...(mine === undefined ? {} : { mine }),
      };
    },

    async choose(person: string, code: unknown) {
      const current = await setting();
      if (code !== null && (typeof code !== "string" || !current.allowed.includes(code)))
        throw new LanguageError(422, "language-not-allowed");
      const all = { ...(await chosen()) };
      if (code === null) delete all[person];
      else all[person] = code;
      await store.set(CHOSEN, all);
    },

    async texts(code: string): Promise<PackTexts | null> {
      const p = (await loaded()).get(code);
      return p
        ? { language: code, locale: p.pack.locale, machine: p.pack.machine, texts: p.texts }
        : null;
    },
  };
}
