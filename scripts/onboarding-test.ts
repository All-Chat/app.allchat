/** The WhatsApp onboarding form.  Run: npx tsx scripts/onboarding-test.ts */
import assert from "node:assert/strict";
import { FIELDS, FILE_FIELDS, fileProblem, readAnswers } from "../lib/onboarding";
import { paperType } from "../lib/onboarding-files";
import OnboardingRequest from "../models/OnboardingRequest";

const good: Record<string, unknown> = {};
for (const f of FIELDS) if (!f.optional) good[f.key] = f.type === "select" ? f.options!.at(-1) : f.type === "email" ? "a@b.in" : f.type === "url" ? "www.shop.in/page" : f.type === "phone" ? "+919876543210" : "Test";
const wrong = (change: object) => { const r = readAnswers({ ...good, ...change }); return "key" in r ? r.key : ""; };
const right = (change: object) => { const r = readAnswers({ ...good, ...change }); assert("answers" in r, JSON.stringify(r)); return r.answers; };

assert.equal(right({}).waNumber, "919876543210");
assert.equal(new OnboardingRequest({ answers: right({}) }).validateSync(), undefined);
for (const f of FIELDS) if (!f.optional) assert.equal(wrong({ [f.key]: "" }), f.key);
assert.equal(wrong({ email: "a@b" }), "email");
assert.equal(wrong({ waNumber: "+9198" }), "waNumber");
assert.equal(wrong({ industry: "Nothing" }), "industry");
assert.equal(wrong({ name: { $gt: "" } }), "name");
for (const v of ["shop", "javascript:alert(1)", "https://a b.in", "http://127.0.0.1/", "ftp://shop.in"]) assert.equal(wrong({ privacyUrl: v }), "privacyUrl", v);
assert.equal(right({ website: "shop.in" }).website, "https://shop.in/");
assert.equal(right({ termsUrl: "http://shop.in/terms?a=1" }).termsUrl, "http://shop.in/terms?a=1");
assert.equal(right({ $where: "1" }).$where, undefined);
assert("key" in readAnswers(null));
// Files
const gst = FILE_FIELDS.find((f) => f.key === "gstFile")!, logo = FILE_FIELDS.find((f) => f.key === "logoFile")!;
assert.equal(fileProblem(gst, { name: "GST.PDF", size: 10 }), "");
assert(fileProblem(gst, { name: "a.exe", size: 10 }) && fileProblem(gst, { name: "a.pdf", size: 0 }) && fileProblem(gst, { name: "a.pdf", size: 6e6 }) && fileProblem(logo, { name: "a.pdf", size: 10 }));
assert.equal(paperType(Buffer.from("%PDF-1.7 test file")), "application/pdf");
assert.equal(paperType(Buffer.from("<html><script>alert(1)</script></html>")), "");
assert.equal(right({ gstFile: "x" }).gstFile, undefined);
console.log("ok");
process.exit(0);
