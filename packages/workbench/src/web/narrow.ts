import { useEffect, useState } from "react";
import { PHONE_UP_TO } from "../location.js";

/**
 * Narrow like the Workbench on a phone (up to 767 px)? Follows turning the device and resizing the
 * window. From Ablago (motom001/dms), path web/src/werkbank/rahmen/schmal.ts.
 */
export function useNarrow(upTo = PHONE_UP_TO): boolean {
  const query = `(max-width: ${String(upTo)}px)`;
  const [narrow, setNarrow] = useState(
    () => typeof matchMedia === "function" && matchMedia(query).matches,
  );
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const media = matchMedia(query);
    const follow = () => {
      setNarrow(media.matches);
    };
    follow();
    media.addEventListener("change", follow);
    return () => {
      media.removeEventListener("change", follow);
    };
  }, [query]);
  return narrow;
}
