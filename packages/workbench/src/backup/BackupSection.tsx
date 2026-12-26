import { createContext, useContext, type ReactNode } from "react";
import { SectionTitle } from "@basis-app/ui";

/** The sections of the backup page, in their order. */
export type BackupSectionId =
  "now" | "list" | "test" | "plan" | "storage" | "location" | "offsite" | "restore";

export interface BackupSectionProps {
  readonly id: BackupSectionId;
  /** The id of the heading and target of links on the page: `backup-now`, `backup-list` … */
  readonly anchor: string;
  readonly title: string;
  /** Stands beside the title, e.g. the light of the test restore. */
  readonly mark?: ReactNode;
  readonly children: ReactNode;
}

/** Draws a section; an app passes its own, e.g. one that folds and belongs to a jump bar. */
export type BackupSectionView = (section: BackupSectionProps) => ReactNode;

const View = createContext<BackupSectionView | null>(null);
export const BackupSectionViewProvider = View.Provider;

/** A section of the backup page: heading and content, or what the app draws instead (#530). */
export function BackupSection(props: Omit<BackupSectionProps, "anchor">) {
  const view = useContext(View);
  const anchor = `backup-${props.id}`;
  if (view) return view({ ...props, anchor });
  return (
    <section aria-labelledby={anchor} id={`${anchor}-section`}>
      <SectionTitle id={anchor}>
        {props.title}
        {props.mark && <> {props.mark}</>}
      </SectionTitle>
      {props.children}
    </section>
  );
}
