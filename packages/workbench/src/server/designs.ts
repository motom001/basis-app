/**
 * Designs on the server: the list, the default, each person's choice and the logos, kept through
 * the `Store` port. From Ablago (motom001/dms), path server/src/oberflaeche/designs.ts.
 */
import {
  BUILT_IN_DESIGNS,
  checkLogo,
  cleanDesign,
  isColour,
  summary,
  type AppBrand,
  type Brand,
  type Design,
  type DesignLogo,
  type DesignSummary,
} from "../designs.js";
import type { Logger, Store } from "../ports.js";

export class DesignError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly problems: readonly string[] = [],
  ) {
    super(code);
  }
}

const LIST = "workbench.designs";
const DEFAULT = "workbench.designs.default";
const logoKey = (sha256: string) => `workbench.designs.logo:${sha256}`;
const choiceKey = (person: string) => `workbench.design:${person}`;

export interface DesignList {
  readonly designs: readonly Design[];
  readonly standard: string;
}

/** What every page needs: the design to apply, the brand, and the person's choice. */
export interface Look {
  readonly design: Design;
  readonly brand: Brand;
  /** The person's own choice; `null` = the default. Missing without a signed-in person. */
  readonly mine?: string | null;
  readonly standard: string;
  /** Designs to choose from; only for a signed-in person. */
  readonly choices?: readonly DesignSummary[];
}

