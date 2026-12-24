/**
 * What Meta charges per WhatsApp message, in rupees: marketing, utility, login codes (authentication).
 * From Meta's own INR rate cards of 1 October 2026 and 1 January 2027
 * (developers.facebook.com/documentation/business-messaging/whatsapp/pricing). Client-safe.
 * Meta can change prices on 1 January, 1 April, 1 July and 1 October: add a new card below then.
 */
export type Rate = [marketing: number, utility: number, authentication: number];
const same = (m: number, u: number): Rate => [m, u, u];

type Card = { from: string; rates: Record<string, Rate> };
export const CARDS: Card[] = [
  {
    from: "2026-10-01",
    rates: {
      Argentina: same(4.5293, 1.9062), Bangladesh: same(5.3664, 0.2712), Brazil: same(4.5808, 0.4984), Chile: same(6.5135, 1.4654), Colombia: same(0.9161, 0.0588), Egypt: same(4.7191, 0.2639), France: same(6.299, 2.1994), Germany: same(10.0073, 4.0322),
      "Hong Kong": same(5.3664, 1.9056), Hungary: same(6.2997, 2.5583), India: same(0.8631, 0.115), Indonesia: same(3.0111, 1.8316), Iraq: same(2.4993, 0.5786), Israel: same(2.5871, 0.3885), Italy: same(5.8206, 2.1974), Kazakhstan: same(4.4248, 1.3187),
      Kuwait: same(5.8059, 3.2226), Malaysia: same(6.3037, 1.0262), Mexico: same(2.9064, 0.6226), Morocco: same(3.0354, 1.6848), Netherlands: same(11.7078, 3.6656), Nepal: same(5.3664, 0.2492), Nigeria: same(3.7851, 0.4915), Oman: same(2.4993, 1.8091),
      Pakistan: same(3.4683, 1.1), Peru: same(5.1536, 2.1993), Poland: same(2.6754, 0.8918), Qatar: same(2.4993, 0.8789), Romania: same(6.2997, 2.1197), Russia: same(5.8767, 2.9311), "Saudi Arabia": same(4.2114, 0.7834), Singapore: same(5.3664, 1.1727),
      "South Africa": same(2.7821, 0.6974), Spain: same(5.1801, 1.4648), "Sri Lanka": same(5.3664, 0.1466), Turkey: same(0.7989, 0.066), Ukraine: same(6.2997, 2.1782), "United Arab Emirates": same(4.2114, 1.1509), "United Kingdom": same(4.6496, 1.6122),
      "North America": same(1.8313, 0.2491), "Rest of Africa": same(1.6497, 0.293), "Rest of Asia Pacific": same(6.1714, 0.8282), "Rest of Central & Eastern Europe": same(6.2997, 1.5496), "Rest of Latin America": same(5.4207, 0.8278), "Rest of Middle East": same(2.8742, 0.6665), "Rest of Western Europe": same(4.3378, 1.2516), Other: same(4.4248, 0.5641),
    },
  },
  {
    from: "2027-01-01",
    rates: {
      Argentina: same(5.9309, 2.4952), Bangladesh: same(7.025, 0.3551), Brazil: same(5.9981, 0.6526), Chile: same(8.5317, 1.9194), Colombia: same(1.1996, 0.1919), Egypt: same(6.1805, 0.3455), France: same(8.2438, 2.8791), Germany: same(13.0999, 5.2784),
      "Hong Kong": same(7.025, 2.4952), Hungary: same(8.2534, 3.359), India: same(0.8631, 0.115), Indonesia: same(3.1354, 1.9072), Iraq: same(3.2726, 0.7582), Israel: same(3.3877, 0.5086), Italy: same(7.6296, 2.8791), Kazakhstan: same(5.7966, 1.7275),
      Kuwait: same(7.6008, 4.2227), Malaysia: same(8.2534, 1.3436), Mexico: same(3.81, 0.8157), Morocco: same(3.9732, 2.2073), Netherlands: same(15.3264, 4.7985), Nepal: same(7.025, 0.3263), Nigeria: same(4.9521, 0.643), Oman: same(3.2726, 2.3705),
      Pakistan: same(4.5394, 1.4396), Peru: same(6.7467, 2.8791), Poland: same(3.5125, 1.1708), Qatar: same(3.2726, 1.1516), Romania: same(8.2534, 2.7831), Russia: same(7.6968, 3.8388), "Saudi Arabia": same(5.5279, 1.0269), Singapore: same(7.025, 1.5355),
      "South Africa": same(3.6373, 0.9117), Spain: same(6.7851, 1.9194), "Sri Lanka": same(7.025, 0.1919), Turkey: same(1.0461, 0.0864), Ukraine: same(8.2534, 2.8599), "United Arab Emirates": same(5.5279, 1.5067), "United Kingdom": same(6.0941, 2.1113),
      "North America": same(2.3993, 0.3263), "Rest of Africa": same(2.1593, 0.3839), "Rest of Asia Pacific": same(8.0807, 1.0845), "Rest of Central & Eastern Europe": same(8.2534, 2.0346), "Rest of Latin America": same(7.1018, 1.0845), "Rest of Middle East": same(3.762, 0.8733), "Rest of Western Europe": same(5.6814, 1.6411), Other: same(5.7966, 0.739),
    },
  },
];

