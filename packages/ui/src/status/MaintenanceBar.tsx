// From Ablago (motom001/dms), web/src/wartung.tsx (#102).
import { useCallback, useEffect, useRef, useState } from "react";
import { buttonLook } from "../parts/ActionButton.js";
import type { Reachability } from "./reachability.js";

/** The part of `GET /api/status` that is about maintenance mode (`@basis-app/server`, `Maintenance`). */
export interface MaintenanceInfo {
  readonly maintenance: "off" | "announced" | "active";
  readonly end: string | null;
  readonly text: string;
  readonly secondsUntilStart: number | null;
}

/** Sent on `window` when this page switched maintenance on or off: the bar looks at once. */
export const MAINTENANCE_CHANGED = "basis-app:maintenance";
export const maintenanceChanged = (): void => {
  dispatchEvent(new Event(MAINTENANCE_CHANGED));
};

/** How often the bar asks for the status. */
export const MAINTENANCE_ASK_MS = 20_000;

export interface UseMaintenanceOptions {
  /** Default `/api/status`. */
  readonly statusPath?: string;
  /** Default the browser's `fetch`. Keep it the same function between renders. */
  readonly fetcher?: typeof fetch;
  /** With it the bar does not ask while the app is away, and looks at once when it is back. */
  readonly reachability?: Reachability;
}

const browserFetch: typeof fetch = (input, init) => fetch(input, init);

/**
 * Maintenance mode as the browser sees it, also without loading the page again: asks every 20 seconds, when the
 * window comes back to the front and after `maintenanceChanged()`. `secondsLeft` counts down in between.
 */
