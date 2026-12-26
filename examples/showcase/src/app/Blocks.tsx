/**
 * The building blocks of `@basis-app/ui` on one page (#166), plus the status banners, the error
 * reporter and tours, each with something to try.
 */
import { useState } from "react";
import {
  ACTION_BUTTON_TEXTS_DE,
  ACTION_BUTTON_TEXTS_EN,
  ActionButton,
  Button,
  ButtonRow,
  Card,
  Count,
  CountPending,
  DIALOG_TEXTS_DE,
  DIALOG_TEXTS_EN,
  Dialog,
  DialogStep,
  DialogSteps,
  Disclosure,
  Facts,
  Notice,
  PICKER_TEXTS_DE,
  PICKER_TEXTS_EN,
  Picker,
  SaveBar,
  SAVE_BAR_TEXTS_DE,
  SAVE_BAR_TEXTS_EN,
  SectionTitle,
  Tabs,
  TabPanel,
  Tag,
  useDraft,
  type PickerGroup,
  type PickerItem,
  type Reachability,
} from "@basis-app/ui";
import { PageHead, anchor, useWorkbench, type Discover, type Texts } from "@basis-app/workbench";
import { CardsDemo } from "./Cards.js";

/** The server's side of the status banners, played from this page. */
export interface StatusPlay {
  down(): void;
  up(): void;
  newVersion(): void;
  /** "Reload page" after a new version: back to the version the page has. */
  reload(): void;
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

const HOUSE = "basis-app-showcase:showcase.house";

export function BuildingBlocks({
  texts,
  status,
  reachability,
  discover,
  toursHref,
  setupHref,
}: {
  readonly texts: Texts;
  readonly status: StatusPlay;
  readonly reachability: Reachability;
  readonly discover: Discover;
  readonly toursHref: string;
  readonly setupHref: string;
}) {
  const t = texts.t;
  const { narrow } = useWorkbench();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState(true);
  const [tab, setTab] = useState<"rooms" | "devices" | "history">("rooms");
  const [row, setRow] = useState(false);
  const de = texts.language.startsWith("de");

  return (
    <div className="showcase-blocks">
      <PageHead title={t("showcase.blocks.title")} narrow={narrow} texts={texts}>
        {t("showcase.blocks.lead")}
      </PageHead>

      <section>
        <SectionTitle>{t("showcase.blocks.buttons")}</SectionTitle>
        <ButtonRow>
          <Button kind="primary">{t("showcase.blocks.primary")}</Button>
          <Button>{t("showcase.blocks.normal")}</Button>
          <Button kind="link">{t("showcase.blocks.quiet")}</Button>
          <Button kind="danger">{t("showcase.blocks.danger")}</Button>
          <Button
            kind="create"
            busy={busy}
            busyText={t("showcase.blocks.busy")}
            onClick={() => {
              setBusy(true);
              setTimeout(() => setBusy(false), 1500);
            }}
          >
            {t("showcase.blocks.try-busy")}
          </Button>
        </ButtonRow>
      </section>

      <section>
        <SectionTitle>{t("showcase.blocks.actions")}</SectionTitle>
        <ButtonRow>
          <ActionButton
            kind="primary"
            texts={de ? ACTION_BUTTON_TEXTS_DE : ACTION_BUTTON_TEXTS_EN}
            onClick={async () => {
              await wait(1200);
              return { tone: "good", text: t("showcase.blocks.actions.good") };
            }}
          >
            {t("showcase.blocks.actions.check")}
          </ActionButton>
          <ActionButton
            texts={de ? ACTION_BUTTON_TEXTS_DE : ACTION_BUTTON_TEXTS_EN}
            onClick={async () => {
              await wait(1200);
              throw new Error(t("showcase.blocks.actions.error"));
            }}
          >
            {t("showcase.blocks.actions.connect")}
          </ActionButton>
          <ActionButton
            texts={de ? ACTION_BUTTON_TEXTS_DE : ACTION_BUTTON_TEXTS_EN}
            locked={{
              reason: t("showcase.blocks.actions.reason"),
              entries: [t("showcase.blocks.actions.entry1"), t("showcase.blocks.actions.entry2")],
              instead: <ActionButton small>{t("showcase.blocks.actions.instead")}</ActionButton>,
            }}
          >
            {t("showcase.blocks.actions.remove")}
          </ActionButton>
          <ActionButton locked>{t("showcase.blocks.actions.nothing")}</ActionButton>
        </ButtonRow>
      </section>

      <section>
        <SectionTitle>{t("showcase.blocks.notices")}</SectionTitle>
        <Notice tone="good">{t("showcase.blocks.notice.good")}</Notice>
        <Notice tone="info">{t("showcase.blocks.notice.info")}</Notice>
        <Notice tone="warn">{t("showcase.blocks.notice.warn")}</Notice>
        <Notice tone="bad">{t("showcase.blocks.notice.bad")}</Notice>
      </section>

      <section>
        <SectionTitle>{t("showcase.blocks.tags")}</SectionTitle>
        <p className="showcase-row">
          <Tag tone="good" dot>
            online
          </Tag>
          <Tag tone="warn">beta</Tag>
          <Tag tone="bad">offline</Tag>
          <Tag tone="info">{t("showcase.blocks.new")}</Tag>
          <Tag>v1.4.0</Tag>
          {chosen && (
            <Tag onRemove={() => setChosen(false)} removeLabel={t("showcase.blocks.remove-room")}>
              {t("showcase.blocks.room")}
            </Tag>
          )}
          <span>
            <Count value={12} />
          </span>
          <span>
            <Count value={3} kind="waiting" />
          </span>
          <span>
            <Count value={1} kind="warning" />
          </span>
          <span>
            <CountPending label={t("showcase.blocks.counting")} />
          </span>
        </p>
      </section>

      <section>
        <SectionTitle>{t("showcase.blocks.facts")}</SectionTitle>
        <Card>
          <Facts
            rows={[
              {
                label: t("showcase.blocks.facts.house"),
                value: localStorage.getItem(HOUSE) ?? "Demo house",
              },
              { label: t("showcase.blocks.facts.rooms"), value: 5 },
              {
                label: t("showcase.blocks.facts.since"),
                value: new Date(Date.UTC(2026, 0, 15)).toLocaleDateString(texts.language),
              },
            ]}
          />
          <Disclosure open={open} onToggle={() => setOpen(!open)} controls="showcase-details">
            {t("showcase.blocks.disclosure")}
          </Disclosure>
          {open && <p id="showcase-details">{t("showcase.blocks.disclosure.body")}</p>}
          <Disclosure
            shape="row"
            open={row}
            onToggle={() => setRow(!row)}
            controls="showcase-row-details"
          >
            {t("showcase.blocks.disclosure.row")}
          </Disclosure>
          {row && <p id="showcase-row-details">{t("showcase.blocks.disclosure.body")}</p>}
        </Card>
      </section>

      <section>
        <SectionTitle>{t("showcase.blocks.tabs")}</SectionTitle>
        <Tabs
          id="showcase-tabs"
          label={t("showcase.blocks.tabs")}
          value={tab}
          onChange={setTab}
          choices={[
            { value: "rooms", label: t("showcase.blocks.tabs.rooms"), count: 5 },
            { value: "devices", label: t("showcase.blocks.tabs.devices"), count: 12 },
            {
              value: "history",
              label: t("showcase.blocks.tabs.history"),
              errors: 2,
              errorLabel: t("showcase.blocks.tabs.errors"),
            },
          ]}
        />
        <TabPanel id="showcase-tabs" value={tab}>
          {t(`showcase.blocks.tabs.${tab}`)}
        </TabPanel>
      </section>

      <section {...anchor("blocks.dialog")}>
        <SectionTitle>{t("showcase.blocks.dialog")}</SectionTitle>
        <p className="showcase-quiet">{t("showcase.blocks.dialog.lead")}</p>
        <UpdateAll texts={texts} de={de} />
      </section>

      <section {...anchor("blocks.setup")}>
        <SectionTitle>{t("showcase.blocks.setup")}</SectionTitle>
        <p className="showcase-quiet">{t("showcase.blocks.setup.lead")}</p>
        <ButtonRow>
          <a className="ba-button ba-button--secondary" href={setupHref}>
            {t("showcase.blocks.setup.open")}
          </a>
        </ButtonRow>
      </section>

      <section {...anchor("blocks.save")}>
        <SectionTitle>{t("showcase.blocks.save")}</SectionTitle>
        <p className="showcase-quiet">{t("showcase.blocks.save.lead")}</p>
        <HouseName texts={texts} de={de} />
      </section>

      <section {...anchor("blocks.status")}>
        <SectionTitle>{t("showcase.blocks.status")}</SectionTitle>
        <p className="showcase-quiet">{t("showcase.blocks.status.lead")}</p>
        <ButtonRow>
          <Button
            onClick={() => {
              status.down();
              void reachability.check();
            }}
          >
            {t("showcase.blocks.status.down")}
          </Button>
          <Button
            onClick={() => {
              status.up();
              void reachability.check();
            }}
          >
            {t("showcase.blocks.status.up")}
          </Button>
          <Button
            onClick={() => {
              status.newVersion();
              void reachability.check();
            }}
          >
            {t("showcase.blocks.status.version")}
          </Button>
        </ButtonRow>
      </section>

      <section>
        <SectionTitle>{t("showcase.blocks.errors")}</SectionTitle>
        <p className="showcase-quiet">{t("showcase.blocks.errors.lead")}</p>
        <Button
          kind="danger"
          onClick={() => {
            // Thrown outside React, like a bug in a click handler: the reporter catches it.
            setTimeout(() => {
              throw new TypeError("Showcase test error: rooms is undefined");
            });
          }}
        >
          {t("showcase.blocks.errors.throw")}
        </Button>
      </section>

      <section>
        <SectionTitle>{t("showcase.blocks.picker")}</SectionTitle>
        <p className="showcase-quiet">{t("showcase.blocks.picker.lead")}</p>
        <PickerDemo t={t} de={de} />
      </section>

      <section>
        <SectionTitle>{t("showcase.blocks.cards")}</SectionTitle>
        <p className="showcase-quiet">{t("showcase.blocks.cards.lead")}</p>
        <CardsDemo key={texts.language} t={t} de={de} />
      </section>

      <section>
        <SectionTitle>{t("showcase.blocks.tips")}</SectionTitle>
        <p className="showcase-quiet">{t("showcase.blocks.tips.lead")}</p>
        <ButtonRow>
          <Button kind="primary" onClick={() => discover.start("first_look")}>
            {t("showcase.blocks.tips.start")}
          </Button>
          <a className="ba-button ba-button--secondary" href={toursHref}>
            {t("showcase.blocks.tips.all")}
          </a>
        </ButtonRow>
      </section>
    </div>
  );
}

function HouseName({ texts, de }: { readonly texts: Texts; readonly de: boolean }) {
  const t = texts.t;
  const [saved, setSaved] = useState(() => localStorage.getItem(HOUSE) ?? "Demo house");
  const [name, setName] = useState(saved);
  const [done, setDone] = useState(false);
  const draft = useDraft(saved, name, { reset: () => setName(saved) });
  return (
    <form
      className="showcase-form"
      onSubmit={(event) => {
        event.preventDefault();
        localStorage.setItem(HOUSE, name);
        setSaved(name);
        setDone(true);
      }}
    >
      <label className="showcase-field">
        <span>{t("showcase.blocks.save.name")}</span>
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setDone(false);
          }}
        />
      </label>
      {done && <Notice tone="good">{t("showcase.blocks.save.saved")}</Notice>}
      <SaveBar
        draft={draft}
        texts={de ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN}
        invalid={!name.trim()}
      />
    </form>
  );
}

