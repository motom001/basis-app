import { useState } from "react";

/**
 * A person as a small round picture (#578), from Ablago (motom001/dms #431): the picture they chose,
 * otherwise the initials on a colour that stays the same for the same person. Decorative: the name
 * stands beside it.
 */
export interface AvatarProps {
  readonly name: string;
  /** Address of the picture; without one, or when it does not load, the initials. */
  readonly picture?: string | null | undefined;
  /** Picks the colour, e.g. the account's id; default the name. */
  readonly id?: string | undefined;
  /** Edge in pixels; default 24. */
  readonly size?: number;
}

export function Avatar({ name, picture, id, size = 24 }: AvatarProps) {
  const [broken, setBroken] = useState<string | null>(null);
  const style = {
    "--ba-avatar-size": `${String(size)}px`,
    "--ba-avatar-hue": String(hueOf(id ?? name)),
  } as Record<string, string>;
  return (
    <span className="ba-avatar" style={style} aria-hidden="true">
      {picture && picture !== broken ? (
        <img
          src={picture}
          alt=""
          width={size}
          height={size}
          onError={() => {
            setBroken(picture);
          }}
        />
      ) : (
        initials(name)
      )}
    </span>
  );
}

/** "Lena Muster" gives "LM", "lena@example.org" gives "L". */
export function initials(name: string): string {
  const [local = ""] = name.split("@", 1);
  const words = local.split(/[\s._-]+/u).filter((w) => /[\p{L}\p{N}]/u.test(w));
  const first = (word: string | undefined) => /[\p{L}\p{N}]/u.exec(word ?? "")?.[0] ?? "";
  if (words.length === 0) return "?";
  return (first(words[0]) + (words.length > 1 ? first(words.at(-1)) : "")).toLocaleUpperCase();
}

function hueOf(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + (c.codePointAt(0) ?? 0)) >>> 0;
  return h % 360;
}
