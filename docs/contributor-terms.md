# Contributor terms

**English** · [Deutsch](contributor-terms.de.md)

Whoever opens a pull request for a repository of the family for the first time confirms two well-known standards, once and with one sentence. There is no contract of our own.

- **[Apache License 2.0](../LICENSE):** your contribution is published under the same licence as the project. Section 5 of the licence says so, section 3 covers patents.
- **[Developer Certificate of Origin 1.1](https://developercertificate.org/) (DCO):** you have the right to submit it. The Linux kernel and many other projects use the same text.

## What it means for you

- **You keep your rights.** You may go on using your work anywhere else.
- **You confirm that you may.** The contribution is yours, or it comes from others under a licence that allows it and you say so. If your employer has rights to your work, you have their permission.
- **No duties afterwards.** You owe no support and give no warranty.
- **Once is enough.** It holds for all your contributions to every repository of the family that asks for it.

Nobody has to confirm anything for writing issues or comments. The maintainer and the bots Dependabot and GitHub Actions are left out.

## How it works

1. You open your first pull request. A comment asks you to confirm.
2. You answer in the pull request with exactly this sentence:

   ```text
   I submit my contributions under the Apache License 2.0 and certify the Developer Certificate of Origin 1.1.
   ```

   Or in German:

   ```text
   Ich stelle meine Beiträge unter die Apache License 2.0 und bestätige das Developer Certificate of Origin 1.1.
   ```

3. The check `CI / Gate` runs again and no longer waits for you.

Everybody whose commits are in the pull request confirms, each with a comment of their own. If a commit belongs to no GitHub account, add its e-mail address to your account and then comment `recheck`. A `Signed-off-by` line in the commits is not needed.

**What is stored:** your GitHub name and account number, the version of these terms (version 1.0), the date, the pull request and the link to your comment. It lies in public in the branch `contributor-terms` of the repository where you confirmed, and stays there for good as proof. Nothing else is needed, no address and no e-mail.
