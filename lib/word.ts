/** Compares a whole message with a word: "Stop!", "STOP." and "stop" are the same. "please stop calling" is not. Safe for the browser. */
export const wordOf = (text: unknown) =>
  String(text ?? "").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

export const sameWord = (word: string, list: unknown) => !!word && Array.isArray(list) && list.some((w) => wordOf(w) === word);

/** Words typed by the user, separated by commas or lines. */
export const cleanWords = (raw: unknown, most = 15): string[] => {
  const list = (Array.isArray(raw) ? raw : String(raw ?? "").split(/[,\n]/)).map(wordOf).filter((w) => w && w.length <= 40);
  return [...new Set(list)].slice(0, most);
};
