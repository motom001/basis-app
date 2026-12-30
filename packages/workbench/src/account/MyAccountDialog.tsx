import { DIALOG_TEXTS_DE, DIALOG_TEXTS_EN, Dialog } from "@basis-app/ui";
import { MyAccount, type MyAccountProps } from "./MyAccount.js";

/**
 * "My account" as every app of the family shows it (#574): a large window over the page the person was
 * on, after Ablago's KontoFenster (motom001/dms #2198). The page stays blurred below it. X and Esc close
 * it (`onClose` leads back to the page below, see `usePageBelow`).
 *
 * Groups and items keep addresses of their own (`hrefOf`, `onSection`), so each step is an entry in the
 * history: the back button goes one step back and closes the window once it reaches the page below.
 * Needs `@basis-app/ui/dialog.css` and `@basis-app/workbench/account.css`.
 */
export function MyAccountDialog({
  onClose,
  ...account
}: Omit<MyAccountProps, "back" | "inDialog"> & { readonly onClose: () => void }) {
  const { texts } = account;
  return (
    <Dialog
      title={texts.t("workbench.account.title")}
      size="large"
      className="ba-acc-dialog"
      history={false}
      onClose={onClose}
      texts={texts.language.startsWith("de") ? DIALOG_TEXTS_DE : DIALOG_TEXTS_EN}
    >
      <MyAccount {...account} inDialog />
    </Dialog>
  );
}
