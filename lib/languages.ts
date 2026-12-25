/** Finds out which language a message is in, also Hindi typed with English letters. Safe for the browser. */
const SCRIPTS: [RegExp, string][] = [
  [/[\u0900-\u097F]/g, "hi"], [/[\u0980-\u09FF]/g, "bn"], [/[\u0A00-\u0A7F]/g, "pa"], [/[\u0A80-\u0AFF]/g, "gu"], [/[\u0B80-\u0BFF]/g, "ta"], [/[\u0C00-\u0C7F]/g, "te"], [/[\u0C80-\u0CFF]/g, "kn"], [/[\u0D00-\u0D7F]/g, "ml"],
  [/[\u0600-\u06FF]/g, "ar"], [/[\u0E00-\u0E7F]/g, "th"], [/[\u3040-\u30FF]/g, "ja"], [/[\uAC00-\uD7AF]/g, "ko"], [/[\u4E00-\u9FFF]/g, "zh"], [/[\u0400-\u04FF]/g, "ru"],
];

/** Hindi typed with English letters. Words that are also English (to, me, is, hi…) are only changed when the text is Hindi. */
const HINDI: Record<string, string> = Object.fromEntries(
  `mujhe मुझे|mujhko मुझको|mera मेरा|meri मेरी|mere मेरे|main मैं|mai मैं|mein में|hum हम|hame हमें|hamen हमें|humein हमें|hamara हमारा|hamari हमारी|aap आप|ap आप|aapka आपका|apka आपका|aapki आपकी|apki आपकी|aapke आपके|apke आपके|aapko आपको|apko आपको|tum तुम|tumhara तुम्हारा|yeh यह|ye यह|woh वह|wo वह|uska उसका|iska इसका|isko इसको|usko उसको|kya क्या|kyu क्यों|kyun क्यों|kyo क्यों|kyon क्यों|kab कब|kaise कैसे|kaisa कैसा|kaisi कैसी|kahan कहाँ|kaha कहाँ|kidhar किधर|kaun कौन|kon कौन|kaunsa कौनसा|konsa कौनसा|kitna कितना|kitne कितने|kitni कितनी|kitney कितने|kuch कुछ|koi कोई|hai है|h है|hain हैं|hu हूँ|hoon हूँ|hun हूँ|ho हो|tha था|thi थी|the थे|hoga होगा|hogi होगी|hua हुआ|hui हुई|nahi नहीं|nahin नहीं|nai नहीं|nhi नहीं|mat मत|haan हाँ|han हाँ|ha हाँ|ji जी|aur और|ya या|lekin लेकिन|par पर|ka का|ki की|ke के|ko को|se से|bhi भी|toh तो|to तो|hi ही|batao बताओ|bataye बताइए|bataiye बताइए|batana बताना|bata बता|bolo बोलो|boliye बोलिए|bhejo भेजो|bhej भेज|bhejna भेजना|bhejiye भेजिए|bhejdo भेज दो|do दो|dedo दे दो|dijiye दीजिए|dena देना|de दे|chahiye चाहिए|chaiye चाहिए|chahie चाहिए|chahta चाहता|chahti चाहती|lena लेना|lunga लूँगा|lungi लूँगी|le ले|liya लिया|karo करो|karna करना|kar कर|kariye करिए|kijiye कीजिए|karta करता|karte करते|karti करती|kiya किया|karenge करेंगे|karunga करूँगा|sakta सकता|sakte सकते|sakti सकती|milega मिलेगा|milegi मिलेगी|mila मिला|mil मिल|milta मिलता|aayega आएगा|ayega आएगा|aayegi आएगी|aaya आया|aya आया|aana आना|aao आओ|aa आ|gaya गया|gayi गई|jana जाना|jao जाओ|ja जा|raha रहा|rahi रही|rahe रहे|dekho देखो|dekhna देखना|dekh देख|suno सुनो|ruko रुको|chalo चलो|theek ठीक|thik ठीक|tik ठीक|accha अच्छा|acha अच्छा|achha अच्छा|bahut बहुत|bohot बहुत|bhot बहुत|zyada ज़्यादा|jyada ज़्यादा|kam कम|thoda थोड़ा|sab सब|sabhi सभी|abhi अभी|ab अब|aaj आज|aj आज|kal कल|parso परसों|subah सुबह|shaam शाम|sham शाम|raat रात|din दिन|jaldi जल्दी|der देर|baad बाद|pehle पहले|phir फिर|fir फिर|paisa पैसा|paise पैसे|rupaye रुपये|rupay रुपये|rs रुपये|daam दाम|kimat कीमत|keemat कीमत|bhav भाव|sasta सस्ता|mehnga महंगा|mahanga महंगा|dukan दुकान|dukaan दुकान|ghar घर|pata पता|naam नाम|kaam काम|baat बात|bhai भाई|bhaiya भैया|didi दीदी|namaste नमस्ते|namaskar नमस्कार|dhanyawad धन्यवाद|dhanyavad धन्यवाद|shukriya शुक्रिया|kripya कृपया|madad मदद|samajh समझ|galat गलत|sahi सही|naya नया|purana पुराना|bada बड़ा|chota छोटा|khula खुला|band बंद|kharab खराब|toot टूट|wapas वापस|vapas वापस|liye लिए|wala वाला|wali वाली|wale वाले|sath साथ|saath साथ|tak तक|yahan यहाँ|yaha यहाँ|wahan वहाँ|vaha वहाँ|apna अपना|apni अपनी|apne अपने|ek एक|teen तीन|char चार|paanch पाँच|panch पाँच`
    .split("|")
    .map((x) => x.split(" ") as [string, string]).map(([a, ...b]) => [a, b.join(" ")]),
);
/** English words that look like the Hindi ones above: alone they don't make a text Hindi */
const BOTH = new Set("main the to do hi ha par ho ya de le ja kar band ab din sab tak ap h char aa mil ki se ka ke ko ek toot han mat wo hun hum kam ye".split(" "));
const words = (t: string) => t.toLowerCase().match(/[a-z]+/g) || [];

