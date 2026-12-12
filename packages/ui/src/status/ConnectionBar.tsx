// From Ablago (motom001/dms), web/src/erreichbar.tsx (#122, #933).
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "../parts/Button.js";
import type { Reachability, ReachabilityState } from "./reachability.js";

export interface ConnectionBarTexts {
  /** `{app}` stands for the app's name. */
  readonly down: string;
  readonly downDetail: string;
  readonly starting: string;
  readonly startingDetail: string;
  /** `{seconds}` stands for the seconds until the next try. */
  readonly nextTry: string;
  readonly trying: string;
  readonly tryNow: string;
  readonly back: string;
  readonly backDetail: string;
  readonly newVersion: string;
  /** `{version}` stands for the version. */
  readonly newVersionNamed: string;
  readonly newVersionDetail: string;
  readonly reload: string;
  readonly ok: string;
  readonly appFallback: string;
}

export const CONNECTION_BAR_TEXTS_EN: ConnectionBarTexts = {
  down: "{app} can’t be reached right now.",
  downDetail: "Probably an update or a restart is running.",
  starting: "{app} is starting.",
  startingDetail: "It will be ready in a moment.",
  nextTry: "Next try in {seconds} s.",
  trying: "Trying …",
  tryNow: "Try now",
  back: "{app} is reachable again.",
  backDetail: "The page may still show what was there before.",
  newVersion: "A new version is there.",
  newVersionNamed: "Version {version} is there.",
  newVersionDetail: "Please reload the page so that everything works as it should.",
  reload: "Reload page",
  ok: "OK",
  appFallback: "The app",
};

export const CONNECTION_BAR_TEXTS_DE: ConnectionBarTexts = {
  down: "{app} ist gerade nicht erreichbar.",
  downDetail: "Vermutlich läuft ein Update oder ein Neustart.",
  starting: "{app} startet gerade.",
  startingDetail: "Gleich ist es so weit.",
  nextTry: "Nächster Versuch in {seconds} s.",
  trying: "Wird geprüft …",
  tryNow: "Jetzt prüfen",
  back: "{app} ist wieder erreichbar.",
  backDetail: "Die Seite zeigt vielleicht noch den Stand von vorher.",
  newVersion: "Eine neue Version ist da.",
  newVersionNamed: "Version {version} ist da.",
  newVersionDetail: "Bitte lade die Seite neu, damit alles wie vorgesehen funktioniert.",
  reload: "Seite neu laden",
  ok: "OK",
  appFallback: "Die App",
};

const fill = (s: string, values: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (all, k: string) => (k in values ? String(values[k]) : all));

/** The current state of a `Reachability`, for React. */
export function useReachability(reachability: Reachability): ReachabilityState {
  return useSyncExternalStore(
    reachability.subscribe,
    () => reachability.state,
    () => reachability.state,
  );
}

/**
 * The bar at the top (#153, #154): red while the app is unreachable, with a countdown to the next
 * try and "Try now"; green for a moment once it is back; blue when a new version runs, with
 * "Reload page". Renders nothing while all is well.
 */
export function ConnectionBar({
  reachability,
  appName,
  texts = CONNECTION_BAR_TEXTS_EN,
  onReloadView,
  reload = () => location.reload(),
}: {
  readonly reachability: Reachability;
  readonly appName?: string;
  readonly texts?: ConnectionBarTexts;
  /** "Reload page" after an outage rebuilds the view; default reloads the whole page. */
  readonly onReloadView?: () => void;
  readonly reload?: () => void;
}) {
  const z = useReachability(reachability);
  const [, tick] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (z.stage !== "down") return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [z.stage]);
  const app = appName ?? texts.appFallback;

  if (z.stage === "down") {
    const seconds =
      z.nextTry === null ? null : Math.max(0, Math.ceil((z.nextTry - Date.now()) / 1000));
    return (
      <div className="ba-connection-bar ba-connection-bar--down" role="alert">
        <p>
          <strong>{fill(z.starting ? texts.starting : texts.down, { app })}</strong>{" "}
          {z.starting ? texts.startingDetail : texts.downDetail}{" "}
          <span className="ba-connection-bar__count">
            {seconds ? fill(texts.nextTry, { seconds }) : texts.trying}
          </span>
        </p>
        <Button
          small
          busy={busy}
          busyText={texts.trying}
          onClick={() => {
            setBusy(true);
            void reachability.check().finally(() => setBusy(false));
          }}
        >
          {texts.tryNow}
        </Button>
      </div>
    );
  }
  if (z.newVersion) {
    return (
      <div className="ba-connection-bar ba-connection-bar--new" role="alert">
        <p>
          <strong>
            {z.version ? fill(texts.newVersionNamed, { version: z.version }) : texts.newVersion}
          </strong>{" "}
          {texts.newVersionDetail}
        </p>
        <Button small kind="primary" onClick={reload}>
          {texts.reload}
        </Button>
      </div>
    );
  }
  if (z.stage === "back") {
    return (
      <div className="ba-connection-bar ba-connection-bar--back" role="status">
        <p>
          <strong>{fill(texts.back, { app })}</strong> {texts.backDetail}
        </p>
        <span className="ba-connection-bar__buttons">
          <Button
            small
            onClick={() => {
              reachability.dismiss();
              (onReloadView ?? reload)();
            }}
          >
            {texts.reload}
          </Button>
          <Button small onClick={() => reachability.dismiss()}>
            {texts.ok}
          </Button>
        </span>
      </div>
    );
  }
  return null;
}