/** The dialog with steps, as "Update all" uses it (#413). */
function UpdateAll({ texts, de }: { readonly texts: Texts; readonly de: boolean }) {
  const t = texts.t;
  const [open, setOpen] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Button kind="primary" onClick={() => setOpen(true)}>
        {t("showcase.blocks.dialog.open")}
      </Button>
      {open && (
        <Dialog
          title={t("showcase.blocks.dialog.title")}
          intro={t("showcase.blocks.dialog.intro")}
          texts={de ? DIALOG_TEXTS_DE : DIALOG_TEXTS_EN}
          onClose={close}
          hint={t(agreed ? "showcase.blocks.dialog.hint.yes" : "showcase.blocks.dialog.hint.no")}
          actions={
            <>
              <Button onClick={close}>{t("showcase.blocks.dialog.cancel")}</Button>
              <Button kind="primary" onClick={close}>
                {t(agreed ? "showcase.blocks.dialog.all" : "showcase.blocks.dialog.some")}
              </Button>
            </>
          }
        >
          <DialogSteps>
            <DialogStep state="done" title={t("showcase.blocks.dialog.quiet")}>
              {t("showcase.blocks.dialog.quiet.more")}
            </DialogStep>
            <DialogStep state="ask" nr={1} title={t("showcase.blocks.dialog.ask")}>
              <p>{t("showcase.blocks.dialog.ask.more")}</p>
              <label className="showcase-row">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                />
                {t("showcase.blocks.dialog.agree")}
              </label>
            </DialogStep>
          </DialogSteps>
        </Dialog>
      )}
    </>
  );
}

