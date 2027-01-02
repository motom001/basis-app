/** Passkeys between the server's JSON and the device, for confirming it is you. */
const b64 = (buffer: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/gu, "-")
    .replace(/\//gu, "_")
    .replace(/=+$/u, "");
const bytes = (text: string) =>
  Uint8Array.from(
    atob(text.replace(/-/gu, "+").replace(/_/gu, "/") + "===".slice((text.length + 3) % 4)),
    (c) => c.charCodeAt(0),
  );

/** Lets the device answer the server's options; throws when the person calls it off. */
export async function passkeyAnswer(options: unknown): Promise<unknown> {
  const given = options as {
    readonly challenge: string;
    readonly allowCredentials?: readonly { readonly id: string }[];
  };
  const credential = (await navigator.credentials.get({
    publicKey: {
      ...given,
      challenge: bytes(given.challenge),
      allowCredentials: (given.allowCredentials ?? []).map((c) => ({ ...c, id: bytes(c.id) })),
    } as unknown as PublicKeyCredentialRequestOptions,
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error("cancelled");
  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    id: credential.id,
    rawId: b64(credential.rawId),
    type: credential.type,
    clientExtensionResults: credential.getClientExtensionResults(),
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
    response: {
      clientDataJSON: b64(response.clientDataJSON),
      authenticatorData: b64(response.authenticatorData),
      signature: b64(response.signature),
      ...(response.userHandle ? { userHandle: b64(response.userHandle) } : {}),
    },
  };
}