const toBase64 = (bytes: Uint8Array) => {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Checks the app's own look once, at the start: a mistake there is the developer's, not a person's. */
function readBrand(brand: AppBrand) {
  for (const colour of [brand.primary, brand.secondary])
    if (colour !== undefined && !isColour(colour))
      throw new TypeError(`Brand colour must look like #1F4E79: ${colour}`);
  if (brand.logo === undefined) return null;
  const bytes = typeof brand.logo === "string" ? new TextEncoder().encode(brand.logo) : brand.logo;
  const checked = checkLogo(bytes, { trusted: true });
  if ("problem" in checked) throw new TypeError(`Brand logo: ${checked.problem}`);
  return { bytes: Uint8Array.from(bytes), mime: checked.mime };
}

export function createDesigns({
  store,
  logger,
  api,
  brand = {},
}: {
  readonly store: Store;
  readonly logger: Logger;
  readonly api: string;
  /** The app's own look for the built-in designs. */
  readonly brand?: AppBrand;
}) {
  const own = readBrand(brand);
  const ownLogo: Promise<DesignLogo> | null = own
    ? sha256(own.bytes).then((sha) => ({
        sha256: sha,
        mime: own.mime,
        size: own.bytes.length,
        app: true as const,
      }))
    : null;
  const builtIn = async (): Promise<Design[]> => {
    const logo = await ownLogo;
    return BUILT_IN_DESIGNS.map((d) => ({
      ...d,
      primary: brand.primary?.toUpperCase() ?? d.primary,
      secondary: brand.secondary?.toUpperCase() ?? d.secondary,
      logo,
    }));
  };
  async function designs(): Promise<Design[]> {
    const stored = await store.get<Design[]>(LIST);
    if (!stored) return builtIn();
    // The app's mark may have changed with an update since the list was kept.
    const logo = await ownLogo;
    return stored.map((d) => (d.logo?.app ? { ...d, logo } : d));
  }
  async function list(): Promise<DesignList> {
    const all = await designs();
    const stored = await store.get<string>(DEFAULT);
    const standard = all.some((d) => d.id === stored) ? stored : (all[0]?.id ?? "automatic");
    return { designs: all, standard: standard as string };
  }
  const find = async (id: string) => {
    const design = (await designs()).find((d) => d.id === id);
    if (!design) throw new DesignError(404, "design-unknown");
    return design;
  };
  const save = (all: readonly Design[]) => store.set(LIST, all);
  const nameTaken = (all: readonly Design[], name: string, except?: string) =>
    name !== "" && all.some((d) => d.id !== except && d.name.toLowerCase() === name.toLowerCase());

  /** Drops a logo nobody uses any more. */
  async function tidy(sha: string | undefined) {
    if (!sha) return;
    if ((await designs()).some((d) => d.logo?.sha256 === sha)) return;
    await store.set(logoKey(sha), null);
  }

  const brandOf = (d: Design | undefined): Brand => ({
    wordmark: d?.wordmark ?? null,
    logo: d?.logo ? `${api}/logo/${d.id}?v=${d.logo.sha256.slice(0, 8)}` : null,
  });

  return {
    list,

    async create(input: unknown, actor: string) {
      const { design, problems } = cleanDesign(input);
      if (problems.length) throw new DesignError(422, "design-invalid", problems);
      const all = await designs();
      if (nameTaken(all, design.name)) throw new DesignError(409, "name-taken");
      const created: Design = { id: crypto.randomUUID(), ...design, logo: await ownLogo };
      await save([...all, created]);
      logger.info(
        "Design created",
        { id: created.id, by: actor },
        "workbench.log.line.design-created",
      );
      return created;
    },

    async change(id: string, input: unknown, actor: string) {
      const old = await find(id);
      const builtIn = old.name === "";
      const { design, problems } = cleanDesign(input, { builtIn });
      if (problems.length) throw new DesignError(422, "design-invalid", problems);
      const all = await designs();
      if (nameTaken(all, design.name, id)) throw new DesignError(409, "name-taken");
      const changed: Design = { ...design, id, logo: old.logo };
      await save(all.map((d) => (d.id === id ? changed : d)));
      logger.info("Design changed", { id, by: actor }, "workbench.log.line.design-changed");
      return changed;
    },

    /** People who used it get the default afterwards (their choice no longer fits). */
    async remove(id: string, actor: string) {
      const { designs: all, standard } = await list();
      const old = await find(id);
      if (id === standard) throw new DesignError(409, "default-cannot-be-removed");
      await save(all.filter((d) => d.id !== id));
      await tidy(old.logo?.sha256);
      logger.info("Design removed", { id, by: actor }, "workbench.log.line.design-removed");
    },

    async setDefault(id: string, actor: string) {
      await find(id);
      await store.set(DEFAULT, id);
      logger.info("Default design set", { id, by: actor }, "workbench.log.line.design-default");
      return list();
    },

    async setLogo(id: string, bytes: Uint8Array, actor: string) {
      const old = await find(id);
      const checked = checkLogo(bytes);
      if ("problem" in checked)
        throw new DesignError(checked.problem === "logo-too-big" ? 413 : 422, checked.problem);
      const sha = await sha256(bytes);
      await store.set(logoKey(sha), toBase64(bytes));
      const changed: Design = {
        ...old,
        logo: { sha256: sha, mime: checked.mime, size: bytes.length },
      };
      await save((await designs()).map((d) => (d.id === id ? changed : d)));
      if (old.logo?.sha256 !== sha) await tidy(old.logo?.sha256);
      logger.info("Design logo set", { id, by: actor }, "workbench.log.line.design-logo-set");
      return changed;
    },

    async removeLogo(id: string, actor: string) {
      const old = await find(id);
      const changed: Design = { ...old, logo: null };
      await save((await designs()).map((d) => (d.id === id ? changed : d)));
      await tidy(old.logo?.sha256);
      logger.info(
        "Design logo removed",
        { id, by: actor },
        "workbench.log.line.design-logo-removed",
      );
      return changed;
    },

    /** Without a signed-in person (the sign-in page) only the default design's logo. */
    async logo(id: string, signedIn: boolean) {
      const { designs: all, standard } = await list();
      const design = all.find((d) => d.id === id);
      if (!design?.logo || (!signedIn && id !== standard))
        throw new DesignError(404, "logo-unknown");
      if (design.logo.app && own) return own;
      const stored = await store.get<string>(logoKey(design.logo.sha256));
      if (!stored) throw new DesignError(404, "logo-unknown");
      return { mime: design.logo.mime, bytes: fromBase64(stored) };
    },

    async look(person: string | null): Promise<Look> {
      const { designs: all, standard } = await list();
      const fallback = all.find((d) => d.id === standard) as Design;
      if (person === null) return { design: fallback, brand: brandOf(fallback), standard };
      const chosen = await store.get<string>(choiceKey(person));
      const mine = all.some((d) => d.id === chosen) ? chosen : null;
      const design = all.find((d) => d.id === mine) ?? fallback;
      return { design, brand: brandOf(design), mine, standard, choices: all.map(summary) };
    },

    async choose(person: string, id: unknown) {
      if (id !== null && (typeof id !== "string" || !(await designs()).some((d) => d.id === id)))
        throw new DesignError(422, "design-unknown");
      await store.set(choiceKey(person), id);
    },
  };
}
