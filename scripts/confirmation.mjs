// Asks the person who reported an issue from outside whether it is solved (confirmation.yml):
//
//   closed    A merge closed the issue: open it again, In review, "confirmation:open".
//   ask       "confirmation:asked" was set: ask the reporter for 1, 2 or 3.
//   answer    The reporter wrote: 1 and 2 close the issue, 3 puts it back to Backlog.
//   deadline  Daily: remind after 11 days, close after 14.
//
// Comments are written by strangers: only whether their first line is one of the fixed answers is read.
// Everything else leaves the issue open for a human.
//
// Usage: GITHUB_TOKEN=… GITHUB_REPOSITORY=owner/repo [ISSUE=12] \
//   node scripts/confirmation.mjs closed|ask|answer|deadline
import { pathToFileURL } from "node:url";
import { fromEnv } from "./github.mjs";

const OPEN = "confirmation:open";
const ASKED = "confirmation:asked";
const REMINDED = "<!-- basis-app-confirmation-reminder -->";
const DAY = 86_400_000;
const REMIND = 11;
const CLOSE = 14;
/** Days between reminder and closing; a little under three, because the daily run does not start on the minute. */
const GAP = 2.9;
const TEAM = ["OWNER", "MEMBER", "COLLABORATOR"];

const CHOICES = {
  de: `- **1** – Ja, mein Problem ist gelöst.
- **2** – Ja, es ist gelöst, aber mir ist etwas Neues aufgefallen.
- **3** – Nein, es klappt noch nicht, oder es gibt Folgeprobleme.`,
  en: `- **1** – Yes, my problem is solved.
- **2** – Yes, it is solved, but I noticed something new.
- **3** – No, it does not work yet, or it caused other problems.`,
};

const TEXTS = {
  de: {
    ask: ({ name, version }) => `Hallo @${name},

es gibt gute Nachrichten: Die Änderung zu deiner Meldung ist fertig. ${
      version
        ? `Sie ist ab Version [${version.name}](${version.url}) dabei, und du kannst sie jetzt bei dir installieren. Unter dem Link siehst du, was sich geändert hat.`
        : "Sie steckt in der neuen Version, die du jetzt bei dir installieren kannst."
    }

Hat alles geklappt? Antworte hier einfach mit der passenden Zahl:

${CHOICES.de}

Bei 3 schreib bitte in die nächste Zeile, was passiert. Wenn wir ${CLOSE} Tage nichts hören, schließen wir das Issue.`,
    remind: ({ name }) => `Hallo @${name},

wir denken noch an deine Meldung und würden uns freuen, wenn du uns kurz sagst, ob alles geklappt hat. Dann können wir sie ganz abschließen. Eine Zahl genügt:

${CHOICES.de}

Hören wir nichts, schließen wir das Issue in drei Tagen.`,
    1: () => "Das freut uns, danke für die Rückmeldung. Damit ist das Issue erledigt.",
    2: ({ newIssue }) =>
      `Schön, dass es geklappt hat, und danke für die Rückmeldung. Dieses Issue ist damit erledigt. Für das Neue mach bitte [ein eigenes Issue auf](${newIssue}), dann geht es nicht unter.`,
    3: () =>
      "Danke, dass du Bescheid sagst. Das Issue bleibt offen, und wir sehen es uns noch einmal an. Falls noch nicht geschehen, beschreib bitte kurz, was jetzt passiert.",
    close: () =>
      "Wir haben nichts mehr gehört und schließen das Issue. Klappt es doch noch nicht, schreib einfach hier. Dann sehen wir es uns wieder an.",
    footer: "Diese Nachricht kommt automatisch.",
  },
  en: {
    ask: ({ name, version }) => `Hello @${name},

good news: the change for your report is ready. ${
      version
        ? `It is included from version [${version.name}](${version.url}) on, and you can install it now. The link shows what has changed.`
        : "It is part of the new version, which you can now install."
    }

Did everything work? Just reply here with the number that fits:

${CHOICES.en}

If it is 3, please write in the next line what happens. If we hear nothing for ${CLOSE} days, we will close the issue.`,
    remind: ({ name }) => `Hello @${name},

we still have your report in mind and would be glad if you told us briefly whether everything worked. Then we can close it for good. A number is enough:

${CHOICES.en}

If we hear nothing, we will close the issue in three days.`,
    1: () => "We are glad to hear that, thanks for letting us know. This issue is now done.",
    2: ({ newIssue }) =>
      `Great that it worked, and thanks for letting us know. This issue is now done. For the new topic, please [open an issue of its own](${newIssue}) so that it does not get lost.`,
    3: () =>
      "Thanks for letting us know. The issue stays open and we will take another look. If you have not done so yet, please describe briefly what happens now.",
    close: () =>
      "We have not heard back and are closing the issue. If it does not work after all, just write here and we will look at it again.",
    footer: "This message is automatic.",
  },
};

