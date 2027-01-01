import { DIALOG_TEXTS_DE, DIALOG_TEXTS_EN, Dialog } from "@basis-app/ui";
import { ReportProblem, type ReportProblemProps } from "./ReportPage.js";

/** What was typed but not sent, until the page is loaded again: closing the window loses nothing. */
let draft = "";

/**
 * "Report an error" as a window over the page where it happened, opened from the menu under the person's
 * name (`report` of the app bar's `account`). The reports arrive in the area "Reported errors" of the
 * Workbench (`errorsArea`); one without the other makes no sense. Needs `@basis-app/ui/dialog.css` and
 * `@basis-app/workbench/report.css`.
 */
export function ReportDialog({
  onClose,
  ...report
}: Omit<ReportProblemProps, "inDialog" | "draft" | "onDraft" | "help" | "narrow"> & {
  readonly onClose: () => void;
}) {
  const { texts } = report;
  return (
    <Dialog
      title={texts.t("workbench.report.title")}
      intro={texts.t("workbench.report.lead")}
      onClose={onClose}
      texts={texts.language.startsWith("de") ? DIALOG_TEXTS_DE : DIALOG_TEXTS_EN}
    >
      <ReportProblem
        {...report}
        inDialog
        draft={draft}
        onDraft={(text) => {
          draft = text;
        }}
      />
    </Dialog>
  );
}
