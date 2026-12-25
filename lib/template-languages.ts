/** Every language WhatsApp approves templates in (Meta's list, read 25 December 2026). Safe for the browser. */
import { languageOf } from "@/lib/languages";

const LIST =
  "en|English,hi|Hindi,bn|Bengali,gu|Gujarati,kn|Kannada,ml|Malayalam,mr|Marathi,pa|Punjabi,ta|Tamil,te|Telugu,ur|Urdu,en_IN|English (India),bn_IN|Bengali (India);" +
  "af|Afrikaans,sq|Albanian,ar|Arabic,ar_EG|Arabic (Egypt),ar_AE|Arabic (UAE),ar_LB|Arabic (Lebanon),ar_MA|Arabic (Morocco),ar_QA|Arabic (Qatar),az|Azerbaijani,be_BY|Belarusian,bg|Bulgarian,ca|Catalan,zh_CN|Chinese (China),zh_HK|Chinese (Hong Kong),zh_TW|Chinese (Taiwan),hr|Croatian,cs|Czech,da|Danish,prs_AF|Dari,nl|Dutch,nl_BE|Dutch (Belgium)," +
  "en_GB|English (UK),en_US|English (US),en_AE|English (UAE),en_AU|English (Australia),en_CA|English (Canada),en_GH|English (Ghana),en_IE|English (Ireland),en_JM|English (Jamaica),en_MY|English (Malaysia),en_NZ|English (New Zealand),en_QA|English (Qatar),en_SG|English (Singapore),en_UG|English (Uganda),en_ZA|English (South Africa)," +
  "et|Estonian,fil|Filipino,fi|Finnish,fr|French,fr_BE|French (Belgium),fr_CA|French (Canada),fr_CH|French (Switzerland),fr_CI|French (Ivory Coast),fr_MA|French (Morocco),ka|Georgian,de|German,de_AT|German (Austria),de_CH|German (Switzerland),el|Greek,ha|Hausa,he|Hebrew,hu|Hungarian,id|Indonesian,ga|Irish,it|Italian,ja|Japanese,kk|Kazakh,rw_RW|Kinyarwanda,ko|Korean,ky_KG|Kyrgyz,lo|Lao,lv|Latvian,lt|Lithuanian,mk|Macedonian,ms|Malay,nb|Norwegian,ps_AF|Pashto,fa|Persian,pl|Polish,pt_BR|Portuguese (Brazil),pt_PT|Portuguese (Portugal),ro|Romanian,ru|Russian,sr|Serbian,si_LK|Sinhala,sk|Slovak,sl|Slovenian," +
  "es|Spanish,es_AR|Spanish (Argentina),es_CL|Spanish (Chile),es_CO|Spanish (Colombia),es_CR|Spanish (Costa Rica),es_DO|Spanish (Dominican Republic),es_EC|Spanish (Ecuador),es_HN|Spanish (Honduras),es_MX|Spanish (Mexico),es_PA|Spanish (Panama),es_PE|Spanish (Peru),es_ES|Spanish (Spain),es_UY|Spanish (Uruguay),sw|Swahili,sv|Swedish,th|Thai,tr|Turkish,uk|Ukrainian,uz|Uzbek,vi|Vietnamese,zu|Zulu";

type Lang = { code: string; name: string };
const [INDIA, WORLD] = LIST.split(";").map((part) => part.split(",").map((x): Lang => { const [code, name] = x.split("|"); return { code, name }; }));
export const LANGUAGE_GROUPS = [{ label: "Often used in India", list: INDIA }, { label: "All other languages", list: WORLD }];
export const TEMPLATE_LANGUAGES: Lang[] = [...INDIA, ...WORLD];
export const languageName = (code: string) => TEMPLATE_LANGUAGES.find((l) => l.code === code)?.name || code;
export const isTemplateLanguage = (code: unknown) => TEMPLATE_LANGUAGES.some((l) => l.code === code);

/** Languages written with the same letters. Everything that is not here uses A to Z. */
const LETTERS: Record<string, string> = {
  hi: "deva", mr: "deva", ne: "deva", bn: "bn", pa: "pa", gu: "gu", ta: "ta", te: "te", kn: "kn", ml: "ml", th: "th", ja: "ja", ko: "ko", zh: "zh", ka: "ka", el: "el", he: "he", lo: "lo", si: "si",
  ar: "arab", ur: "arab", fa: "arab", ps: "arab", prs: "arab", ru: "cyr", uk: "cyr", bg: "cyr", be: "cyr", mk: "cyr", kk: "cyr", ky: "cyr",
};
/** Can be written in two ways, or its letters are not known to languageOf: never complain */
const UNSURE = new Set(["sr", "uz", "az", "ka", "el", "he", "lo", "si"]);

/**
 * Meta refuses a template whose text is in another language than the one chosen. Says so when the letters show it:
 * the language the text seems to be in, or "" when only the letters are wrong (Hindi typed as "namaste"). null = fine.
 */
export function wrongLanguage(text: string, code: string): string | null {
  const plain = text.replace(/\{\{[^}]*\}\}/g, " ").trim();
  const base = code.split("_")[0];
  if ((plain.match(/\p{L}/gu) || []).length < 8 || UNSURE.has(base)) return null;
  const found = languageOf(plain);
  if (!found) return null;
  const latin = /[A-Za-zÀ-ɏ]/g, others = (plain.match(/\p{L}/gu) || []).length - (plain.match(latin) || []).length;
  const mostlyLatin = (plain.match(latin) || []).length > others;
  const want = LETTERS[base] || "latin", have = mostlyLatin ? "latin" : LETTERS[found] || "other";
  if (have === want) return null;
  if (mostlyLatin) return found === "hi" ? "" : isTemplateLanguage(found) ? found : "";
  return isTemplateLanguage(found) ? found : TEMPLATE_LANGUAGES.find((l) => l.code.startsWith(`${found}_`))?.code ?? "";
}
