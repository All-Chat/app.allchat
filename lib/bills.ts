/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * GST bills for "Add balance" and plans: numbered when the payment is confirmed and made as a PDF, to open or download.
 * AllChat's company details are filled in by the admin (Admin Panel → Bills).
 */
import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import BillingProfile from "@/models/BillingProfile";
import RechargeOrder from "@/models/RechargeOrder";
import { TERM_NAME } from "@/lib/plan-features";
import { amountInWords, financialYear, stateName, taxSplit } from "@/lib/gst";

const ID = "allchat";

export const billingProfile = (): Promise<any> => BillingProfile.findById(ID).lean();
/** Without these a legal bill can't be made, so customers can't add balance yet. */
export const sellerReady = (p: any) => !!(p?.seller?.name && p.seller.gstin && p.seller.address);
export const saveProfile = (set: Record<string, unknown>) => BillingProfile.updateOne({ _id: ID }, { $set: set }, { upsert: true });

// ------------------------------ The bill ------------------------------

/** Gives a paid order its bill number, once. Returns the order. */
export async function makeBill(orderId: string): Promise<any> {
  const now = new Date();
  const order: any = await RechargeOrder.findOneAndUpdate(
    { orderId, status: "paid", billNo: "", buyer: { $exists: true }, $or: [{ billLock: null }, { billLock: { $lt: new Date(now.getTime() - 120_000) } }] },
    { $set: { billLock: now } },
    { returnDocument: "after" },
  ).lean();
  if (!order) return RechargeOrder.findOne({ orderId }).lean();
  const profile = await billingProfile();
  if (!sellerReady(profile)) return order;
  const year = financialYear(new Date(order.paidAt));
  const next: any = await BillingProfile.findOneAndUpdate({ _id: ID }, { $inc: { [`last.${year}`]: 1 } }, { returnDocument: "after" }).lean();
  const billNo = `${profile.prefix || "AC"}/${year}/${String(next.last[year]).padStart(4, "0")}`;
  return RechargeOrder.findOneAndUpdate({ orderId, billNo: "" }, { $set: { billNo, seller: profile.seller, billLock: null } }, { returnDocument: "after" }).lean();
}

