import { describe, expect, it } from "vitest";
import { choiceOf, confirmation, languageOf } from "./confirmation.mjs";

const NOW = Date.parse("2027-01-20T06:00:00Z");
const ago = (days) => new Date(NOW - days * 86_400_000).toISOString();
const REPORTER = { id: 7, login: "reporter", type: "User" };
const ASKED = [{ name: "type:bug" }, { name: "confirmation:asked" }];
const GERMAN = [...ASKED, { name: "language:german" }];
const MERGE = { __typename: "PullRequest" };
const MARK = "<!-- basis-app-confirmation-reminder -->";
const issue = (more) => ({
  number: 5,
  state: "open",
  state_reason: null,
  user: REPORTER,
  author_association: "NONE",
  labels: ASKED,
  ...more,
});
const comment = (body, days = 1, more) => ({
  body,
  created_at: ago(days),
  user: REPORTER,
  author_association: "NONE",
  ...more,
});
const bot = (body, days) => comment(body, days, { user: { id: 1, type: "Bot" } });

/** Runs a command against a stand-in for GitHub and gives back what it wrote. */
async function run(
  command,
  { issues = [issue()], asked = 2, comments = [], closer = null, releases = [], locked } = {},
) {
  const written = [];
  const client = {
    async api(method, path, body) {
      if (path.startsWith("/releases")) return releases;
      if (method === "GET") return issues[0];
      if (path.startsWith(`/issues/${locked}/`)) throw new Error("locked");
      written.push([method, decodeURIComponent(path), body]);
    },
    async all(path) {
      if (path.includes("/events"))
        return [
          { event: "labeled", label: { name: "confirmation:asked" }, created_at: ago(asked) },
        ];
      return path.includes("/comments") ? comments : issues;
    },
    graphql: async () => ({
      repository: { issue: { timelineItems: { nodes: [{ closer, createdAt: ago(9) }] } } },
    }),
  };
  let error;
  await confirmation(client, "o/r", NOW)
    [command]("5")
    .catch((e) => (error = e.message));
  const isComment = ([, path]) => path.endsWith("/comments");
  return {
    error,
    text: written.find(isComment)?.[2].body,
    rest: written
      .filter((w) => !isComment(w))
      .map(([method, path, body]) =>
        [method, path, body && JSON.stringify(body)].filter(Boolean).join(" "),
      ),
  };
}
const CLOSED = [
  'PATCH /issues/5 {"state":"closed","state_reason":"completed"}',
  "DELETE /issues/5/labels/confirmation:asked",
];
const NOTHING = { error: undefined, text: undefined, rest: [] };

describe("the answer of the reporter", () => {
  it.each([
    ["1", 1],
    [" 2. ", 2],
    ["**3**\nStill empty.", 3],
    ["3️⃣", 3],
    ["Ja!", 1],
    ["No", 3],
    ["> 1 – Yes\n\n3", 3],
    ["1\r\nThanks", 1],
    ["1 week later it is broken again", null],
    ["1. Step: open", null],
    ["-1", null],
    ["12", null],
    ["Yes, but", null],
    ["constructor", null],
    ["", null],
    [null, null],
  ])("%j is %s", (text, choice) => expect(choiceOf(text)).toBe(choice));

  it.each([1, 2])("%s closes", async (n) => {
    const { text, rest } = await run("answer", { comments: [comment(String(n))] });
    expect(rest).toEqual(CLOSED);
    if (n === 2) expect(text).toContain("](https://github.com/o/r/issues/new/choose)");
  });

  it("3 goes back to Backlog, the last answer counts", async () => {
    const { rest } = await run("answer", { comments: [comment("1", 1.5), comment("3")] });
    expect(rest).toEqual([
      "DELETE /issues/5/labels/confirmation:asked",
      'PATCH /issues/5 {"status":"Backlog"}',
    ]);
  });

  it.each([
    ["free words", comment("Thanks, I will try")],
    ["somebody else", comment("1", 1, { user: { id: 8, type: "User" } })],
    ["before the question", comment("1", 3)],
  ])("%s changes nothing", async (_, c) =>
    expect(await run("answer", { comments: [c] })).toEqual(NOTHING),
  );

  it("counts only while the question is open", async () =>
    expect(
      await run("answer", { issues: [issue({ labels: [] })], comments: [comment("1")] }),
    ).toEqual(NOTHING));
});

