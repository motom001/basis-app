import { Icon } from "../parts/Icon.js";

/**
 * PackageChip (after Ablago's PaketChip, #623): where an entry comes from, right behind its name.
 * What people made themselves has no chip. With `href` it leads to the page of the package; leave
 * it out where the row is a link already.
 */
export interface PackageChipTexts {
  readonly from: string;
  readonly fromVersion: string;
  readonly builtIn: string;
}

export const PACKAGE_CHIP_TEXTS_EN: PackageChipTexts = {
  from: "From the package {name}",
  fromVersion: "From the package {name}, version {version}",
  builtIn: "Comes with {name}",
};

export const PACKAGE_CHIP_TEXTS_DE: PackageChipTexts = {
  from: "Aus dem Paket {name}",
  fromVersion: "Aus dem Paket {name}, Version {version}",
  builtIn: "Gehört zu {name}",
};

export interface PackageChipProps {
  /** Name of the package; with `builtIn` the name of the app. */
  readonly name: string;
  readonly version?: string | undefined;
  readonly href?: string | undefined;
  /** The app itself brought the entry. */
  readonly builtIn?: boolean;
  readonly texts?: PackageChipTexts;
}

export function PackageChip({
  name,
  version,
  href,
  builtIn,
  texts = PACKAGE_CHIP_TEXTS_EN,
}: PackageChipProps) {
  const text = builtIn ? texts.builtIn : version ? texts.fromVersion : texts.from;
  const title = text.replace("{name}", () => name).replace("{version}", () => version ?? "");
  const inside = (
    <>
      {!builtIn && <Icon name="package" />}
      <span aria-hidden="true">{name}</span>
      <span className="ba-sr">{title}</span>
    </>
  );
  return href ? (
    <a className="ba-package-chip" href={href} title={title}>
      {inside}
    </a>
  ) : (
    <span className="ba-package-chip" title={title}>
      {inside}
    </span>
  );
}
