/**
 * What the package manager keeps and what its previews show. Plain JSON, so the Workbench pages get them as they are.
 */
import type { ContentChange } from "../ports.js";
import type { OriginCheck } from "../publisher.js";
import type { PackageCode, RightsPoint } from "../runner/code.js";
import type { SettingField } from "../runner/settings.js";
import type { Origin } from "../versions.js";

export interface InstalledPackage {
  id: string;
  name: string;
  de?: { name: string; description: string };
  version: string;
  origin: Origin;
  /** Publisher as a reversed domain; null: unknown. */
  publisher: string | null;
  /** false: installed without a valid signature, so the publisher is only what the package says. */
  publisherChecked: boolean;
  sha256: string;
  /** First installed. */
  installed: string;
  /** Last installed or updated. */
  updated: string;
  by: string;
  dependencies: Record<string, string>;
  code: PackageCode | null;
  /** Settings of a package without code (#223). */
  settings?: SettingField[];
  /** `many`: several instances of a package without code (ADR 0004); with code it is `code.instances`. */
  instances?: "many";
  /** Earlier ids this installation took over. */
  replaces: string[];
  /** Chosen by a person (false: came along as a dependency). */
  chosen: boolean;
}

export interface HistoryEntry {
  at: string;
  id: string;
  name: string;
  action: "installed" | "updated" | "reinstalled" | "removed" | "settings" | "instance";
  /** The instance a change of settings or an instance step is about (ADR 0004). */
  instance?: string;
  /** An instance step: added, renamed, removed, or disabled for a while and enabled again (#653). */
  step?: "added" | "renamed" | "removed" | "disabled" | "enabled";
  from: string | null;
  to: string | null;
  by: string;
  keepData?: boolean;
}

/** One package in the preview of an install or update. */
export interface PlanItem {
  id: string;
  name: string;
  de?: { name: string; description: string };
  description: string;
  version: string;
  /** Installed version, or null. */
  installed: string | null;
  /** The update takes over the installation of this earlier id (`replaces`). */
  moves?: string;
  action: "install" | "update" | "reinstall";
  /** Chosen by the person (false: comes along as a dependency). */
  chosen: boolean;
  origin: Origin;
  check: OriginCheck;
  publisher: string | null;
  publisherChecked: boolean;
  /** The installed package named no publisher; this step sets one and needs a confirmation. */
  confirmPublisher: boolean;
  size: number;
  sha256: string;
  licence: string;
  author: { name: string; github: string };
  dependencies: Array<{ id: string; range: string; installed: string | null }>;
  /** Per content kind: what comes, changes and goes. */
  contents: Array<ContentChange & { kind: string; label: string }>;
  /** Code: what it may do; `confirm` when the rights are new or wider than before. */
  code: { level: "local" | "network"; rights: RightsPoint[]; confirm: boolean } | null;
  readme: string;
  changelog: string;
  /** README.de.md and CHANGELOG.de.md, when the package brings them. */
  textsDe?: { readme: string; changelog: string };
  /** Hints that do not prevent the step. */
  notes: string[];
  /** Languages of the installation that its tours and tips do not bring: people with them read English. */
  missingLanguages?: string[];
}

export interface InstallPlan {
  id: string;
  kind: "install";
  created: string;
  by: string;
  /** In install order: dependencies first. */
  items: PlanItem[];
  /** What prevents the step; empty: it can run once confirmed. */
  problems: string[];
  /** Ids per confirmation the person must give before `run`. */
  confirm: { origin: string[]; rights: string[]; publisher: string[] };
  size: number;
}

export interface RemoveItem {
  id: string;
  name: string;
  version: string;
  contents: Array<{ kind: string; label: string; removed: string[]; kept: string[] }>;
  code: boolean;
  /** Installed packages that need this one (they block removing it). */
  dependents: string[];
}

export interface RemovePlan {
  id: string;
  kind: "remove";
  created: string;
  by: string;
  items: RemoveItem[];
  problems: string[];
}

export interface RunResult {
  packages: Array<{
    id: string;
    name: string;
    ok: boolean;
    version?: string;
    /** Not tried, because a package it needs failed. */
    skipped?: boolean;
    message?: string;
  }>;
}