describe("a closed issue", () => {
  const closed = { state: "closed", state_reason: "completed", labels: [] };

  it("opens again after a merge", async () => {
    const { rest } = await run("closed", { issues: [issue(closed)], closer: MERGE });
    expect(rest).toEqual([
      'PATCH /issues/5 {"state":"open"}',
      'POST /issues/5/labels {"labels":["confirmation:open"]}',
      'PATCH /issues/5 {"status":"In review"}',
    ]);
  });

  it("stays closed when closed by hand", async () => {
    const { rest } = await run("closed", { issues: [issue({ ...closed, labels: ASKED })] });
    expect(rest).toEqual(["DELETE /issues/5/labels/confirmation:asked"]);
  });

  it.each([
    { author_association: "OWNER" },
    { user: { id: 1, login: "x", type: "Bot" } },
    { state_reason: "not_planned" },
  ])("stays closed with %j", async (more) =>
    expect(await run("closed", { issues: [issue({ ...closed, ...more })], closer: MERGE })).toEqual(
      NOTHING,
    ),
  );
});

describe("the question", () => {
  it("is in the language of the label, otherwise in English", async () => {
    expect((await run("ask")).text).toContain("Did everything work?");
    expect((await run("ask", { issues: [issue({ labels: GERMAN })] })).text).toContain(
      "Hat alles geklappt?",
    );
    expect(languageOf(["language: german"])).toBe("de");
    expect(languageOf(["language:english"])).toBe("en");
  });

  it("does not go to the team", async () =>
    expect(await run("ask", { issues: [issue({ author_association: "OWNER" })] })).toEqual(
      NOTHING,
    ));

  it("names the first version after the merge whose notes name the issue", async () => {
    const release = (tag_name, days, body) => ({
      tag_name,
      published_at: ago(days),
      body,
      html_url: `https://example.org/${tag_name}`,
    });
    const releases = [
      release("v1.3.0", 1, "search (#5)"),
      release("v1.2.1", 5, "search (#5)"),
      release("v1.2.0", 6, "other (#55)"),
      release("v1.1.0", 12, "search (#5), first try"),
    ];
    const text = async (r) => (await run("ask", { closer: MERGE, releases: r })).text;
    expect(await text(releases)).toContain("[1.2.1](https://example.org/v1.2.1)");
    expect(await text([release("ui-v0.2.0", 1, "(#5)")])).toContain("[ui-v0.2.0](");
    expect(await text(releases.slice(2))).toContain("part of the new version");
  });
});

describe("the deadline", () => {
  const at = (asked, comments, more) => run("deadline", { asked, comments, ...more });

  it("reminds after 11 days", async () => {
    expect(await at(10.9)).toEqual(NOTHING);
    expect((await at(11)).text).toContain(MARK);
    expect(await at(12, [bot(MARK, 1)])).toEqual(NOTHING);
  });

  it("closes after 14 days, never without a reminder before", async () => {
    expect((await at(14, [bot(MARK, 3)])).rest).toEqual(CLOSED);
    expect(await at(20, [bot(MARK, 1)])).toEqual(NOTHING);
    expect((await at(20)).rest).toEqual([]);
  });

  it("stops at any answer", async () =>
    expect(await at(20, [bot(MARK, 5), comment("One moment")])).toEqual(NOTHING));

  it("goes on when one issue fails, and says so", async () => {
    const issues = [issue({ number: 4 }), issue()];
    const { error, rest } = await at(14, [bot(MARK, 3)], { issues, locked: 4 });
    expect(error).toBe("locked");
    expect(rest).toEqual(CLOSED);
  });
});
