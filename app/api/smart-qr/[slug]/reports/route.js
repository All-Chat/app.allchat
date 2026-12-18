import mongoose from "mongoose";
import SmartQRCustomer from "@/models/SmartQRCustomer";
import SmartQREvent from "@/models/SmartQREvent";
import { loadOwned, json, fail, customerStatus } from "@/lib/smartqr";

const DAY = 86400000;
const guest = (id) => `Guest #${String(id || "").slice(-4).toUpperCase()}`;
const IST = 5.5 * 3600000; // busy hours are shown in Indian time

// Owner reports. ?days=7|30|90|365   or   ?customer=<id> for one person's history.
export async function GET(req, { params }) {
  const { slug } = await params;
  try {
    const { qr, error } = await loadOwned(slug);
    if (error) return error;
    const sp = new URL(req.url).searchParams;
    const linkName = Object.fromEntries((qr.links || []).map((l) => [l.id, { label: l.label, type: l.type }]));
    const linkOf = (id) => linkName[id] || { label: "Removed link", type: "link" };

    const cid = sp.get("customer");
    if (cid) {
      if (!mongoose.isValidObjectId(cid)) return fail("Bad customer id");
      const c = await SmartQRCustomer.findOne({ _id: cid, qr: qr._id }).lean();
      if (!c) return fail("Customer not found", 404);
      const ev = await SmartQREvent.find({ qr: qr._id, customer: c._id }).sort({ at: -1 }).limit(300).lean();
      const taps = {};
      ev.filter((e) => e.type === "click").forEach((e) => { taps[e.linkId] = (taps[e.linkId] || 0) + 1; });
      return json({
        success: true,
        customer: {
          id: String(c._id), name: c.name || guest(c._id), phone: c.phone || "", extra: c.extra || {}, visits: c.visits, stamps: c.stamps,
          totalStamps: c.totalStamps, rewardsRedeemed: c.rewardsRedeemed, firstVisit: c.firstVisit, lastVisit: c.lastVisit,
          status: customerStatus(c),
        },
        taps: Object.entries(taps).map(([id, n]) => ({ id, n, ...linkOf(id) })).sort((a, b) => b.n - a.n),
        events: ev.map((e) => ({ type: e.type, at: e.at, device: e.device, by: e.by, first: e.firstVisit, check: e.check, distance: e.distance, prize: e.prize, link: e.linkId ? linkOf(e.linkId) : null })),
      });
    }

    const days = [7, 30, 90, 365].includes(Number(sp.get("days"))) ? Number(sp.get("days")) : 30;
    const now = Date.now();
    const events = await SmartQREvent.find({ qr: qr._id, at: { $gte: new Date(now - days * DAY) } }).sort({ at: -1 }).limit(50000).lean();
    const ids = [...new Set(events.map((e) => String(e.customer || "")).filter(Boolean))];
    const people = await SmartQRCustomer.find({ _id: { $in: ids } }, { name: 1, visits: 1 }).lean();
    const P = Object.fromEntries(people.map((p) => [String(p._id), p]));
    const nameOf = (id) => (id ? P[id]?.name || guest(id) : "Unknown visitor");

    const keys = [];
    for (let i = days - 1; i >= 0; i--) keys.push(new Date(now - i * DAY).toISOString().slice(0, 10));
    const daily = Object.fromEntries(keys.map((d) => [d, { date: d, scans: 0, people: new Set(), taps: 0, newPeople: 0 }]));
    const hours = Array(24).fill(0);
    const weekdays = Array(7).fill(0);
    const devices = {};
    const perLink = {};
    const scanners = new Set();
    const giftsWon = {};
    let scans = 0, taps = 0, stamps = 0, rewards = 0, newPeople = 0, unchecked = 0;

    for (const e of events) {
      const d = new Date(e.at);
      const key = d.toISOString().slice(0, 10);
      const cust = e.customer ? String(e.customer) : "";
      if (e.type === "scan") {
        scans++;
        if (cust) scanners.add(cust);
        if (daily[key]) { daily[key].scans++; if (cust) daily[key].people.add(cust); if (e.firstVisit) daily[key].newPeople++; }
        const local = new Date(d.getTime() + IST);
        hours[local.getUTCHours()]++;
        weekdays[local.getUTCDay()]++;
        devices[e.device || "Other"] = (devices[e.device || "Other"] || 0) + 1;
        if (e.firstVisit) newPeople++;
      } else if (e.type === "click") {
        taps++;
        if (daily[key]) daily[key].taps++;
        const L = (perLink[e.linkId] ||= { id: e.linkId, ...linkOf(e.linkId), taps: 0, who: {} });
        L.taps++;
        const w = (L.who[cust || "anon"] ||= { id: cust || null, name: nameOf(cust), count: 0, last: e.at });
        w.count++;
      } else if (e.type === "stamp") { stamps++; if (e.check === "none") unchecked++; }
      else if (e.type === "reward") rewards++;
      else if (e.type === "spin" && e.prize) giftsWon[e.prize] = (giftsWon[e.prize] || 0) + 1;
    }

    const links = (qr.links || [])
      .map((l) => perLink[l.id] || { id: l.id, label: l.label, type: l.type, taps: 0, who: {} })
      .concat(Object.values(perLink).filter((x) => !linkName[x.id]))
      .map(({ who, ...l }) => ({ ...l, people: Object.values(who).sort((a, b) => b.count - a.count) }))
      .sort((a, b) => b.taps - a.taps);

    return json({
      success: true,
      days,
      totals: {
        scans, people: scanners.size, newPeople,
        returning: [...scanners].filter((id) => (P[id]?.visits || 0) > 1).length,
        taps, stamps, unchecked, rewards, tapRate: scans ? Math.round((taps / scans) * 100) : 0,
      },
      daily: Object.values(daily).map((d) => ({ date: d.date, scans: d.scans, people: d.people.size, taps: d.taps, newPeople: d.newPeople })),
      hours,
      weekdays,
      devices,
      giftsWon: Object.entries(giftsWon).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n),
      links,
      activity: events.slice(0, 300).map((e) => ({
        type: e.type, at: e.at, device: e.device, by: e.by, first: e.firstVisit, check: e.check, distance: e.distance, prize: e.prize,
        customer: e.customer ? String(e.customer) : null,
        name: nameOf(e.customer ? String(e.customer) : ""),
        link: e.linkId ? linkOf(e.linkId) : null,
      })),
    });
  } catch (err) {
    console.error("SMARTQR REPORTS:", err);
    return fail("Server error", 500);
  }
}
