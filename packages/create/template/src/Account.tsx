/** "My account", the same page as in every app of the family; what this server does not offer is hidden. */
import { useEffect, useRef, useState } from "react";
import {
  MyAccount,
  MyDesign,
  MyLanguage,
  type Router,
  type Texts,
  type useLanguage,
  type useLook,
} from "@basis-app/workbench";
import { repository, version } from "../package.json";
import { accountHref } from "../shared/account.ts";
import { APP, STORAGE_PREFIX } from "../shared/app.ts";

/** Needs routes of the server first: passkeys, API keys and apps connected over OAuth. */
const HIDDEN = ["passkeys", "keys", "apps"];

export function AccountPage({
  texts,
  router,
  person,
  look,
  language,
}: {
  readonly texts: Texts;
  readonly router: Router;
  readonly person: string;
  readonly look: ReturnType<typeof useLook>;
  readonly language: ReturnType<typeof useLanguage>;
}) {
  const { pathname } = router.useLocation();
  const [, , section, item] = pathname.split("/");
  // `MyAccount` reads the address once. The browser's back button opens it anew at the other address.
  const [opened, setOpened] = useState(0);
  const own = useRef(pathname);
  useEffect(() => {
    if (pathname === own.current) return;
    own.current = pathname;
    setOpened((n) => n + 1);
  }, [pathname]);

  return (
    <MyAccount
      key={opened}
      texts={texts}
      {...(section ? { section } : {})}
      {...(item ? { item } : {})}
      hrefOf={accountHref}
      onSection={(g, i) => {
        own.current = accountHref(g, i);
        router.go(own.current);
      }}
      hide={HIDDEN}
      back={{ href: "/workbench", label: texts.t("account.back") }}
      language={<MyLanguage look={language.look} choose={language.choose} texts={texts} />}
      display={<MyDesign look={look.look} choose={look.choose} texts={texts} />}
      person={person}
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