/** German with the label language:german (a space after the colon is fine), otherwise English. */
export const languageOf = (labels) =>
  labels.some((l) => /^language: ?german$/i.test(l)) ? "de" : "en";

/** 1, 2 or 3 if the first line of one's own holds nothing else ("yes" and "no" count too), otherwise null. */
export function choiceOf(text) {
  const line = (text ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith(">"));
  if (!line || /^-\d/.test(line)) return null;
  const word = line
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLowerCase();
  if (/^[123]$/.test(word)) return Number(word);
  return (
    new Map([
      ["ja", 1],
      ["yes", 1],
      ["nein", 3],
      ["no", 3],
    ]).get(word) ?? null
  );
}

/** Written by a person who does not belong to the repository (an issue or a comment). */
const fromOutside = (item) =>
  !item.pull_request && item.user?.type === "User" && !TEAM.includes(item.author_association);

/** The commands; `client` is that of github.mjs, so that the test can stand in for GitHub. */
export function confirmation({ api, all, graphql }, repo, now = Date.now()) {
  const log = (issue, what) => console.log(`#${issue.number}: ${what}`);
  const names = (issue) => issue.labels.map((l) => l.name);
  const patch = (issue, body) => api("PATCH", `/issues/${issue.number}`, body);
  const write = (issue, which, { mark, ...more } = {}) => {
    const t = TEXTS[languageOf(names(issue))];
    const text = t[which]({
      name: issue.user.login,
      newIssue: `https://github.com/${repo}/issues/new/choose`,
      ...more,
    });
    const body = [text, `<sub>${t.footer}</sub>`, mark].filter(Boolean).join("\n\n");
    return api("POST", `/issues/${issue.number}/comments`, { body });
  };
  const unlabel = async (issue, ...labels) => {
    for (const l of labels)
      if (names(issue).includes(l))
        await api("DELETE", `/issues/${issue.number}/labels/${encodeURIComponent(l)}`);
  };
  const close = async (issue, which) => {
    await write(issue, which);
    await patch(issue, { state: "closed", state_reason: "completed" });
    await unlabel(issue, OPEN, ASKED);
  };
  /** How the issue was closed, newest first. Only GraphQL names the closer; closed by hand it is null. */
  const closings = async (issue) => {
    const [owner, name] = repo.split("/");
    const data = await graphql(
      `
        query ($owner: String!, $name: String!, $number: Int!) {
          repository(owner: $owner, name: $name) {
            issue(number: $number) {
              timelineItems(last: 20, itemTypes: CLOSED_EVENT) {
                nodes {
                  ... on ClosedEvent {
                    createdAt
                    closer {
                      __typename
                    }
                  }
                }
              }
            }
          }
        }
      `,
      { owner, name, number: issue.number },
    );
    return data.repository.issue.timelineItems.nodes.reverse();
  };
  /** The first release after the merge whose notes name the issue, otherwise null. */
  const firstVersion = async (issue) => {
    const merge = (await closings(issue)).find((c) => c.closer);
    if (!merge) return null;
    const named = new RegExp(`#${issue.number}(?!\\d)`);
    const release = (await api("GET", "/releases?per_page=50"))
      .filter((r) => !r.draft && !r.prerelease && /\d+\.\d+\.\d+$/.test(r.tag_name))
      .filter((r) => r.published_at > merge.createdAt && named.test(r.body ?? ""))
      .sort((a, b) => a.published_at.localeCompare(b.published_at))[0];
    // v1.2.3 is the version of the app; a package keeps its name (ui-v1.2.3).
    return release
      ? { name: release.tag_name.replace(/^v(?=\d)/, ""), url: release.html_url }
      : null;
  };
  /** When the label was set last, and the comments since then. */
  const sinceAsked = async (issue) => {
    const since = (await all(`/issues/${issue.number}/events`))
      .filter((e) => e.event === "labeled" && e.label.name === ASKED)
      .map((e) => e.created_at)
      .sort()
      .at(-1);
    if (!since) throw new Error(`#${issue.number}: no event for ${ASKED}`);
    const comments = await all(`/issues/${issue.number}/comments?since=${since}`);
    return { since, comments: comments.filter((c) => c.created_at > since) };
  };
  const isAsked = (issue) =>
    issue.state === "open" && names(issue).includes(ASKED) && fromOutside(issue);

  const checkDeadline = async (issue) => {
    const { since, comments } = await sinceAsked(issue);
    // Any answer from outside stops the clock, also from others with the same problem: a human decides.
    if (comments.some(fromOutside)) {
      console.log(`::warning::#${issue.number}: answer since the question, please have a look.`);
      return;
    }
    const daysSince = (date) => (now - Date.parse(date)) / DAY;
    const reminder = comments.find((c) => c.user?.type === "Bot" && c.body?.includes(REMINDED));
    if (!reminder && daysSince(since) >= REMIND) {
      await write(issue, "remind", { mark: REMINDED });
      log(issue, "reminded");
    } else if (reminder && daysSince(since) >= CLOSE && daysSince(reminder.created_at) >= GAP) {
      await close(issue, "close");
      log(issue, "no answer, closed");
    } else log(issue, `asked on ${since}, still waiting`);
  };

  return {
    async closed(number) {
      const issue = await api("GET", `/issues/${number}`);
      if (issue.state !== "closed" || issue.state_reason !== "completed" || !fromOutside(issue))
        return log(issue, "not from outside, or not closed as done");
      if (!(await closings(issue))[0]?.closer) {
        await unlabel(issue, OPEN, ASKED);
        return log(issue, "closed by hand, stays closed");
      }
      await patch(issue, { state: "open" });
      await unlabel(issue, ASKED);
      await api("POST", `/issues/${issue.number}/labels`, { labels: [OPEN] });
      await patch(issue, { status: "In review" });
      log(issue, "merged, waits for the confirmation");
    },

    async ask(number) {
      const issue = await api("GET", `/issues/${number}`);
      if (!isAsked(issue)) return log(issue, "nothing to ask");
      await write(issue, "ask", { version: await firstVersion(issue) });
      await unlabel(issue, OPEN);
      log(issue, "reporter asked");
    },

    async answer(number) {
      const issue = await api("GET", `/issues/${number}`);
      if (!isAsked(issue)) return log(issue, "no question open");
      // All answers since the question: of two quick comments, one run can replace the other.
      const choice = (await sinceAsked(issue)).comments
        .filter((c) => c.user?.id === issue.user.id)
        .map((c) => choiceOf(c.body))
        .filter(Boolean)
        .at(-1);
      if (!choice) return log(issue, "answer in free words, please have a look");
      if (choice !== 3) {
        await close(issue, choice);
        return log(issue, "confirmed by the reporter, closed");
      }
      await write(issue, 3);
      await unlabel(issue, OPEN, ASKED);
      await patch(issue, { status: "Backlog" });
      log(issue, "not solved, back to Backlog");
    },

    async deadline() {
      const failed = [];
      for (const issue of await all(`/issues?state=open&labels=${encodeURIComponent(ASKED)}`)) {
        if (!isAsked(issue)) continue;
        // One issue that fails (a locked one, for example) does not hold up the others.
        await checkDeadline(issue).catch((error) => failed.push(error.message));
      }
      if (failed.length) throw new Error(failed.join("\n"));
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { repo, ...client } = fromEnv();
  const command = process.argv[2];
  const commands = confirmation(client, repo);
  if (!Object.hasOwn(commands, command)) throw new Error("closed, ask, answer or deadline?");
  if (command !== "deadline" && !process.env.ISSUE) throw new Error("ISSUE is needed");
  await commands[command](process.env.ISSUE);
}
