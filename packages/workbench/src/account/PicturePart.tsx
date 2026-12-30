import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Avatar, Button } from "@basis-app/ui";
import type { AccountAnswer } from "./account.js";
import { Said, type Shared } from "./MyAccount.js";
import { EDGE, PREVIEW, ZOOM_MAX, keepCovered, placed, type Cut } from "./picture.js";

/**
 * My account → Account → Picture (#578), after Ablago (motom001/dms #431), path
 * web/src/profil/ProfilbildBlatt.tsx: choose a picture, cut it in a circle (drag, arrow keys, zoom),
 * save or remove it. The browser redraws it small, so nothing but the image leaves the device; the
 * server checks it again.
 */
const TYPES = ["image/png", "image/jpeg", "image/webp"];

type Chosen = Cut & { readonly image: ImageBitmap };

function draw(canvas: HTMLCanvasElement, cut: Chosen) {
  const edge = canvas.width;
  const context = canvas.getContext("2d");
  if (!context) return;
  const { x, y, width, height } = placed(cut, cut.image, edge);
  context.clearRect(0, 0, edge, edge);
  context.imageSmoothingQuality = "high";
  context.drawImage(cut.image, x, y, width, height);
}

/** The cut picture as a square PNG in base64. */
function asPng(cut: Chosen): string {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = EDGE;
  draw(canvas, cut);
  return canvas.toDataURL("image/png").replace(/^data:[^,]*,/u, "");
}

export function PicturePart({
  texts,
  call,
  api,
  fail,
  answer,
  reload,
}: Shared & { readonly answer: AccountAnswer; readonly reload: () => Promise<void> }) {
  const t = texts.t;
  const [cut, setCut] = useState<Chosen | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const file = useRef<HTMLInputElement>(null);

  const choose = async (chosen: File | undefined) => {
    if (!chosen) return;
    setSaid(null);
    try {
      if (!TYPES.includes(chosen.type)) throw new Error(chosen.type);
      setCut({ image: await createImageBitmap(chosen), zoom: 1, x: 0, y: 0 });
    } catch {
      setSaid({ tone: "bad", text: t("workbench.account.picture.wrong") });
    }
  };
  const run = async (init: RequestInit, done: string) => {
    setBusy(true);
    setSaid(null);
    try {
      await call(`${api.account}/picture`, init);
      setCut(null);
      setSaid({ tone: "good", text: t(done) });
      await reload();
    } catch (error) {
      setSaid({ tone: "bad", text: fail(error) });
    } finally {
      setBusy(false);
    }
  };
  const save = (chosen: Chosen) =>
    run(
      { method: "PUT", body: JSON.stringify({ picture: asPng(chosen) }) },
      "workbench.account.saved",
    );

  return (
    <div className="ba-acc-picture">
      <p className="ba-acc__quiet">{t("workbench.account.picture.lead")}</p>
      {cut ? (
        <Cutting
          cut={cut}
          texts={texts}
          change={(to) => {
            setCut({ ...keepCovered({ ...cut, ...to }, cut.image), image: cut.image });
          }}
        />
      ) : (
        <Avatar
          name={answer.account.name || answer.account.email}
          picture={answer.picture}
          id={answer.account.id}
          size={96}
        />
      )}
      <input
        ref={file}
        type="file"
        accept={TYPES.join(",")}
        hidden
        aria-label={t("workbench.account.picture.choose")}
        onChange={(e) => {
          void choose(e.currentTarget.files?.[0]);
          e.currentTarget.value = "";
        }}
      />
      <div className="ba-acc-picture__buttons">
        {cut ? (
          <>
            <Button kind="primary" small busy={busy} onClick={() => void save(cut)}>
              {t("workbench.account.save")}
            </Button>
            <Button
              small
              onClick={() => {
                setCut(null);
              }}
            >
              {t("workbench.account.picture.cancel")}
            </Button>
          </>
        ) : (
          <>
            <Button small onClick={() => file.current?.click()}>
              {t(
                answer.picture
                  ? "workbench.account.picture.other"
                  : "workbench.account.picture.choose",
              )}
            </Button>
            {answer.picture && (
              <Button
                small
                busy={busy}
                onClick={() => void run({ method: "DELETE" }, "workbench.account.picture.removed")}
              >
                {t("workbench.account.picture.remove")}
              </Button>
            )}
          </>
        )}
      </div>
      <Said said={said} />
    </div>
  );
}

/** The preview in a circle: drag it, or arrow keys with + and −; the slider sets the size. */
function Cutting({
  cut,
  texts,
  change,
}: Pick<Shared, "texts"> & {
  readonly cut: Chosen;
  readonly change: (to: Partial<Cut>) => void;
}) {
  const t = texts.t;
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const edge = PREVIEW * Math.min(window.devicePixelRatio || 1, 3);
  useEffect(() => {
    if (canvas.current) draw(canvas.current, cut);
  }, [cut, edge]);
  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const from = drag.current;
    if (!from) return;
    drag.current = { x: e.clientX, y: e.clientY };
    change({ x: cut.x + e.clientX - from.x, y: cut.y + e.clientY - from.y });
  };
  const end = () => {
    drag.current = null;
  };
  const key = (e: KeyboardEvent<HTMLCanvasElement>) => {
    const step = e.shiftKey ? 20 : 5;
    const steps: Record<string, Partial<Cut>> = {
      ArrowLeft: { x: cut.x - step },
      ArrowRight: { x: cut.x + step },
      ArrowUp: { y: cut.y - step },
      ArrowDown: { y: cut.y + step },
      "+": { zoom: cut.zoom + 0.1 },
      "-": { zoom: cut.zoom - 0.1 },
    };
    const to = steps[e.key];
    if (!to) return;
    e.preventDefault();
    change(to);
  };
  return (
    <>
      <canvas
        ref={canvas}
        className="ba-acc-picture__cut"
        width={edge}
        height={edge}
        tabIndex={0}
        role="img"
        aria-label={t("workbench.account.picture.cut")}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onKeyDown={key}
      />
      <p className="ba-acc__quiet">{t("workbench.account.picture.move")}</p>
      <label className="ba-acc-picture__zoom">
        {t("workbench.account.picture.zoom")}
        <input
          type="range"
          min={1}
          max={ZOOM_MAX}
          step={0.01}
          value={cut.zoom}
          onChange={(e) => {
            change({ zoom: Number(e.currentTarget.value) });
          }}
        />
      </label>
    </>
  );
}
