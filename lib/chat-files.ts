/** What Live Chat can send, by the ending of the file. Sizes are WhatsApp's. Safe for the browser. */
const MB = 1024 * 1024;
const TYPES: Record<string, string> = {
  pdf: "application/pdf", txt: "text/plain", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
export const CHAT_ACCEPT = `image/jpeg,image/png,video/mp4,video/3gpp,audio/*,${Object.keys(TYPES).map((e) => `.${e}`).join(",")}`;
export const endingOf = (name: string) => /\.([a-z0-9]{1,5})$/i.exec(name.trim())?.[1].toLowerCase() || "";

/** The type to send it with, or why it can't be sent. */
export function chatFile(name: string, type: string, size: number): { mime: string } | { error: string } {
  const doc = TYPES[endingOf(name)];
  const same: Record<string, string> = { "audio/x-m4a": "audio/mp4", "audio/m4a": "audio/mp4", "audio/mp3": "audio/mpeg", "image/jpg": "image/jpeg" };
  const given = (type || "").split(";")[0].toLowerCase();
  const mime = doc || same[given] || given;
  const tooBig = (most: number) => (size > most * MB ? { error: `This file is too big for WhatsApp. The most is ${most} MB.` } : null);
  if (!size) return { error: "This file is empty." };
  if (doc) return tooBig(100) || { mime };
  if (mime === "image/jpeg" || mime === "image/png") return tooBig(5) || { mime };
  if (mime === "video/mp4" || mime === "video/3gpp") return tooBig(16) || { mime };
  if (/^audio\/(ogg|mpeg|mp4|aac|amr)$/.test(mime)) return tooBig(16) || { mime: same[given] ? mime : type };
  if (/^image\//.test(mime)) return { error: "WhatsApp only takes JPG and PNG photos." };
  if (endingOf(name) === "csv") return { error: "WhatsApp does not take CSV files. Please save it as Excel (.xlsx) first." };
  return { error: "WhatsApp does not take this kind of file. You can send photos, videos, audio, PDF, Word, Excel, PowerPoint and text files." };
}
