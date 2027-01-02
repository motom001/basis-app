/**
 * Setting up a connection in one window over the page: install the package, set up the connection, test it, and then
 * see it. For an app that found something in the home and offers to connect it (ADR 0002): nobody has to leave the page
 * and come back. Each step has the same button for going on at the far right and a way back.
 *
 * The connection exists from step 2 on, because its settings, its certificate and its pairing belong to one. Whoever
 * closes the window before the test worked drops it again, unless they chose "Save anyway"; an installed package stays.
 * A package that is installed already starts with step 2.
 */
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Button,
  DIALOG_TEXTS_DE,
  DIALOG_TEXTS_EN,
  Dialog,
  DialogStep,
  DialogSteps,
  Disclosure,
  Facts,
  Markdown,
  Notice,
  StepActions,
  StepBar,
  useStepStart,
} from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import { ConnectionMark } from "./ConnectionMark.js";
import { setUpGuide, type ConnectionsView } from "./ConnectionsPage.js";
import { connectionEntry, hostOf, suggestedConnectionName } from "./connections.js";
import {
  type Draft,
  PackageRequestError,
  PackageSettingsTab,
  PlanConfirmations,
  PlanItem,
  type PackagesView,
  settingsPath,
} from "./PackagesPage.js";
import {
  confirmationsOf,
  type ConnectionCheck,
  type InstallPlan,
  type InstancesAnswer,
  type PackageItemAnswer,
  type PackageSettings,
  type RunResult,
  type SettingValue,
} from "./packages.js";
import { judgeTest, type TestVerdict } from "./test-verdict.js";

export interface ConnectionWizardProps {
  readonly view: PackagesView;
  readonly connections: ConnectionsView;
  readonly texts: Texts;
  /** What to connect, with its name in the person's language. */
  readonly package: { readonly id: string; readonly name: string; readonly installed: boolean };
  /** What was found, by setting key. */
  readonly values?: Record<string, SettingValue> | undefined;
  /** Where it was found, for the first line. */
  readonly found?: string | undefined;
  /** Closes the window. */
  readonly onClose: () => void;
  /** A connection was saved or dropped, or the package installed: lists around the window are out of date. */
  readonly onChange?: (() => void) | undefined;
  /** Opens the page of a connection: the new one, or the only one of a package that allows no second. */
  readonly onOpen: (entry: string) => void;
  /** More to connect: the main button at the end leads there. */
  readonly next?: { readonly label: string; readonly onNext: () => void } | undefined;
}

type Step = "install" | "setup" | "test" | "done";
const STEPS = ["install", "setup", "test"] as const;

/** The connection of this window. `instance` is left out for a package with one connection: its own settings. */
interface Made {
  readonly id: string;
  readonly instance?: string;
  readonly name: string;
}

