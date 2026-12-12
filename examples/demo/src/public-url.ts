/**
 * Where the public address comes from (#164):
 *   - `PUBLIC_URL`, for example your reverse proxy's https address, wins;
 *   - else `TUNNEL_URL_FROM`, the `/quicktunnel` address of a cloudflared quick tunnel
 *     (`cloudflared tunnel --metrics 0.0.0.0:2000 --url …`), which tells the random trycloudflare.com name;
 *   - else `http://localhost:<port>` (only for trying it on this computer, claude.ai cannot reach it).
 */
export type PublicUrlSource = "PUBLIC_URL" | "tunnel" | "localhost";

/** Asks the tunnel for its address until it has one. Gives up after `timeoutMs`. */
export async function waitForTunnel(
  from: string,
  options: { timeoutMs?: number; everyMs?: number; fetch?: typeof fetch } = {},
): Promise<string> {
  const { timeoutMs = 120_000, everyMs = 1000 } = options;
  const get = options.fetch ?? fetch;
  const until = Date.now() + timeoutMs;
  let last = "no answer yet";
  for (;;) {
    try {
      const res = await get(from, { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        const body = (await res.json()) as { hostname?: unknown };
        const host = typeof body.hostname === "string" ? body.hostname.trim() : "";
        if (/^[a-z0-9.-]+$/iu.test(host)) return `https://${host}`;
        last = "no address yet";
      } else last = `HTTP ${res.status}`;
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
    }
    if (Date.now() + everyMs > until) {
      throw new Error(
        `The tunnel at ${from} gave no address within ${timeoutMs / 1000} s (${last}).`,
      );
    }
    await new Promise((r) => setTimeout(r, everyMs));
  }
}

/** A box for the log that is easy to find among the other lines. */
export function banner(lines: string[]): string {
  const width = Math.max(...lines.map((l) => l.length));
  const bar = "=".repeat(width + 4);
  return [bar, ...lines.map((l) => `| ${l.padEnd(width)} |`), bar].join("\n");
}

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const esc = (s: string) => s.replace(/[&<>"]/gu, (c) => ESC[c] ?? c);

/** `/connect`: shows the address to add in claude.ai, in German or English. */
export function connectPage(issuer: string, source: PublicUrlSource) {
  return async (req: Request): Promise<Response | null> => {
    if (new URL(req.url).pathname !== "/connect") return null;
    const de = /^de\b/iu.test(req.headers.get("accept-language") ?? "");
    const mcp = `${issuer}/mcp`;
    const note =
      source === "localhost"
        ? de
          ? "Diese Adresse erreicht claude.ai nicht. Starte mit Tunnel oder setze PUBLIC_URL."
          : "claude.ai cannot reach this address. Start with the tunnel or set PUBLIC_URL."
        : de
          ? `Die Adresse kommt von ${source === "tunnel" ? "Cloudflare-Tunnel" : "PUBLIC_URL"}.`
          : `The address comes from ${source === "tunnel" ? "the Cloudflare tunnel" : "PUBLIC_URL"}.`;
    const html = `<!doctype html>
<html lang="${de ? "de" : "en"}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${de ? "Mit claude.ai verbinden" : "Connect claude.ai"}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:40rem;margin:3rem auto;padding:0 1rem;color:#1d2b24}code{display:block;padding:.75rem 1rem;margin:.5rem 0 1rem;background:#eef5f1;border:1px solid #2f6f4f;border-radius:.5rem;font-size:1.1rem;word-break:break-all;user-select:all}</style>
</head>
<body>
<h1>${de ? "Demo-Vorrat mit claude.ai verbinden" : "Connect the demo pantry to claude.ai"}</h1>
<p>${de ? "In claude.ai unter <b>Einstellungen → Connectoren → Eigenen Connector hinzufügen</b> diese Adresse eintragen:" : "In claude.ai, open <b>Settings → Connectors → Add custom connector</b> and enter this address:"}</p>
<code>${esc(mcp)}</code>
<p>${esc(note)}</p>
<p><a href="${esc(issuer)}/signin">${de ? "Anmelden" : "Sign in"}</a></p>
</body>
</html>`;
    return new Response(html, {
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    });
  };
}
