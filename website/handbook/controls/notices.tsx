import { Notice } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Notices({ say }: { readonly say: Say }) {
  return (
    <>
      <Notice tone="good">{say("Die Sicherung ist fertig.", "The backup is done.")}</Notice>
      <Notice tone="info">
        {say("Heute Nacht kommt eine neue Version.", "A new version arrives tonight.")}
      </Notice>
      <Notice tone="warn">
        {say("Der Speicher ist zu 90 % voll.", "The storage is 90% full.")}
      </Notice>
      <Notice tone="bad">
        {say("Die letzte Sicherung ist fehlgeschlagen.", "The last backup failed.")}
      </Notice>
    </>
  );
}
