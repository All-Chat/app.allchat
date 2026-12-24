/** Companies picked for an ad before, found again by name or by initials ("trl" = The Real Leads). */
import SavedPlace from "@/models/SavedPlace";
import { similar, sound, words } from "@/lib/fuzzy";
import type { PlaceHit } from "@/lib/places";

const MAX = 300;

export function matchesPlace(typed: string, name: string) {
  const want = words(typed);
  const have = words(name);
  if (!want.length || !have.length) return false;
  if (want.length === 1 && want[0].length >= 2 && have.map((w) => w[0]).join("").startsWith(want[0])) return true;
  return want.every((q) => have.some((w) => w.startsWith(q) || similar(q, sound(q), w, sound(w)) >= 0.7));
}

export async function findSaved(ownerId: string, typed: string): Promise<PlaceHit[]> {
  const all = await SavedPlace.find({ userId: ownerId }).sort({ updatedAt: -1 }).limit(MAX).lean();
  return all
    .filter((p) => matchesPlace(typed, p.name))
    .slice(0, 4)
    .map((p) => ({ key: `custom:saved:${p._id}`, type: "custom", name: p.name, label: [p.name, p.detail].filter(Boolean).join(", "), detail: p.detail ? `${p.detail} · used before` : "Used before", lat: p.lat, lng: p.lng, source: "saved" }));
}

/** One entry per company and neighbourhood, so branches in other towns stay separate. */
export async function savePlace(ownerId: string, name: string, detail: string, lat: number, lng: number) {
  const plain = words(name).join(" ");
  if (!plain) return;
  const nameKey = `${plain}|${lat.toFixed(2)},${lng.toFixed(2)}`;
  await SavedPlace.updateOne({ userId: ownerId, nameKey }, { $set: { name, detail, lat, lng } }, { upsert: true });
}
