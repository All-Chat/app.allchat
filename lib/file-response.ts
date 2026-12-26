/** Sends one saved file to the browser, with a name that has the right ending, so Windows and phones can open it. */
const ENDING: Record<string, string> = {
  "application/pdf": "pdf", "text/plain": "txt", "text/csv": "csv", "application/zip": "zip", "application/msword": "doc", "application/vnd.ms-excel": "xls", "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx", "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4", "video/3gpp": "3gp", "video/quicktime": "mov", "video/webm": "webm",
  "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/aac": "aac", "audio/amr": "amr", "audio/wav": "wav", "audio/webm": "webm",
};
const bare = (mime: string) => (mime || "").split(";")[0].trim().toLowerCase();

export function fileName(wanted: string, mime: string): string {
  const end = ENDING[bare(mime)] || "";
  const name = String(wanted || "").replace(/[\u0000-\u001f\u007f\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(-150).replace(/^\.+/, "") || "file";
  return /\.[a-z0-9]{1,5}$/i.test(name) || !end ? name : `${name}.${end}`;
}

/** Only these are safe to open on our own address; a web page or drawing sent by a stranger is always saved instead. */
const mayOpen = (mime: string) => /^(image\/(jpeg|png|webp|gif)|video\/|audio\/|application\/pdf$)/.test(bare(mime));

export function fileResponse(bytes: Uint8Array, mime: string, wanted: string, download: boolean, range?: string | null): Response {
  const type = mime || "application/octet-stream", name = fileName(wanted, type), size = bytes.length;
  const headers: Record<string, string> = {
    "Content-Type": type,
    "Content-Disposition": `${download || !mayOpen(type) ? "attachment" : "inline"}; filename="${name.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name.toWellFormed()).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
    "Cache-Control": "private, max-age=3600",
    "Accept-Ranges": "bytes",
  };
  // Videos and voice notes are asked for in parts; iPhones play nothing without this
  const m = /^bytes=(\d*)-(\d*)$/.exec(range || "");
  if (m && (m[1] || m[2]) && size) {
    const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), to = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (from > to || from >= size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    return new Response(new Uint8Array(bytes.subarray(from, to + 1)), { status: 206, headers: { ...headers, "Content-Range": `bytes ${from}-${to}/${size}`, "Content-Length": String(to - from + 1) } });
  }
  return new Response(new Uint8Array(bytes), { headers: { ...headers, "Content-Length": String(size) } });
}
