/**
 * The view of the Workbench on the server. From Ablago (motom001/dms), path
 * server/src/werkbank/werkbank.dienst.ts: the installation's view (full admins only) and each
 * person's own, kept in the `Store`; every change of the installation's view goes to the log.
 */
import type { AreaList } from "../areas.js";
import {
  allVisible,
  readInstallation,
  readOwn,
  type InstallationView,
  type ViewAnswer,
} from "../customise.js";
import type { Logger, Store } from "../ports.js";

const INSTALLATION = "workbench.view";
const own = (actor: string) => `workbench.view:${actor}`;

export class ViewError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export function createViews(options: {
  readonly areas: AreaList;
  readonly store: Store;
  readonly logger: Logger;
  /** One check per area that can say "I am set up" (e.g. a mailbox exists). */
  readonly setUp: Readonly<Record<string, () => Promise<boolean>>>;
  /** Level before anyone chose one; default the last level (everything). */
  readonly defaultLevel?: string;
}) {
  const { areas, store, logger } = options;
  const fallback = (): InstallationView =>
    options.defaultLevel && areas.levels.includes(options.defaultLevel)
      ? { level: options.defaultLevel, on: [], off: [] }
      : allVisible(areas);

  async function setUp(managed: readonly string[] | null): Promise<string[]> {
    const checks = Object.entries(options.setUp).filter(([area]) => areas.mayOpen(managed, area));
    const answers = await Promise.all(
      checks.map(async ([area, check]) => {
        try {
          return (await check()) ? area : null;
        } catch (error) {
          logger.warn(
            "Workbench: set-up check failed",
            { area, error: String(error) },
            "workbench.log.line.set-up-check-failed",
          );
          return null;
        }
      }),
    );
    return answers.filter((x): x is string => x !== null);
  }

  async function load(actor: string, managed: readonly string[] | null): Promise<ViewAnswer> {
    const stored = readInstallation(areas, await store.get(INSTALLATION));
    return {
      installation: stored ?? fallback(),
      configured: stored !== null,
      own: readOwn(areas, await store.get(own(actor))),
      setUp: await setUp(managed),
      mayChangeAll: managed === null,
    };
  }

  return {
    load,
    async save(
      actor: string,
      managed: readonly string[] | null,
      body: Record<string, unknown>,
    ): Promise<ViewAnswer> {
      if ("installation" in body) {
        if (managed !== null) throw new ViewError(403, "full-admin-only");
        const view = readInstallation(areas, body.installation);
        if (!view) throw new ViewError(422, "choose-a-level");
        await store.set(INSTALLATION, view);
        logger.info(
          "Workbench customised for everyone",
          {
            level: view.level,
            on: view.on,
            off: view.off,
            ...(view.groups ? { groups: view.groups } : {}),
            ...(view.order ? { order: view.order } : {}),
            by: actor,
          },
          "workbench.log.line.customised",
        );
      }
      if ("own" in body) {
        const view = readOwn(areas, body.own);
        await store.set(own(actor), view.on.length || view.level ? view : null);
      }
      return load(actor, managed);
    },
  };
}
