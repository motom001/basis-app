/**
 * Every country of ISO 3166-1 (two letters), and XK for Kosovo as the EU writes it. The names come from the
 * browser, in the language that is asked for (#620).
 */
const CODES: readonly string[] = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO " +
  "BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ " +
  "DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP " +
  "GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG " +
  "KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML " +
  "MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE " +
  "PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL " +
  "SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM " +
  "US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW"
).split(" ");

export const isCountry = (value: unknown): value is string =>
  typeof value === "string" && CODES.includes(value);

/** Name of a country, such as "Österreich"; what the browser does not know stays as it is. */
export function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Further languages of a country, where the one the browser gives for it is not all. */
const ALSO: Readonly<Record<string, readonly string[]>> = {
  BE: ["fr", "de"],
  CA: ["fr"],
  CH: ["fr", "it", "rm"],
  CY: ["tr"],
  ES: ["ca", "eu", "gl"],
  FI: ["sv"],
  IE: ["ga"],
  IL: ["ar"],
  LU: ["de", "lb"],
  XK: ["sr"],
};

/** What people also call it: English and its own languages, such as "Switzerland", "Suisse", "Svizzera". */
function otherNames(code: string): string[] {
  let own: string[] = [];
  try {
    own = [new Intl.Locale(`und-${code}`).maximize().language];
  } catch {
    // An old browser: English and the list above have to do.
  }
  const names = ["en", ...own, ...(ALSO[code] ?? [])].map((lang) => countryName(code, lang));
  return [...new Set(names), code];
}

/** All countries, or only `codes`, sorted by their name, with what else finds them. */
export function countries(
  locale: string,
  codes: readonly string[] = CODES,
): { readonly id: string; readonly label: string; readonly keywords: readonly string[] }[] {
  return codes
    .map((id) => ({ id, label: countryName(id, locale), keywords: otherNames(id) }))
    .sort((a, b) => a.label.localeCompare(b.label, locale));
}
