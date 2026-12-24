/**
 * Chrome and Edge record a voice note as Opus sound inside a WebM file. WhatsApp only takes Opus inside an Ogg file.
 * The sound stays as it is; only the box around it changes, so nothing is converted and no server tool is needed.
 */

/** Ogg uses its own CRC-32 (polynomial 0x04c11db7, not reflected). */
const CRC = Uint32Array.from({ length: 256 }, (_, i) => {
  let r = i << 24;
  for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
  return r >>> 0;
});
const crc = (b: Uint8Array) => b.reduce((c, x) => ((c << 8) ^ CRC[((c >>> 24) ^ x) & 255]) >>> 0, 0);

/** EBML elements that hold other elements */
const MASTERS = new Set([0x18538067, 0x1654ae6b, 0xae, 0x1f43b675, 0xa0]);
const CODEC_PRIVATE = 0x63a2;
const SIMPLE_BLOCK = 0xa3;
const BLOCK = 0xa1;

function readWebm(b: Uint8Array) {
  let head: Uint8Array | null = null;
  const packets: Uint8Array[] = [];
  const vint = (at: number, keepMark: boolean) => {
    let len = 1;
    while (len <= 8 && !(b[at] & (0x80 >> (len - 1)))) len++;
    if (len > 8 || at + len > b.length) return null;
    let value = keepMark ? b[at] : b[at] & (0xff >> len);
    let unknown = !keepMark && value === 0xff >> len;
    for (let i = 1; i < len; i++) {
      value = value * 256 + b[at + i];
      if (b[at + i] !== 0xff) unknown = false;
    }
    return { len, value, unknown };
  };
  const walk = (from: number, to: number) => {
    let at = from;
    while (at < to) {
      const id = vint(at, true);
      const size = id && vint(at + id.len, false);
      if (!id || !size) return;
      const start = at + id.len + size.len;
      // A live recording doesn't know its length: such an element goes on to the end
      const end = size.unknown ? to : Math.min(to, start + size.value);
      if (MASTERS.has(id.value)) walk(start, end);
      else if (id.value === CODEC_PRIVATE) head = b.slice(start, end);
      else if (id.value === SIMPLE_BLOCK || id.value === BLOCK) {
        const track = vint(start, false);
        if (track && end > start + track.len + 3) packets.push(b.slice(start + track.len + 3, end));
      }
      at = end;
    }
  };
  walk(0, b.length);
  return { head: head as Uint8Array | null, packets };
}

/** Length of one Opus packet in samples at 48 kHz (RFC 6716, 3.1). */
export function opusSamples(p: Uint8Array): number {
  const config = p[0] >> 3;
  const frame = config < 12 ? [480, 960, 1920, 2880][config & 3] : config < 16 ? [480, 960][config & 1] : [120, 240, 480, 960][config & 3];
  const kind = p[0] & 3;
  return frame * (kind === 0 ? 1 : kind < 3 ? 2 : p[1] & 63);
}

export function webmToOgg(webm: Uint8Array): Uint8Array {
  const { head, packets } = readWebm(webm);
  if (!head || !packets.length) throw new Error("No sound was recorded");
  const serial = (Math.random() * 0xffffffff) >>> 0;
  const pages: Uint8Array[] = [];

  const page = (list: Uint8Array[], position: number, flags: number) => {
    const lacing = list.flatMap((p) => [...Array(Math.floor(p.length / 255)).fill(255), p.length % 255]);
    const out = new Uint8Array(27 + lacing.length + list.reduce((n, p) => n + p.length, 0));
    const v = new DataView(out.buffer);
    out.set([0x4f, 0x67, 0x67, 0x53, 0, flags]);
    v.setUint32(6, position % 2 ** 32, true);
    v.setUint32(10, Math.floor(position / 2 ** 32), true);
    v.setUint32(14, serial, true);
    v.setUint32(18, pages.length, true);
    out[26] = lacing.length;
    out.set(lacing, 27);
    let at = 27 + lacing.length;
    for (const p of list) {
      out.set(p, at);
      at += p.length;
    }
    v.setUint32(22, crc(out), true);
    pages.push(out);
  };

  page([head], 0, 2);
  const vendor = new TextEncoder().encode("voice");
  const tags = new Uint8Array(16 + vendor.length);
  tags.set(new TextEncoder().encode("OpusTags"));
  new DataView(tags.buffer).setUint32(8, vendor.length, true);
  tags.set(vendor, 12);
  page([tags], 0, 0);

  let position = new DataView(head.buffer, head.byteOffset).getUint16(10, true); // the player skips this much at the start
  let group: Uint8Array[] = [];
  let parts = 0;
  packets.forEach((p, i) => {
    const need = Math.floor(p.length / 255) + 1;
    if (parts + need > 255) {
      page(group, position, 0);
      group = [];
      parts = 0;
    }
    group.push(p);
    parts += need;
    position += opusSamples(p);
    const last = i === packets.length - 1;
    // About one page a second
    if (last || group.length >= 50) {
      page(group, position, last ? 4 : 0);
      group = [];
      parts = 0;
    }
  });

  const file = new Uint8Array(pages.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of pages) {
    file.set(p, at);
    at += p.length;
  }
  return file;
}