/** The picker (#414) twice: a view for the start page (inline, symbols, indented) and a company with "+ Create …". */
function PickerDemo({ t, de }: { readonly t: Texts["t"]; readonly de: boolean }) {
  const base = de ? PICKER_TEXTS_DE : PICKER_TEXTS_EN;
  const [view, setView] = useState("rooms");
  const [companies, setCompanies] = useState<readonly PickerItem[]>(() => [
    { id: "c1", label: t("showcase.blocks.picker.c1"), hint: t("showcase.blocks.picker.heating") },
    { id: "c2", label: t("showcase.blocks.picker.c2"), hint: t("showcase.blocks.picker.windows") },
    { id: "c3", label: t("showcase.blocks.picker.c3"), hint: t("showcase.blocks.picker.heating") },
  ]);
  const [company, setCompany] = useState<string>();
  const views: PickerGroup[] = [
    {
      title: t("showcase.blocks.picker.house"),
      items: [
        { id: "rooms", label: t("showcase.blocks.picker.rooms"), icon: "▦" },
        { id: "ground", label: t("showcase.blocks.picker.ground"), icon: "▭", depth: 1 },
        { id: "upper", label: t("showcase.blocks.picker.upper"), icon: "▭", depth: 1 },
        { id: "devices", label: t("showcase.blocks.picker.devices"), icon: "◉" },
      ],
    },
    {
      title: t("showcase.blocks.picker.lists"),
      items: [
        { id: "tasks", label: t("showcase.blocks.picker.tasks"), icon: "✓" },
        {
          id: "dates",
          label: t("showcase.blocks.picker.dates"),
          icon: "◷",
          keywords: ["calendar", "Kalender"],
        },
      ],
    },
  ];
  const chosen = companies.find((item) => item.id === company);
  return (
    <div className="showcase-picker">
      <div>
        <p className="showcase-quiet">{t("showcase.blocks.picker.view")}</p>
        <Picker
          inline
          groups={views}
          value={view}
          onPick={(item) => setView(item.id)}
          texts={{ ...base, label: t("showcase.blocks.picker.view") }}
          {...(de ? { locale: "de" } : {})}
        />
      </div>
      <div>
        <p className="showcase-quiet">
          {t("showcase.blocks.picker.company")}: {chosen?.label ?? "–"}
        </p>
        <Picker
          groups={[{ title: t("showcase.blocks.picker.companies"), items: companies }]}
          suggestions={companies.slice(0, 1)}
          value={company}
          onPick={(item) => setCompany(item.id)}
          onCreate={(text) => {
            const id = `c${String(companies.length + 1)}`;
            setCompanies([
              ...companies,
              { id, label: text || t("showcase.blocks.picker.unnamed") },
            ]);
            setCompany(id);
          }}
          texts={{ ...base, label: t("showcase.blocks.picker.company") }}
          {...(de ? { locale: "de" } : {})}
        />
      </div>
    </div>
  );
}
