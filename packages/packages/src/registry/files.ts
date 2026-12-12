/** Files of a package folder, sorted, with paths relative to the folder. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

export interface FolderFile {
  path: string;
  size: number;
  read(): Uint8Array;
}

export function folderFiles(dir: string): FolderFile[] {
  const out: FolderFile[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d).sort()) {
      const full = join(d, name);
      const s = statSync(full);
      if (s.isDirectory()) walk(full);
      else if (s.isFile())
        out.push({
          path: relative(dir, full).split(sep).join("/"),
          size: s.size,
          read: () => new Uint8Array(readFileSync(full)),
        });
    }
  };
  walk(dir);
  return out;
}