/** Meta's card that counts at this moment (Indian time). */
export function cardAt(now = Date.now()): Card {
  return [...CARDS].reverse().find((c) => new Date(`${c.from}T00:00:00+05:30`).getTime() <= now) || CARDS[0];
}

/** iso = short country name; codes = starts of its phone numbers, the first one is for dialling */
export type Country = { iso: string; name: string; codes: string[]; market: string };
const own = "Argentina AR 54|Bangladesh BD 880|Brazil BR 55|Chile CL 56|Colombia CO 57|Egypt EG 20|France FR 33|Germany DE 49|Hong Kong HK 852|Hungary HU 36|India IN 91|Indonesia ID 62|Israel IL 972|Iraq IQ 964|Italy IT 39|Kazakhstan KZ 77,76|Kuwait KW 965|Malaysia MY 60|Mexico MX 52|Morocco MA 212|Nepal NP 977|Netherlands NL 31|Nigeria NG 234|Oman OM 968|Pakistan PK 92|Peru PE 51|Poland PL 48|Qatar QA 974|Romania RO 40|Russia RU 7|Saudi Arabia SA 966|Singapore SG 65|Sri Lanka LK 94|South Africa ZA 27|Spain ES 34|Turkey TR 90|Ukraine UA 380|United Arab Emirates AE 971|United Kingdom GB 44";
const regions: Record<string, string> = {
  "North America": "United States, Canada US 1",
  "Rest of Africa": "Algeria DZ 213|Angola AO 244|Benin BJ 229|Botswana BW 267|Burkina Faso BF 226|Burundi BI 257|Cameroon CM 237|Chad TD 235|Republic of the Congo CG 242|Eritrea ER 291|Ethiopia ET 251|Gabon GA 241|Gambia GM 220|Ghana GH 233|Guinea-Bissau GW 245|Ivory Coast CI 225|Kenya KE 254|Lesotho LS 266|Liberia LR 231|Libya LY 218|Madagascar MG 261|Malawi MW 265|Mali ML 223|Mauritania MR 222|Mozambique MZ 258|Namibia NA 264|Niger NE 227|Rwanda RW 250|Senegal SN 221|Sierra Leone SL 232|Somalia SO 252|South Sudan SS 211|Sudan SD 249|Eswatini SZ 268|Tanzania TZ 255|Togo TG 228|Tunisia TN 216|Uganda UG 256|Zambia ZM 260|Zimbabwe ZW 263",
  "Rest of Asia Pacific": "Afghanistan AF 93|Australia AU 61|Cambodia KH 855|China CN 86|Japan JP 81|Laos LA 856|Mongolia MN 976|New Zealand NZ 64|Papua New Guinea PG 675|Philippines PH 63|Taiwan TW 886|Tajikistan TJ 992|Thailand TH 66|Turkmenistan TM 993|Uzbekistan UZ 998|Vietnam VN 84",
  "Rest of Central & Eastern Europe": "Albania AL 355|Armenia AM 374|Azerbaijan AZ 994|Belarus BY 375|Bulgaria BG 359|Croatia HR 385|Czech Republic CZ 420|Georgia GE 995|Greece GR 30|Latvia LV 371|Lithuania LT 370|Moldova MD 373|North Macedonia MK 389|Serbia RS 381|Slovakia SK 421|Slovenia SI 386",
  "Rest of Western Europe": "Austria AT 43|Belgium BE 32|Denmark DK 45|Finland FI 358|Ireland IE 353|Norway NO 47|Portugal PT 351|Sweden SE 46|Switzerland CH 41",
  "Rest of Latin America": "Bolivia BO 591|Costa Rica CR 506|Dominican Republic DO 1809,1829,1849|Ecuador EC 593|El Salvador SV 503|Guatemala GT 502|Haiti HT 509|Honduras HN 504|Jamaica JM 1876,1658|Nicaragua NI 505|Panama PA 507|Paraguay PY 595|Puerto Rico PR 1787,1939|Uruguay UY 598|Venezuela VE 58",
  "Rest of Middle East": "Bahrain BH 973|Jordan JO 962|Lebanon LB 961|Yemen YE 967",
  // Meta charges "Other" for every country that is not on its list; these are the ones people ask for most
  Other: "Bhutan BT 975|Bosnia and Herzegovina BA 387|Brunei BN 673|Cyprus CY 357|DR Congo CD 243|Estonia EE 372|Fiji FJ 679|Guinea GN 224|Guyana GY 592|Iceland IS 354|Kyrgyzstan KG 996|Luxembourg LU 352|Macao MO 853|Maldives MV 960|Malta MT 356|Mauritius MU 230|Montenegro ME 382|Myanmar MM 95|Palestine PS 970|Seychelles SC 248|Suriname SR 597|Kosovo XK 383",
};
const read = (text: string, market?: string): Country[] =>
  text.split("|").map((x) => {
    const [, name, iso, codes] = x.match(/^(.+) ([A-Z]{2}) ([\d,]+)$/)!;
    return { iso, name, codes: codes.split(","), market: market || name };
  });
export const COUNTRIES: Country[] = [...read(own), ...Object.entries(regions).flatMap(([m, t]) => read(t, m))].sort((a, b) => a.name.localeCompare(b.name));
/** Every country that is not in the list */
export const OTHER: Country = { iso: "OTHER", name: "All other countries", codes: [], market: "Other" };

const byCode = new Map(COUNTRIES.flatMap((c) => c.codes.map((x) => [x, c] as const)));
/** The country of a phone number with its country code; the longest match counts. */
export function countryOf(phone: unknown): Country | null {
  const d = String(phone ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (d.length < 5) return null;
  for (let n = Math.min(4, d.length); n > 0; n--) {
    const c = byCode.get(d.slice(0, n));
    if (c) return c;
  }
  return OTHER;
}

export type Price = { marketing: number; utility: number; authentication: number };
/** Balances are kept in paise, so Meta's price is rounded up to a full paisa: never below what Meta charges. */
const up = (n: number) => Math.ceil(Math.round(n * 1e6) / 1e4) / 100;
export function metaPrice(c: Country, now = Date.now()): Price {
  const [m, u, a] = cardAt(now).rates[c.market];
  return { marketing: up(m), utility: up(u), authentication: up(a) };
}
