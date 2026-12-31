import { Icon, SideNav } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Views({ say }: { readonly say: Say }) {
  return (
    <SideNav
      current="rooms"
      groups={[
        {
          items: [
            {
              id: "start",
              label: say("Start", "Start"),
              href: "#example-side-nav",
              icon: <Icon name="house" />,
            },
          ],
        },
        {
          title: say("Haus", "House"),
          items: [
            {
              id: "rooms",
              label: say("Räume", "Rooms"),
              href: "#example-side-nav",
              icon: <Icon name="door-open" />,
              count: 8,
            },
            {
              id: "tasks",
              label: say("Aufgaben", "Tasks"),
              href: "#example-side-nav",
              icon: <Icon name="check" />,
              count: 3,
              countKind: "waiting",
              countLabel: say("3 warten auf dich", "3 wait for you"),
            },
          ],
        },
      ]}
      texts={{
        label: say("Ansichten", "Views"),
        search: say("Ansicht suchen …", "Search views …"),
        nothing: say("Keine Ansicht passt.", "No view fits."),
      }}
    />
  );
}