export function ConnectionWizard({
  view,
  connections,
  texts,
  package: pkg,
  values,
  found,
  onClose,
  onChange,
  onOpen,
  next,
}: ConnectionWizardProps) {
  const { t, language } = texts;
  const w = (key: string, v?: Record<string, string | number>) => t(`workbench.wizard.${key}`, v);
  const { call } = view;
  const formId = useId();
  const nameId = useId();
  const helpId = useId();
  const [step, setStep] = useState<Step>(pkg.installed ? "setup" : "install");
  const start = useStepStart<HTMLDivElement>(step);
  const [installed, setInstalled] = useState(pkg.installed);
  const [plan, setPlan] = useState<InstallPlan | null>(null);
  const [given, setGiven] = useState<Record<string, boolean>>({});
  const [made, setMade] = useState<Made | null>(null);
  const [name, setName] = useState("");
  const [nameProblem, setNameProblem] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(values ?? null);
  const [saved, setSaved] = useState<PackageSettings | null>(null);
  const [item, setItem] = useState<PackageItemAnswer | null>(null);
  const [ready, setReady] = useState(false);
  const [help, setHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [check, setCheck] = useState<ConnectionCheck | null>(null);
  const [verdict, setVerdict] = useState<TestVerdict | null>(null);
  // Kept: the test worked, or the person saved it anyway. Closing no longer drops it.
  const [kept, setKept] = useState(false);

  const run = async (why: string, f: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await f();
    } catch (e) {
      setProblem(w(why, { error: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };

  /** Step 2 needs a connection: a new one, or the untouched one a package starts with. */
  const prepare = () =>
    run("prepare-failed", async () => {
      const list = await call<InstancesAnswer>("/instances");
      const mine = list.packages.find((p) => p.id === pkg.id);
      const many = mine?.many !== false;
      const one = many ? undefined : mine?.instances[0];
      if (one?.state?.at || (one && (await call<PackageSettings>(settingsPath(pkg.id))).saved)) {
        // Set up already, and the package allows no second one: its page is the place to change it.
        onOpen(connectionEntry(pkg.id, one.id));
        onClose();
        return;
      }
      const suggested = suggestedConnectionName(
        pkg.name,
        values,
        (mine?.instances ?? [])
          // A first connection that was never set up is replaced by the new one: its name is free.
          .filter((i) => !(mine!.instances.length === 1 && i.id === "default" && !i.state?.at))
          .map((i) => i.name),
      );
      const instance =
        one ??
        (await call<{ id: string; name?: string }>(
          `/item/${encodeURIComponent(pkg.id)}/instances`,
          { method: "POST", body: JSON.stringify({ name: suggested }) },
        ));
      const shown = one ? one.name : suggested;
      setName(shown);
      setMade({ id: instance.id, name: shown, ...(many ? { instance: instance.id } : {}) });
      call<PackageItemAnswer>(`/item/${encodeURIComponent(pkg.id)}`).then(setItem, () => undefined);
    });

  const getPlan = () =>
    run("plan-failed", async () => {
      setPlan(
        await call<InstallPlan>("/plan", {
          method: "POST",
          body: JSON.stringify({ kind: "install", requests: [{ id: pkg.id }] }),
        }),
      );
    });

  const begun = useRef(false);
  useEffect(() => {
    // Once, also when React mounts twice while developing: it makes a connection.
    if (begun.current) return;
    begun.current = true;
    void (pkg.installed ? prepare() : getPlan());
  });

  const install = async () => {
    await run("plan-failed", async () => {
      const result = await call<RunResult>("/run", {
        method: "POST",
        body: JSON.stringify({
          plan: plan!.id,
          origin: given.origin === true,
          rights: true,
          publisher: given.publisher === true,
        }),
      });
      const bad = result.packages.find((p) => !p.ok);
      if (bad) throw new Error(bad.message ?? bad.name);
      setInstalled(true);
      setStep("setup");
      await view.reload();
      onChange?.();
      await prepare();
    });
  };

  const test = async (now: Made, settings: PackageSettings) => {
    setStep("test");
    setBusy(true);
    setCheck(null);
    setVerdict(null);
    let result: ConnectionCheck;
    try {
      result = await call<ConnectionCheck>(
        settingsPath(pkg.id, now.instance).replace(/\/settings$/u, "/check"),
        { method: "POST" },
      );
    } catch (e) {
      // 404: the app runs no packages, so nothing can be tested.
      const none = e instanceof PackageRequestError && e.status === 404;
      result = { ok: false, ms: 0, tool: none ? null : "", error: (e as Error).message };
    }
    setCheck(result);
    if (result.ok || result.tool === null) await keep();
    else setVerdict(judgeTest(result, settings));
    setBusy(false);
  };

  const keep = async () => {
    setKept(true);
    setStep("done");
    await connections.reload();
    onChange?.();
  };

  const onSaved = async (settings: PackageSettings) => {
    setSaved(settings);
    setNameProblem(null);
    let now = made!;
    const wanted = name.trim();
    if (wanted && wanted !== now.name) {
      try {
        await call(`/item/${encodeURIComponent(pkg.id)}/instances/${now.id}`, {
          method: "PATCH",
          body: JSON.stringify({ name: wanted }),
        });
      } catch (e) {
        setNameProblem((e as Error).message);
        return;
      }
      now = { ...now, name: wanted };
      setMade(now);
    }
    await test(now, settings);
  };

  const close = async () => {
    if (made && !kept) {
      const base = `/item/${encodeURIComponent(pkg.id)}`;
      await call(`${base}/instances/${made.id}`, { method: "DELETE" })
        // The only connection of a package that works without settings stays: it is emptied instead.
        .catch(() => call(settingsPath(pkg.id, made.instance), { method: "DELETE" }))
        .catch(() => undefined);
      void connections.reload();
      onChange?.();
    }
    onClose();
  };

  const onBusy = useCallback((b: boolean) => setBusy(b), []);
  const labelOf = (key: string) => {
    const f = saved?.fields.find((x) => x.key === key);
    return (language.startsWith("de") && f?.nameDe ? f.nameDe : f?.name) ?? key;
  };
  const marks: Record<string, string> = {};
  for (const key of verdict?.fields ?? []) marks[key] = w(`mark.${verdict!.mark}`);
  const list = (verdict?.fields ?? []).map(labelOf).join(", ");

  const back = (to: Step) => () => {
    setProblem(null);
    setStep(to);
  };
  const current = step === "done" ? "" : step;
  const at = step === "done" ? STEPS.length : STEPS.indexOf(step);
  const bar = (
    <StepBar
      current={current}
      steps={STEPS.map((id, i) => ({
        id,
        label: w(`step.${id}`),
        done: i < at || (id === "install" && installed),
        ...(i < at && !busy && id !== "test" ? { onOpen: back(id) } : {}),
      }))}
      texts={{
        stepBar: (nr, of, label) =>
          nr ? w("step.bar", { step: nr, of, name: label }) : w("finish"),
        goTo: (label) => w("step.go", { name: label }),
        why: (label) => label,
      }}
    />
  );

  const title =
    step !== "done"
      ? w("title", { package: pkg.name })
      : w(check?.ok ? "title.done" : "title.kept", { package: pkg.name });
  const what =
    step === "install"
      ? installed
        ? w("installed")
        : found
          ? w("found", { address: found })
          : w("missing")
      : step === "setup"
        ? w(values && Object.keys(values).length ? "filled" : "fill")
        : w(verdict ? "failed" : "testing");
  const intro =
    step === "done"
      ? w(check?.ok ? "intro.done" : check?.tool === null ? "intro.untested" : "intro.kept")
      : w("intro", { step: at + 1, what });

  let body: ReactNode;
  if (step === "install") {
    const agreed = !!plan && confirmationsOf(plan).every((k) => given[k] === true);
    body = (
      <>
        {installed ? (
          <Notice tone="good">{w("is-installed", { package: pkg.name })}</Notice>
        ) : plan ? (
          <>
            {plan.problems.map((p) => (
              <Notice key={p} tone="bad">
                {p}
              </Notice>
            ))}
            <PlanConfirmations plan={plan} texts={texts} given={given} onGive={setGiven} />
            {plan.items.map((i) => (
              <PlanItem key={i.id} item={i} texts={texts} />
            ))}
          </>
        ) : (
          !problem && <p role="status">{w("planning")}</p>
        )}
        <StepActions
          hint={
            plan && !installed && !plan.problems.length && !agreed
              ? t("workbench.packages.preview.tick-first")
              : undefined
          }
        >
          <Button disabled={busy && !!plan} onClick={() => void close()}>
            {t("workbench.packages.cancel")}
          </Button>
          {installed ? (
            <Button
              kind="primary"
              onClick={() => {
                setStep("setup");
                if (!made) void prepare();
              }}
            >
              {w("continue")}
            </Button>
          ) : (
            <Button
              kind="primary"
              busy={busy && !!plan}
              busyText={t("workbench.packages.running")}
              disabled={!plan || plan.problems.length > 0 || !agreed}
              onClick={() => void install()}
            >
              {w("install")}
            </Button>
          )}
        </StepActions>
      </>
    );
  } else if (step === "setup") {
    const guide = setUpGuide(item?.readme ?? null, language);
    body = (
      <>
        {!made && !problem && <p role="status">{w("preparing")}</p>}
        {made && (
          <>
            <div className="ba-pk-settings">
              <div className="ba-pk-settings__field">
                <label htmlFor={nameId} className="ba-pk-settings__label">
                  {t("workbench.connections.name")}
                </label>
                <input
                  id={nameId}
                  form={formId}
                  value={name}
                  maxLength={80}
                  required
                  {...(nameProblem
                    ? { "aria-invalid": true, "aria-describedby": `${nameId}-error` }
                    : {})}
                  onChange={(e) => {
                    setNameProblem(null);
                    setName(e.currentTarget.value);
                  }}
                />
                {nameProblem && (
                  <small id={`${nameId}-error`} className="ba-pk-bad">
                    {nameProblem}
                  </small>
                )}
              </div>
            </div>
            <PackageSettingsTab
              view={view}
              texts={texts}
              id={pkg.id}
              instance={made.instance}
              draft={draft}
              setDraft={setDraft}
              bare
              flow={{
                formId,
                marks,
                onSaved: (s) => void onSaved(s),
                onBusy,
                onReady: setReady,
              }}
            />
          </>
        )}
        {guide && (
          <div>
            <Disclosure open={help} onToggle={() => setHelp(!help)} controls={helpId}>
              {w("help")}
            </Disclosure>
            {help && (
              <div id={helpId}>
                <Markdown source={guide} headingLevel={3} withoutTitle className="ba-pk-doc" />
              </div>
            )}
          </div>
        )}
        <StepActions>
          <Button disabled={busy} onClick={back("install")}>
            {w("back")}
          </Button>
          <Button
            kind="primary"
            type="submit"
            form={formId}
            busy={busy && !!made}
            disabled={!made || !ready || !name.trim()}
          >
            {w("test")}
          </Button>
        </StepActions>
      </>
    );
  } else if (step === "test") {
    body = (
      <>
        <DialogSteps>
          {!verdict && (
            <DialogStep state="running" title={w("trying", { package: pkg.name })}>
              {addressOf(saved)}
            </DialogStep>
          )}
          {verdict?.reached && (
            <DialogStep state="done" title={w("reached")}>
              {verdict.reached}
            </DialogStep>
          )}
          {verdict && (
            <DialogStep state="failed" title={w(verdict.kind)}>
              {verdict.kind === "signin" && verdict.fields.length > 0
                ? w(`signin.${verdict.mark}`, { package: pkg.name, fields: list })
                : verdict.kind === "silent"
                  ? w("silent.why", { error: check?.error ?? "–" })
                  : check?.error}
            </DialogStep>
          )}
        </DialogSteps>
        <StepActions hint={verdict && !kept ? w("keep.hint") : undefined}>
          <Button disabled={busy} onClick={back("setup")}>
            {w("back")}
          </Button>
          {verdict && (
            <Button disabled={busy} onClick={() => void keep()}>
              {w("keep")}
            </Button>
          )}
          <Button
            kind="primary"
            busy={busy}
            busyText={w("testing-now")}
            onClick={() => void test(made!, saved!)}
          >
            {w("again")}
          </Button>
        </StepActions>
      </>
    );
  } else {
    const instance = connections.answer?.packages
      .find((p) => p.id === pkg.id)
      ?.instances.find((i) => i.id === made!.id);
    body = (
      <>
        {check?.ok && (
          <Notice tone="good">{w("answered", { package: pkg.name, ms: check.ms })}</Notice>
        )}
        <section className="ba-pk-item" aria-label={made!.name}>
          <h2 className="ba-pk-item__title">
            {made!.name} <ConnectionMark state={instance?.state} texts={texts} />
          </h2>
          <Facts
            framed={false}
            rows={[
              { label: w("address"), value: addressOf(saved) },
              { label: t("workbench.connections.package"), value: pkg.name },
            ]}
          />
          <p className="ba-pk__quiet">{w("where")}</p>
        </section>
        <StepActions>
          <Button onClick={back("setup")}>{w("back")}</Button>
          <Button
            onClick={() => {
              onOpen(connectionEntry(pkg.id, made!.id));
              onClose();
            }}
          >
            {w("open")}
          </Button>
          <Button kind="primary" onClick={next ? next.onNext : onClose}>
            {next ? next.label : w("finish")}
          </Button>
        </StepActions>
      </>
    );
  }

  return (
    <Dialog
      title={title}
      intro={<span role="status">{intro}</span>}
      texts={language.startsWith("de") ? DIALOG_TEXTS_DE : DIALOG_TEXTS_EN}
      onClose={busy ? undefined : () => void close()}
    >
      <div className="ba-pk-wizard">
        {bar}
        <div ref={start} tabIndex={-1} className="ba-pk-wizard__step">
          {problem && <Notice tone="bad">{problem}</Notice>}
          {body}
        </div>
      </div>
    </Dialog>
  );
}

/** The first address in the settings, without a user or password in it. */
function addressOf(settings: PackageSettings | null): string {
  const field = settings?.fields.find((f) => f.type === "address" && settings.values[f.key]);
  return (field && hostOf(settings!.values[field.key])) ?? "";
}
