/**
 * The small script of the passkey pages (#44), served as `/_basis/passkeys.js`. The server's pages work without
 * script (ADR 0001, decision 8); passkeys cannot, because only `navigator.credentials` talks to the device. It
 * finds `form[data-passkey]`, asks the server for options, lets the device answer and sends the answer back.
 * Texts come from the page (`data-msg-…`), so the script holds none.
 */
export const PASSKEY_SCRIPT = `"use strict";
(() => {
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, "");
  const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
  const creation = (o) => ({ ...o, challenge: bytes(o.challenge), user: { ...o.user, id: bytes(o.user.id) },
    excludeCredentials: (o.excludeCredentials || []).map((c) => ({ ...c, id: bytes(c.id) })) });
  const request = (o) => ({ ...o, challenge: bytes(o.challenge),
    allowCredentials: (o.allowCredentials || []).map((c) => ({ ...c, id: bytes(c.id) })) });
  const answer = (c) => {
    const r = c.response;
    const out = { id: c.id, rawId: b64(c.rawId), type: c.type, clientExtensionResults: c.getClientExtensionResults ? c.getClientExtensionResults() : {},
      authenticatorAttachment: c.authenticatorAttachment || undefined, response: { clientDataJSON: b64(r.clientDataJSON) } };
    if (r.attestationObject) {
      out.response.attestationObject = b64(r.attestationObject);
      out.response.transports = r.getTransports ? r.getTransports() : [];
    } else {
      out.response.authenticatorData = b64(r.authenticatorData);
      out.response.signature = b64(r.signature);
      if (r.userHandle) out.response.userHandle = b64(r.userHandle);
    }
    return out;
  };
  const post = async (url, body) => {
    const res = await fetch(url, { method: "POST", credentials: "same-origin",
      headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.message || res.statusText), { server: true, data });
    return data;
  };
  for (const form of document.querySelectorAll("form[data-passkey]")) {
    const status = form.querySelector("[data-passkey-status]");
    const say = (msg, kind) => { if (status) { status.textContent = msg; status.className = "ba-notice ba-notice--" + kind; status.hidden = !msg; } };
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!window.PublicKeyCredential || !navigator.credentials) return say(form.dataset.msgUnsupported, "bad");
      const button = form.querySelector("button");
      if (button) button.disabled = true;
      const fields = Object.fromEntries(new FormData(form));
      try {
        say(form.dataset.msgWait, "info");
        const start = await post(form.dataset.options, fields);
        let response;
        if (form.dataset.passkey === "register") {
          response = answer(await navigator.credentials.create({ publicKey: creation(start.options) }));
        } else {
          response = answer(await navigator.credentials.get({ publicKey: request(start.options) }));
        }
        const done = await post(form.dataset.verify, { ...fields, challenge: start.challenge, response });
        if (done.next) location.assign(done.next); else location.reload();
      } catch (error) {
        if (error && error.server) say(error.message, "bad");
        else if (error && error.name === "InvalidStateError") say(form.dataset.msgExists, "warn");
        else if (error && error.name === "SecurityError") say(form.dataset.msgAddress, "bad");
        else say(form.dataset.msgCancelled, "warn");
        if (button) button.disabled = false;
      }
    });
  }
})();
`;
