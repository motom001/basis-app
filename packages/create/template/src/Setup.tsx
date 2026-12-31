/** The first start: language, your account, summary. More questions of the app's own: guide "The first start". */
import { FirstSetup } from "@basis-app/ui";
import { languageApi } from "@basis-app/workbench";
import { APP, STORAGE_PREFIX } from "../shared/app.ts";

export function Setup() {
  return (
    <>
      {/* The app's colour, as on the sign-in page. */}
      <link rel="stylesheet" href="/_basis/brand.css" />
      <FirstSetup
        brand={
          <>
            <img src="/logo.svg" alt="" width={32} height={32} />
            {APP.name}
          </>
        }
        storageKey={`${STORAGE_PREFIX}setup`}
        // Signed in from here on: the chosen language becomes the person's own.
        onDone={(language) => languageApi().choose(language)}
      />
    </>
  );
}