const rs = (n: number) => `Rs. ${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d: Date | string) => new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });

const PRODUCT_LINE = "AllChat, a product of The Real Leads";

/** The logo for the bill. Without the file the bill shows the name instead. */
let logoFile: Buffer | null | undefined;
function logo(): Buffer | null {
  if (logoFile === undefined)
    try {
      logoFile = fs.readFileSync(path.join(process.cwd(), "public", "allchat-logo.png"));
    } catch {
      logoFile = null;
    }
  return logoFile;
}

export function billPdf(o: any): Promise<Buffer> {
  return new Promise((done, bad) => {
    const doc = new PDFDocument({ size: "A4", margin: 0, info: { Title: `Tax Invoice ${o.billNo}`, Author: o.seller.name } });
    const parts: Buffer[] = [];
    doc.on("data", (x: Buffer) => parts.push(x));
    doc.on("end", () => done(Buffer.concat(parts)));
    doc.on("error", bad);

    const dark = "#0f172a", text = "#334155", grey = "#64748b", line = "#e2e8f0", soft = "#f8fafc", green = "#059669", mint = "#ecfdf5";
    const L = 44, R = 551, W = R - L, PAGE_W = 595.28, PAGE_H = 841.89;
    const bold = (size: number, color = dark) => doc.font("Helvetica-Bold").fontSize(size).fillColor(color);
    const normal = (size: number, color = text) => doc.font("Helvetica").fontSize(size).fillColor(color);
    const sellerState = o.seller.gstin.slice(0, 2);
    const tax = taxSplit(o.gst, sellerState, o.buyer.state);
    const isPlan = o.kind === "plan" && !!o.plan;

    // ---------- top: soft green head with the logo's dots
    doc.rect(0, 0, PAGE_W, 128).fill(mint);
    doc.rect(0, 0, PAGE_W, 5).fill(green);
    doc.save().opacity(0.13);
    for (const [x, y, r, c] of [[238, 98, 20, "#00ce6d"], [276, 66, 15, "#ff6b00"], [314, 42, 11, "#ffcc00"], [347, 36, 7.5, "#ff0000"], [372, 52, 5, "#6699ff"]] as [number, number, number, string][]) doc.circle(x, y, r).fill(c);
    doc.restore();
    const img = logo();
    if (img) doc.image(img, L, 34, { width: 142 });
    else bold(26).text("AllChat", L, 48);
    bold(23).text("TAX INVOICE", 330, 40, { width: R - 330, align: "right" });
    normal(10.5, grey).text(o.billNo, 330, 69, { width: R - 330, align: "right" });
    doc.roundedRect(R - 58, 89, 58, 21, 10.5).fill(green);
    bold(10, "#ffffff").text("PAID", R - 58, 95.5, { width: 58, align: "center" });

    // ---------- three facts
    let y = 150;
    const facts: [string, string][] = [["Bill date", day(o.paidAt)], ["Paid with", "Razorpay (online)"], ["Payment ID", o.paymentId]];
    facts.forEach(([k, v], i) => {
      const x = L + (i * W) / 3;
      normal(8.5, grey).text(k, x, y, { width: W / 3 - 10 });
      bold(10.5).text(v, x, y + 13, { width: W / 3 - 8, height: 14, ellipsis: true });
    });
    y += 46;

    // ---------- from and to
    const cw = (W - 16) / 2;
    const people = [
      { head: "FROM", name: o.seller.name, rows: [o.seller.address, `GSTIN: ${o.seller.gstin}`, `State: ${stateName(sellerState)} (${sellerState})`, o.seller.email, o.seller.phone] },
      { head: "BILL TO", name: o.buyer.name, rows: [o.buyer.address, o.buyer.gstin ? `GSTIN: ${o.buyer.gstin}` : "", `Place of supply: ${stateName(o.buyer.state)} (${o.buyer.state})`] },
    ].map((p) => ({ ...p, body: p.rows.filter(Boolean).join("\n") }));
    // Measured first: measuring also changes the font
    const measured = people.map((p) => {
      const nameH = bold(12).heightOfString(p.name, { width: cw - 32 });
      return { ...p, nameH, bodyH: normal(9.5).heightOfString(p.body, { width: cw - 32, lineGap: 3 }) };
    });
    const cardH = Math.max(...measured.map((p) => 32 + p.nameH + 7 + p.bodyH + 13));
    measured.forEach((p, i) => {
      const x = L + i * (cw + 16);
      doc.roundedRect(x, y, cw, cardH, 10).fillAndStroke(soft, line);
      bold(8.5, green).text(p.head, x + 16, y + 16, { characterSpacing: 0.8 });
      bold(12).text(p.name, x + 16, y + 32, { width: cw - 32 });
      normal(9.5).text(p.body, x + 16, y + 32 + p.nameH + 7, { width: cw - 32, lineGap: 3 });
    });
    y += cardH + 24;

    // ---------- what was bought
    doc.roundedRect(L, y, W, 30, 8).fill(dark);
    bold(9.5, "#ffffff").text("Description", L + 16, y + 10.5).text("SAC", 340, y + 10.5, { width: 70 }).text("Amount", 430, y + 10.5, { width: R - 446, align: "right" });
    y += 44;
    bold(11).text(isPlan ? `AllChat ${o.plan.name} plan, ${TERM_NAME[o.plan.months || 12]}` : "AllChat balance recharge", L + 16, y, { width: 270 });
    normal(9, grey).text(isPlan ? `${day(o.plan.from)} to ${day(o.plan.to)}${o.plan.credit ? `. Price ${rs(o.plan.price)} less ${rs(o.plan.credit)} for unused days` : ""}` : "Added to the account balance for messages", L + 16, y + 16, { width: 270 });
    if (isPlan && o.plan.credit) y += 10;
    const off = o.coupon?.lost ? 0 : Number(o.discount) || 0;
    normal(10.5).text(o.seller.sac || "-", 340, y + 1, { width: 70 });
    bold(11).text(rs(o.amount + off), 430, y + 1, { width: R - 446, align: "right" });
    if (off) {
      y += 36;
      normal(10.5, green).text(`Coupon ${o.coupon?.code || ""} (${o.coupon?.percent || 0}% off${o.coupon?.most ? `, at most ${rs(o.coupon.most)}` : ""})`, L + 16, y, { width: 320 });
      bold(11, green).text(`- ${rs(off)}`, 430, y, { width: R - 446, align: "right" });
      y -= 12;
    }
    y += 42;
    doc.moveTo(L, y).lineTo(R, y).lineWidth(1).strokeColor(line).stroke();
    y += 16;

    // ---------- the sum on the right, the words on the left
    const X = 318, half = o.gstPercent / 2;
    const top = y;
    const rows: [string, string][] = [["Taxable value", rs(o.amount)], ...((tax.igst || !o.gst ? [[`IGST ${o.gstPercent}%`, rs(tax.igst)]] : [[`CGST ${half}%`, rs(tax.cgst)], [`SGST ${half}%`, rs(tax.sgst)]]) as [string, string][])];
    for (const [k, v] of rows) {
      normal(10.5, grey).text(k, X + 16, y, { width: 100 });
      normal(10.5, dark).text(v, X + 100, y, { width: R - X - 116, align: "right" });
      y += 21;
    }
    y += 5;
    doc.roundedRect(X, y, R - X, 42, 10).fill(green);
    bold(11.5, "#ffffff").text("Total paid", X + 16, y + 15.5, { width: 80 });
    bold(15, "#ffffff").text(rs(o.total), X + 90, y + 13.5, { width: R - X - 106, align: "right" });
    normal(8.5, grey).text("Amount in words", L, top, { width: 240 });
    bold(10.5).text(amountInWords(o.total), L, top + 14, { width: 240, lineGap: 2 });
    y += 42 + 30;

    // ---------- thank you (left out when very long addresses need the room)
    if (y + 50 < PAGE_H - 84) {
      doc.roundedRect(L, y, W, 50, 10).fill(mint);
      bold(11, green).text("Thank you for your payment!", L + 16, y + 11, { width: W - 32 });
      normal(9.5).text(`${isPlan ? `Your ${o.plan.name} plan is active until ${day(o.plan.to)}.` : `${rs(o.amount + off)} was added to your AllChat balance.`}${o.seller.email ? ` Questions? Write to ${o.seller.email}` : ""}`, L + 16, y + 28, { width: W - 32, height: 12, ellipsis: true });
    }

    // ---------- foot
    normal(8.5, grey).text("This bill was made by a computer and needs no signature.", L, PAGE_H - 74, { width: W, align: "center", lineBreak: false });
    doc.rect(0, PAGE_H - 48, PAGE_W, 48).fill(dark);
    ["#00ce6d", "#ff6b00", "#ffcc00", "#ff0000", "#6699ff"].forEach((c, i) => doc.circle(PAGE_W / 2 - 24 + i * 12, PAGE_H - 36, 2.6).fill(c));
    bold(10.5, "#ffffff").text(PRODUCT_LINE, 0, PAGE_H - 25, { width: PAGE_W, align: "center", lineBreak: false });
    doc.end();
  });
}

/** Paid orders that have no bill number yet, e.g. because the server stopped in between. */
export async function makeMissingBills(): Promise<number> {
  if (!sellerReady(await billingProfile())) return 0;
  const waiting: any[] = await RechargeOrder.find({ status: "paid", billNo: "", buyer: { $exists: true } }).sort({ paidAt: 1 }).limit(20).select("orderId").lean();
  for (const w of waiting) await makeBill(w.orderId);
  return waiting.length;
}
