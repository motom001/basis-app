import type { ReactNode } from "react";
import { DIALOG_TEXTS_EN, Dialog, type DialogTexts } from "../dialog/Dialog.js";
import { PICKER_TEXTS_EN, Picker, type PickerTexts } from "../picker/Picker.js";
import type { PickerGroup, PickerItem } from "../picker/rows.js";

/**
 * The catalogue behind "Add a card": the large window (`Dialog`) with the picker inside, so with
 * search, groups and what is used often on top. Needs `dialog.css` and `picker.css`.
 */
export function CardCatalog({
  title,
  intro,
  groups,
  suggestions,
  onPick,
  onClose,
  dialogTexts = DIALOG_TEXTS_EN,
  pickerTexts = PICKER_TEXTS_EN,
  locale,
  className,
}: {
  readonly title: ReactNode;
  readonly intro?: ReactNode | undefined;
  readonly groups: readonly PickerGroup[];
  /** The cards most people need, on top while nothing is typed. */
  readonly suggestions?: readonly PickerItem[] | undefined;
  /** The app adds the card and closes the catalogue. */
  readonly onPick: (item: PickerItem) => void;
  readonly onClose: () => void;
  readonly dialogTexts?: DialogTexts | undefined;
  readonly pickerTexts?: PickerTexts | undefined;
  readonly locale?: string | undefined;
  readonly className?: string | undefined;
}) {
  return (
    <Dialog
      title={title}
      intro={intro}
      size="large"
      onClose={onClose}
      texts={dialogTexts}
      className={["ba-catalog", className].filter(Boolean).join(" ")}
    >
      <Picker
        inline
        autoFocus
        groups={groups}
        suggestions={suggestions}
        onPick={onPick}
        texts={pickerTexts}
        locale={locale}
      />
    </Dialog>
  );
}