export function useMaintenance({
  statusPath = "/api/status",
  fetcher = browserFetch,
  reachability,
}: UseMaintenanceOptions = {}): { info: MaintenanceInfo | null; secondsLeft: number | null } {
  const [seen, setSeen] = useState<{ info: MaintenanceInfo; at: number } | null>(null);
  const [, tick] = useState(0);
  const asked = useRef(0);
  const ask = useCallback(async () => {
    const mine = ++asked.current;
    const info = await fetcher(statusPath, { cache: "no-store", credentials: "same-origin" })
      .then(async (r) => (r.ok ? ((await r.json()) as Partial<MaintenanceInfo>) : null))
      .catch(() => null);
    // No answer keeps what was known; an answer that a later question overtook does not count.
    if (!info?.maintenance || mine !== asked.current) return;
    setSeen({
      info: {
        maintenance: info.maintenance,
        end: info.end ?? null,
        text: info.text ?? "",
        secondsUntilStart: info.secondsUntilStart ?? null,
      },
      at: Date.now(),
    });
  }, [fetcher, statusPath]);
  useEffect(() => {
    const now = () => void ask();
    now();
    const timer = setInterval(() => {
      if (reachability?.state.stage !== "down") now();
    }, MAINTENANCE_ASK_MS);
    addEventListener(MAINTENANCE_CHANGED, now);
    addEventListener("focus", now);
    const notBack = reachability?.whenBack(now);
    return () => {
      clearInterval(timer);
      removeEventListener(MAINTENANCE_CHANGED, now);
      removeEventListener("focus", now);
      notBack?.();
    };
  }, [ask, reachability]);
  const announced = seen?.info.maintenance === "announced";
  useEffect(() => {
    if (!announced) return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [announced]);
  const start = seen?.info.secondsUntilStart ?? null;
  return {
    info: seen?.info ?? null,
    secondsLeft:
      seen === null || start === null
        ? null
        : Math.max(0, start - Math.floor((Date.now() - seen.at) / 1000)),
  };
}

export interface MaintenanceBarTexts {
  /** BCP 47, for the expected end. */
  readonly language: string;
  /** `{time}` stands for "29 minutes". */
  readonly othersOut: string;
  readonly youOut: string;
  readonly onlyAdmins: string;
  readonly save: string;
  readonly active: string;
  readonly activeDetail: string;
  readonly activeOthers: string;
  /** `{time}` stands for date and time. */
  readonly until: string;
  readonly open: string;
}

export const MAINTENANCE_BAR_TEXTS_EN: MaintenanceBarTexts = {
  language: "en-GB",
  othersOut: "Maintenance – everyone else will be signed out in {time}.",
  youOut: "Maintenance – you will be signed out in {time}.",
  onlyAdmins: "New sign-ins are only possible for people who may administer.",
  save: "Please save your work.",
  active: "Maintenance mode active.",
  activeDetail:
    "Only people who may administer are signed in; AI assistants, the interface for programs and background work are paused.",
  activeOthers: "Please try again later.",
  until: "Expected until {time}.",
  open: "Go to maintenance mode",
};

export const MAINTENANCE_BAR_TEXTS_DE: MaintenanceBarTexts = {
  language: "de",
  othersOut: "Wartung – alle anderen werden in {time} abgemeldet.",
  youOut: "Wartung – du wirst in {time} abgemeldet.",
  onlyAdmins: "Neue Anmeldungen gehen nur noch für Personen, die verwalten dürfen.",
  save: "Bitte speichere deine Arbeit.",
  active: "Wartungsmodus aktiv.",
  activeDetail:
    "Nur Personen, die verwalten dürfen, sind angemeldet; KI-Assistenten, Schnittstelle und Hintergrundarbeiten pausieren.",
  activeOthers: "Bitte versuche es später noch einmal.",
  until: "Voraussichtlich bis {time} Uhr.",
  open: "Zum Wartungsmodus",
};

/** "45 seconds", "29 minutes", "1 hour, 5 minutes"; whole minutes are rounded up. */
export function durationText(seconds: number, language: string): string {
  const part = (value: number, unit: "second" | "minute" | "hour") =>
    new Intl.NumberFormat(language, { style: "unit", unit, unitDisplay: "long" }).format(value);
  if (seconds < 60) return part(seconds, "second");
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return part(minutes, "minute");
  const hours = part(Math.floor(minutes / 60), "hour");
  return minutes % 60 ? `${hours}, ${part(minutes % 60, "minute")}` : hours;
}

/**
 * The bar of maintenance mode for everyone signed in: with a countdown while it is announced, and as a reminder for
 * admins while it is active. Renders nothing while maintenance is off.
 */
export function MaintenanceBar({
  admin,
  href,
  onSignedOut,
  texts = MAINTENANCE_BAR_TEXTS_EN,
  ...options
}: UseMaintenanceOptions & {
  /** May this person administer? They stay signed in and see the way to the page. */
  readonly admin: boolean;
  /** The page of maintenance mode in the Workbench. */
  readonly href?: string;
  /** Maintenance is active and this person is no admin: their session has ended, show the sign-in page. */
  readonly onSignedOut?: () => void;
  readonly texts?: MaintenanceBarTexts;
}) {
  const { info, secondsLeft } = useMaintenance(options);
  const stage = info?.maintenance ?? "off";
  const signedOut = useRef(onSignedOut);
  useEffect(() => {
    signedOut.current = onSignedOut;
  });
  useEffect(() => {
    if (stage === "active" && !admin) signedOut.current?.();
  }, [stage, admin]);
  if (!info || stage === "off") return null;

  const more = [
    info.text && (/[.!?]$/u.test(info.text) ? info.text : `${info.text}.`),
    info.end &&
      texts.until.replace("{time}", () =>
        new Date(info.end!).toLocaleString(texts.language, {
          dateStyle: "short",
          timeStyle: "short",
        }),
      ),
  ].filter(Boolean);
  const announced = stage === "announced";
  const left = durationText(secondsLeft ?? 0, texts.language);
  const title = announced
    ? (admin ? texts.othersOut : texts.youOut).replace("{time}", () => left)
    : texts.active;
  const detail = announced
    ? admin
      ? texts.onlyAdmins
      : texts.save
    : admin
      ? texts.activeDetail
      : texts.activeOthers;
  return (
    // `aria-live="off"`: the countdown changes every second and must not be read out each time.
    <div className="ba-maintenance-bar" role={announced ? "alert" : "status"} aria-live="off">
      <p>
        <strong>{title}</strong> {[detail, ...more].join(" ")}
      </p>
      {admin && href && (
        <a href={href} {...buttonLook({ small: true })}>
          {texts.open}
        </a>
      )}
    </div>
  );
}
