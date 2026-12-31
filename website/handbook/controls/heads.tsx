import { Avatar, Button, ColumnHead, ListHead, SectionTitle } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Heads({ say }: { readonly say: Say }) {
  return (
    <>
      <ListHead
        title={say("Personen", "People")}
        action={<Button kind="create">{say("+ Person", "+ Person")}</Button>}
        lead={say("Wer sich anmelden darf.", "Who may sign in.")}
      />
      <SectionTitle>{say("Im Haus", "In the house")}</SectionTitle>
      <ul className="people">
        <li className="row">
          <Avatar name="Lena Muster" /> Lena Muster
        </li>
        <li className="row">
          <Avatar name="Noah Beispiel" /> Noah Beispiel
        </li>
      </ul>
      <ColumnHead
        over={say("Person", "Person")}
        title="Lena Muster"
        lead={say("Verwaltet Räume und Geräte.", "Manages rooms and devices.")}
      />
    </>
  );
}
