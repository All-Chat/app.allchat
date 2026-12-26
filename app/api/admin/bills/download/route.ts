/* eslint-disable @typescript-eslint/no-explicit-any */
/** All bills of a month for the AllChat admin: ?month=2026-12&type=zip (PDFs) or type=excel (a list for the accountant). */
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { billPdf } from "@/lib/bills";
import { billQuery, monthOk } from "@/lib/bill-search";
import { stateName, taxSplit } from "@/lib/gst";
import { TERM_NAME } from "@/lib/plan-features";
import { connectDB } from "@/lib/mongodb";
import { isAdminRequest } from "@/lib/platform-admin-server";
import RechargeOrder from "@/models/RechargeOrder";

export const runtime = "nodejs";
export const maxDuration = 120;
const MOST = 3000;

const send = (body: Uint8Array, name: string, type: string) =>
  new Response(new Uint8Array(body), { headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store" } });

export async function GET(req: Request) {
  if (!(await isAdminRequest())) return new Response("Only the AllChat admin can download the bills. Open the Admin Panel again.", { status: 403 });
  await connectDB();
  const p = new URL(req.url).searchParams;
  const month = p.get("month") || "";
  if (!monthOk(month)) return new Response("Choose a month first.", { status: 400 });
  const bills: any[] = await RechargeOrder.find({ ...billQuery(month, ""), billNo: { $gt: "" } }).sort({ paidAt: 1 }).limit(MOST).lean();
  if (!bills.length) return new Response("There are no bills in this month.", { status: 404 });

  if (p.get("type") === "excel") {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet("Bills");
    sheet.columns = [
      { header: "Bill number", key: "no", width: 18 }, { header: "Date", key: "date", width: 13 }, { header: "Customer", key: "name", width: 30 }, { header: "Paid for", key: "what", width: 16 }, { header: "Customer GST number", key: "gstin", width: 21 },
      { header: "State", key: "state", width: 20 }, { header: "SAC", key: "sac", width: 10 }, { header: "Coupon", key: "coupon", width: 14 }, { header: "Discount", key: "discount", width: 11 }, { header: "Taxable value", key: "amount", width: 14 }, { header: "GST %", key: "pct", width: 8 },
      { header: "CGST", key: "cgst", width: 11 }, { header: "SGST", key: "sgst", width: 11 }, { header: "IGST", key: "igst", width: 11 }, { header: "Total", key: "total", width: 13 }, { header: "Payment ID", key: "pay", width: 24 },
    ];
    const sum = { amount: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };
    for (const b of bills) {
      const tax = taxSplit(b.gst, b.seller.gstin.slice(0, 2), b.buyer.state);
      sheet.addRow({ no: b.billNo, date: new Date(b.paidAt).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" }), name: b.buyer.name, what: b.kind === "plan" ? `${b.plan.name} plan, ${TERM_NAME[b.plan.months || 12]}` : "Balance", gstin: b.buyer.gstin || "", state: stateName(b.buyer.state), sac: b.seller.sac, ...(b.discount && !b.coupon?.lost ? { coupon: b.coupon?.code || "", discount: b.discount } : {}), amount: b.amount, pct: b.gstPercent, ...tax, total: b.total, pay: b.paymentId });
      sum.amount += b.amount;
      sum.cgst += tax.cgst;
      sum.sgst += tax.sgst;
      sum.igst += tax.igst;
      sum.total += b.total;
    }
    sheet.addRow({ no: "Total", ...sum }).font = { bold: true };
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    for (const k of ["discount", "amount", "cgst", "sgst", "igst", "total"]) sheet.getColumn(k).numFmt = "#,##0.00";
    return send(new Uint8Array(await book.xlsx.writeBuffer()), `Bills-${month}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  }

  const zip = new JSZip();
  for (const b of bills) zip.file(`Bill-${b.billNo.replace(/[^\w-]/g, "-")}.pdf`, await billPdf(b));
  return send(await zip.generateAsync({ type: "uint8array" }), `Bills-${month}.zip`, "application/zip");
}