/** Is this Hindi in English letters, like "mujhe price batao"? */
export function isHinglish(text: string): boolean {
  const w = words(text);
  const sure = w.filter((x) => HINDI[x] && !BOTH.has(x)).length, any = w.filter((x) => HINDI[x]).length;
  return sure > 0 && (sure >= 2 || any / w.length >= 0.4);
}
/** The known words in Hindi letters; names and English words stay as they are. */
export const toHindiLetters = (text: string) => text.replace(/[A-Za-z]+/g, (w) => HINDI[w.toLowerCase()] || w);

const COMMON: Record<string, string> = {
  es: "el la los las que de en por para con una un es está hola gracias cuánto precio quiero tienen puede usted buenos días no sí mi su",
  fr: "le la les des est une un je vous nous bonjour merci combien prix pour avec dans que qui pas oui mon votre",
  pt: "o a os as que de em por para com uma um é está olá obrigado quanto preço quero você não sim meu bom dia",
  de: "der die das und ist ein eine ich sie wir hallo danke wie viel preis für mit nicht ja mein ihr bitte",
  it: "il la gli che di per con una un è ciao grazie quanto prezzo voglio non sì mio buongiorno",
  id: "yang dan di ini itu saya anda berapa harga terima kasih tidak apa ada bisa untuk dengan mau kapan",
  tr: "ve bir bu ne için merhaba teşekkürler fiyat kaç var yok istiyorum değil nasıl",
  nl: "de het een en is ik jij wij hallo bedankt hoeveel prijs voor met niet ja mijn",
  vi: "là và có không của tôi bạn giá bao nhiêu cảm ơn xin chào",
  sw: "na ya wa ni habari asante bei gani nataka hapana ndiyo",
  en: "the is are you i we to and of in it for please what how when where can my your this that price order hello hi thanks thank yes no do does have want need",
};

/** The language code, "hi" also for Hindi in English letters, "" when there is nothing to translate. */
export function languageOf(text: string): string {
  const t = text.replace(/https?:\/\/\S+|\S+@\S+/g, " ");
  const latin = (t.match(/[A-Za-zÀ-ɏ]/g) || []).length;
  const [best, code] = SCRIPTS.map(([r, c]) => [(t.match(r) || []).length, c] as [number, string]).sort((a, b) => b[0] - a[0])[0];
  if (!latin && !best) return "";
  if (best * 1.5 >= latin) {
    // Japanese also uses Chinese signs; Urdu and Persian have letters Arabic has not
    if (code === "zh" && /[\u3040-\u30FF]/.test(t)) return "ja";
    if (code === "ar") return /[\u0679\u0688\u0691\u06BA\u06D2]/.test(t) ? "ur" : /[\u067E\u0686\u0698\u06AF]/.test(t) ? "fa" : "ar";
    if (code === "hi" && /(^|\s)(आहे|आहेत|मला|आणि|नाही|तुम्ही|तुमचा|काय|कधी|पाहिजे)(?=\s|[.?!,]|$)/.test(t)) return "mr";
    if (code === "hi" && /(^|\s)(छ|छन्|हुन्छ|तपाईं|मलाई|कति)(?=\s|[.?!,।]|$)/.test(t)) return "ne";
    return code;
  }
  if (isHinglish(t)) return "hi";
  const w = t.toLowerCase().match(/[a-zà-ɏ]+/g) || [];
  const score = Object.entries(COMMON).map(([c, list]) => { const set = new Set(list.split(" ")); return [w.filter((x) => set.has(x)).length, c] as [number, string]; }).sort((a, b) => b[0] - a[0] || (a[1] === "en" ? -1 : 1));
  return score[0][0] >= 1 && score[0][0] / Math.max(1, w.length) >= 0.2 ? score[0][1] : "en";
}
