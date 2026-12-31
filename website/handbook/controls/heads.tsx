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
      <p className="row">
        <Avatar name="Lena Muster" size={32} /> Lena Muster
      </p>
      <p className="row">
        <Avatar name="Noah Beispiel" size={32} /> Noah Beispiel
      </p>
      <ColumnHead
        over={say("Person", "Person")}
        title="Lena Muster"
        lead={say("Verwaltet Räume und Geräte.", "Manages rooms and devices.")}
      />
    </>
  );
}
