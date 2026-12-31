import { useMemo } from "react";
import { countries } from "./countries.js";
import { PICKER_TEXTS_DE, PICKER_TEXTS_EN, Picker, type PickerProps } from "./Picker.js";

/**
 * Choice of a country (after Ablago's LandAuswahl, #620): a `Picker` that finds each one by its name in the
 * language of the app, in English and in its own languages: "Deutschland" as well as "Germany".
 */
export const COUNTRY_PICKER_TEXTS_EN: PickerProps["texts"] = {
  ...PICKER_TEXTS_EN,
  label: "Country",
  search: "Search for a country …",
  nothing: "No such country",
};
export const COUNTRY_PICKER_TEXTS_DE: PickerProps["texts"] = {
  ...PICKER_TEXTS_DE,
  label: "Land",
  search: "Land suchen …",
  nothing: "Kein solches Land",
};

export interface CountryPickerProps extends Pick<
  PickerProps,
  "id" | "className" | "aria-labelledby" | "aria-describedby" | "aria-invalid"
> {
  /** Two capital letters (ISO 3166-1), such as "AT"; empty for none yet. */
  readonly value: string;
  readonly onChange: (country: string) => void;
  /** Language of the names, such as "de". */
  readonly locale: string;
  /** Only these countries; without it all of them. */
  readonly only?: readonly string[] | undefined;
  readonly texts?: PickerProps["texts"] | undefined;
}

export function CountryPicker({
  value,
  onChange,
  locale,
  only,
  texts = COUNTRY_PICKER_TEXTS_EN,
  ...rest
}: CountryPickerProps) {
  const codes = only?.join(" ");
  const groups = useMemo(() => [{ items: countries(locale, codes?.split(" ")) }], [locale, codes]);
  return (
    <Picker
      {...rest}
      groups={groups}
      value={value}
      showValue
      locale={locale}
      texts={texts}
      onPick={(item) => {
        if (item.id !== value) onChange(item.id);
      }}
    />
  );
}
