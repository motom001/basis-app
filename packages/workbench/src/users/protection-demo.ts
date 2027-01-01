/**
 * Made-up sign-in protection for the showcase and tests (#719): the routes of `@basis-app/server` answered in
 * memory. Names, addresses (`.invalid`) and IP addresses (for documentation) are invented. Changes hold until the
 * page is reloaded.
 */
import type { LockedSignIn } from "./SignInProtectionPage.js";

const MIN = 60_000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });

const GUIDES = {
  en: {
    entra:
      "Register an app under Entra ID → App registrations, type Web. The tenant ID stands in the overview.",
    google:
      "Create an OAuth client of type “Web application” in the Google Cloud console. Google sends no groups.",
    keycloak: "Create a client in the realm (OpenID Connect, client authentication on).",
    other: "Enter the address its discovery document is under.",
    works: "Connection works: {issuer}, 2 key(s), signing out at the provider possible.",
  },
  de: {
    entra:
      "Unter Entra ID → App-Registrierungen eine App vom Typ Web anlegen. Die Mandanten-ID steht in der Übersicht.",
    google:
      "In der Google Cloud Console einen OAuth-Client vom Typ „Webanwendung“ anlegen. Google liefert keine Gruppen.",
    keycloak: "Im Realm einen Client anlegen (OpenID Connect, Client-Authentifizierung an).",
    other: "Die Adresse eintragen, unter der das Discovery-Dokument liegt.",
    works: "Verbindung klappt: {issuer}, 2 Schlüssel, Abmelden beim Anbieter möglich.",
  },
};

export function demoSignInProtectionHandler(
  options: { readonly now?: () => number; readonly language?: () => string } = {},
) {
  const now = (options.now ?? Date.now)();
  const guides = () => GUIDES[options.language?.().startsWith("de") ? "de" : "en"];
  const settings = {
    account: { attempts: 5, minutes: 1 },
    address: { attempts: 30, minutes: 60 },
    exceptions: ["192.168.0.0/16"],
  };
  let blocks: LockedSignIn[] = [
    {
      kind: "pair",
      email: "jonas@demo.invalid",
      address: "192.0.2.44",
      attempts: 5,
      since: now - MIN / 2,
      until: now + MIN / 2,
    },
    {
      kind: "address",
      email: null,
      address: "203.0.113.9",
      attempts: 30,
      since: now - 12 * MIN,
      until: now + 48 * MIN,
    },
  ];
  const required = {
    factor: { admin: false, person: false },
    passkey: { admin: false, person: false },
  };
  let secretSet = false;
  let provider: Record<string, unknown> = {
    enabled: false,
    preset: "other",
    issuer: "",
    clientId: "",
    buttonLabel: "",
    createAccounts: false,
    newAccountRole: "person",
    adminGroup: "",
    groupsClaim: "groups",
    passwordOnlyAdmins: false,
    logoutAtProvider: true,
    signInName: false,
  };
  const preset = (
    id: "entra" | "google" | "keycloak" | "other",
    name: string,
    issuer: string,
    groupsClaim = "groups",
  ) => ({ id, name, issuer, groupsClaim, signInName: id === "entra", guide: guides()[id] });

  return async (request: Request): Promise<Response | null> => {
    const { pathname: path, origin } = new URL(request.url);
    const change = request.method === "PUT" || request.method === "POST";
    const body = async () => (await request.json().catch(() => ({}))) as Record<string, unknown>;

    if (path === "/api/account/second-factor/requirement" || path === "/api/passkeys/requirement") {
      const key = path.includes("passkeys") ? "passkey" : "factor";
      if (change) required[key] = { ...required[key], ...(await body()) };
      return json({
        requirement: required[key],
        own: false,
        ...(key === "passkey" ? { address: origin } : {}),
      });
    }
    if (
      path === "/api/account/sign-in-protection" ||
      path === "/api/account/sign-in-protection/unlock"
    ) {
      if (path.endsWith("/unlock")) {
        const b = await body();
        blocks = blocks.filter(
          (x) => !(x.kind === b.kind && x.email === b.email && x.address === b.address),
        );
      } else if (change) Object.assign(settings, await body());
      return json({ settings, blocks, address: "192.168.1.20", fresh: true });
    }
    if (path === "/api/oidc/test")
      return json({ message: guides().works.replace("{issuer}", String(provider.issuer)) });
    if (path === "/api/oidc") {
      if (change) {
        const { clientSecret, deleteClientSecret, ...rest } = await body();
        provider = { ...provider, ...rest };
        secretSet = deleteClientSecret === true ? false : secretSet || Boolean(clientSecret);
      }
      return json({
        ...provider,
        secretSet,
        redirectUri: `${origin}/signin/provider/callback`,
        postLogoutUri: `${origin}/`,
        presets: [
          preset(
            "entra",
            "Microsoft Entra ID",
            "https://login.microsoftonline.com/<tenant-id>/v2.0",
          ),
          preset("google", "Google Workspace", "https://accounts.google.com", ""),
          preset("keycloak", "Keycloak", "https://<server>/realms/<realm>"),
          preset("other", "OpenID Connect", ""),
        ],
      });
    }
    return null;
  };
}
