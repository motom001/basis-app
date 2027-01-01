import { useState } from "react";
import {
  Button,
  ButtonRow,
  ListHead,
  RELOAD_BUTTON_TEXTS_DE,
  RELOAD_BUTTON_TEXTS_EN,
  ReloadButton,
} from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Reload({ say }: { readonly say: Say }) {
  const [count, setCount] = useState(12);
  const texts = say(RELOAD_BUTTON_TEXTS_DE, RELOAD_BUTTON_TEXTS_EN);
  const load = async () => {
    await new Promise((done) => setTimeout(done, 1500));
    setCount(count + 1);
  };
  return (
    <>
      <ReloadButton short={false} onReload={load} texts={texts} />
      <div style={{ maxWidth: 320, marginTop: 20 }}>
        <ListHead
          title={say("Rechnungen", "Invoices")}
          action={
            <ButtonRow>
              <Button kind="create" small>
                {say("+ Mappe", "+ Folder")}
              </Button>
              <ReloadButton onReload={load} texts={texts} />
            </ButtonRow>
          }
          lead={say(`${count} Mappen`, `${count} folders`)}
        />
        <ListHead
          title={say("Verträge", "Contracts")}
          action={<ReloadButton onReload={load} texts={texts} />}
        />
      </div>
    </>
  );
}
