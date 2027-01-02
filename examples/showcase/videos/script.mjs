/** What happens in the videos of the showcase; titles, texts and steps stand in videos.json. */

/** The area of the Workbench, not the work area of the same name above. */
const rooms = (page) => page.locator('a[href$="/workbench/rooms"]').first();

/** Runs once for each language before the first video, without a recording. */
export async function prepare({ page, t }) {
  await page.goto("/signin");
  await page.getByLabel(t("E-Mail-Adresse", "E-mail address")).fill("demo@example.org");
  await page.getByLabel(t("Passwort", "Password")).fill("only-for-the-videos");
  await page.getByRole("button", { name: t("Anmelden", "Sign in"), exact: true }).click();
  await page.waitForURL("**/workbench/**");
  await rooms(page).waitFor();
}

export const films = {
  async "add-a-room"({ page, t, step, click, type, select, pause }) {
    await page.goto("/workbench");
    await rooms(page).waitFor();
    await step(1);
    await click(rooms(page));
    await step(2);
    await click(page.getByRole("link", { name: t("Raum hinzufügen", "Add room") }));
    await step(3);
    await type(page.getByLabel("Name", { exact: true }), t("Wintergarten", "Conservatory"));
    await select(page.getByLabel(t("Stockwerk", "Floor")), "ground");
    await step(4);
    await click(page.getByRole("button", { name: t(/anlegen$/u, /^create /iu) }));
    await page.getByRole("link", { name: t("Wintergarten", "Conservatory") }).waitFor();
    await pause(1500);
  },

  async "change-on-the-phone"({ page, t, step, click, type, pause }) {
    await page.goto("/workbench/rooms");
    const kitchen = page.getByRole("link", { name: t("Küche", "Kitchen") }).first();
    await kitchen.waitFor();
    await step(1);
    await click(kitchen);
    await step(2);
    await type(page.getByLabel(t("Wunschtemperatur", "Target temperature")), "22");
    await step(3);
    await click(page.getByRole("button", { name: t(/ speichern$/u, /^save /iu) }));
    await pause(1500);
  },
};
