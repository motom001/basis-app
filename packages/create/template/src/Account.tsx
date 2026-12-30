/** "My account", the same window as in every app of the family; what this server does not offer is hidden. */
import {
  MyAccountDialog,
  MyDesign,
  MyLanguage,
  type AccountAnswer,
  type Router,
  type Texts,
  type useLanguage,
  type useLook,
} from "@basis-app/workbench";
import { repository } from "../package.json";
import { accountHref } from "../shared/account.ts";
import { APP, STORAGE_PREFIX } from "../shared/app.ts";
import { version } from "./version.ts";

/** Needs routes of the server first (guide "server", OAuth and API keys); then take it out here. */
const HIDDEN = ["keys", "apps"];

export function AccountWindow({
  texts,
  router,
  below,
  onAccount,
  person,
  look,
  language,
}: {
  readonly texts: Texts;
  readonly router: Router;
  /** Address of the page below the window; closing leads back there. */
  readonly below: string;
  /** The account as loaded and after each change, for name and picture in the app bar. */
  readonly onAccount: (answer: AccountAnswer) => void;
  readonly person: string;
  readonly look: ReturnType<typeof useLook>;
  readonly language: ReturnType<typeof useLanguage>;
}) {
  const [, , section, item] = router.useLocation().pathname.split("/");
  return (
    <MyAccountDialog
      texts={texts}
      {...(section ? { section } : {})}
      {...(item ? { item } : {})}
      hrefOf={accountHref}
      onSection={(g, i) => router.go(accountHref(g, i))}
      onClose={() => router.go(below)}
      onAccount={onAccount}
      hide={HIDDEN}
      language={<MyLanguage look={language.look} choose={language.choose} texts={texts} />}
      display={<MyDesign look={look.look} choose={look.choose} texts={texts} />}
      person={person}
      columns={["work", "workbench", "account"]}
      storagePrefix={STORAGE_PREFIX}
      about={{
        name: APP.name,
        version,
        licence: "Apache-2.0",
        source: `https://github.com/${repository}`,
      }}
    />
  );
}
