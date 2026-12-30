import type { AreaDefinition } from "../areas.js";

/**
 * The Workbench area where a person answers what their AI assistants want to change (#561); the app adds it to its
 * areas and gives the counter `approvals`.
 */
export const APPROVALS_AREA: AreaDefinition = {
  path: "approvals",
  icon: "check",
  group: "accounts",
  counter: "approvals",
  onTheGo: 1,
};

type Title = { readonly en: string; readonly de: string };

/** A call that waits for its person, as `approvalRoutes` of `@basis-app/server` answers it. */
export interface WaitingApproval {
  readonly id: string;
  readonly app: string | null;
  readonly tool: string;
  readonly title: Title;
  readonly scopeTitle: Title;
  readonly preview: string;
  readonly input: string;
  readonly deletes: boolean;
  /** It only reads: asked every time. */
  readonly reads?: true;
  readonly askedAt: number;
  readonly until: number;
}

export interface ActiveRelease {
  readonly id: string;
  readonly app: string | null;
  readonly scopeTitle: Title;
  readonly since: number;
  readonly until: number;
}

export interface ApprovalsAnswer {
  readonly waiting: readonly WaitingApproval[];
  readonly releases: readonly ActiveRelease[];
  /** How long a release may last, in minutes. */
  readonly releaseMinutes: readonly number[];
  /** The web interface opens from the local network only: away from home nobody can answer. */
  readonly localOnly: boolean;
}

export interface PushDeviceView {
  readonly id: string;
  readonly userAgent: string;
  readonly createdAt: number;
}

export interface PushAnswer {
  readonly publicKey: string;
  readonly devices: readonly PushDeviceView[];
}

/** Whole minutes left, at least 1. */
export const minutesLeft = (until: number, now: number): number =>
  Math.max(1, Math.ceil((until - now) / 60_000));
