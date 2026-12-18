/**
 * The showcase's own tour, tips and anchor points (#166). A tour never points at an HTML id, only
 * at an anchor point the app registers (`anchor("rooms.list")` on the element). Pages carry the
 * path the site is served under, so the same tour works at "/" and at "/basis-app/".
 */
import type { Anchor } from "@basis-app/workbench";

const t = (en: string, de: string) => ({ en, de });

export function showcaseTours(base: string) {
  const rooms = `${base}workbench/rooms`;
  const blocks = `${base}workbench/blocks`;
  const anchors: Anchor[] = [
    { anchor: "showcase.bar", description: "The bar on top" },
    { anchor: "rooms.list", page: rooms, description: "The list of rooms" },
    { anchor: "rooms.add", page: rooms, description: "Add a room" },
    { anchor: "blocks.status", page: blocks, description: "The status banners" },
    { anchor: "blocks.dialog", page: blocks, description: "The dialog" },
    { anchor: "blocks.save", page: blocks, description: "The save bar" },
  ];
  const tours = [
    {
      key: "first_look",
      start: "manual",
      open: rooms,
      for: "admins",
      title: t("First look", "Erster Blick"),
      description: t(
        "The parts of an app built on basis-app, in three steps.",
        "Die Teile einer App auf basis-app, in drei Schritten.",
      ),
      end: t(
        "You find this tour again under Building blocks and Tours.",
        "Diesen Rundgang findest du unter Bausteine und Rundgänge wieder.",
      ),
      steps: [
        {
          key: "bar",
          title: t("Your own bar", "Deine eigene Leiste"),
          text: t(
            "The app decides what stands on top. Here: language, start again, source code and manual.",
            "Die App entscheidet, was oben steht. Hier: Sprache, neu beginnen, Quellcode und Handbuch.",
          ),
          target: "showcase.bar",
          place: t("At the top of the page.", "Ganz oben auf der Seite."),
        },
        {
          key: "list",
          title: t("Three columns", "Drei Spalten"),
          text: t(
            "Areas on the left, the list in the middle, the entry on the right. Drag the borders to resize the columns.",
            "Links die Bereiche, in der Mitte die Liste, rechts der Eintrag. Zieh an den Rändern, um die Spalten breiter oder schmaler zu machen.",
          ),
          target: "rooms.list",
          place: t("The middle column.", "Die mittlere Spalte."),
        },
        {
          key: "add",
          title: t("The app's own pages", "Die eigenen Seiten der App"),
          text: t(
            "Rooms are the app's own area. Add one: it is kept in this browser and shows in the log.",
            "Räume sind der eigene Bereich der App. Füge einen hinzu: Er bleibt in diesem Browser und steht im Protokoll.",
          ),
          target: "rooms.add",
          place: t("Above the list of rooms.", "Über der Liste der Räume."),
        },
      ],
    },
  ];
  const tips = [
    {
      key: "status_banners",
      text: t(
        "Play the server under Building blocks and see how the app tells people it cannot be reached.",
        "Spiel unter Bausteine den Server und sieh, wie die App sagt, dass sie nicht erreichbar ist.",
      ),
      target: "blocks.status",
      area: "blocks",
      for: "admins",
    },
    {
      key: "first_look",
      text: t("Take the tour “First look”.", "Mach den Rundgang „Erster Blick“."),
      tour: "first_look",
      area: "blocks",
      for: "admins",
    },
    {
      key: "save_bar",
      text: t(
        "Forms end with the save bar: change something and try to leave the page.",
        "Formulare enden mit der Speicherleiste: Ändere etwas und versuch, die Seite zu verlassen.",
      ),
      target: "blocks.save",
      area: "blocks",
      for: "admins",
    },
  ];
  return { anchors, tours, tips };
}
