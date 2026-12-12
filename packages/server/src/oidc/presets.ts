// From Ablago (motom001/dms), docs/handbuch/admin/docs/anmeldeschutz.md ("Beim Anbieter", table of issuers).
import type { TextKey } from "./texts.js";

/** A known provider: how its issuer looks, the usual groups claim and a short guide. */
export interface ProviderPreset {
  id: "entra" | "google" | "keycloak" | "authentik" | "authelia" | "other";
  name: string;
  /** The issuer with placeholders in angle brackets, to be filled in; empty for "other". */
  issuer: string;
  /** The claim with the groups; empty when the provider sends none. */
  groupsClaim: string;
  /** Accept the sign-in name as the address (Entra ID sends no `email_verified`). */
  signInName: boolean;
  /** The guide in the person's language. */
  guide: TextKey;
}

export const PRESETS: readonly ProviderPreset[] = [
  {
    id: "entra",
    name: "Microsoft Entra ID",
    issuer: "https://login.microsoftonline.com/<tenant-id>/v2.0",
    groupsClaim: "groups",
    signInName: true,
    guide: "presetEntra",
  },
  {
    id: "google",
    name: "Google Workspace",
    issuer: "https://accounts.google.com",
    groupsClaim: "",
    signInName: false,
    guide: "presetGoogle",
  },
  {
    id: "keycloak",
    name: "Keycloak",
    issuer: "https://<server>/realms/<realm>",
    groupsClaim: "groups",
    signInName: false,
    guide: "presetKeycloak",
  },
  {
    id: "authentik",
    name: "Authentik",
    issuer: "https://<server>/application/o/<application>/",
    groupsClaim: "groups",
    signInName: false,
    guide: "presetAuthentik",
  },
  {
    id: "authelia",
    name: "Authelia",
    issuer: "https://<server>",
    groupsClaim: "groups",
    signInName: false,
    guide: "presetAuthelia",
  },
  {
    id: "other",
    name: "OpenID Connect",
    issuer: "",
    groupsClaim: "groups",
    signInName: false,
    guide: "presetOther",
  },
];
