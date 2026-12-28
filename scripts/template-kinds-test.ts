/* Run: npx tsx scripts/template-kinds-test.ts */
import assert from "node:assert/strict";
import { boxesIn, cleanPayment, codeComponents, paise, paymentButton } from "../lib/template-kinds";
import { libraryCard } from "../lib/template-library-card";

assert.equal(paise("₹1,250.50"), 125050);
assert.equal(paise("Rs. 99"), 9900);
for (const bad of ["", "abc", "0", "-5", "12.345", "500001", "9876543210"]) assert.equal(paise(bad), null, bad);

const seller = { name: "Shop", address: "1 Road", city: "Delhi", postal: "110001" };
const base = { item: "Fee", gateway: "razorpay", configuration: "main", seller };
assert.equal(typeof cleanPayment({ ...base }, "Hi"), "string");
assert.equal(typeof cleanPayment({ ...base, amountBox: 3 }, "Pay {{2}}"), "string");
const fixed: any = cleanPayment({ ...base, amount: "500" }, "Hi");
const order = (b: any) => b.parameters[0].action.order_details;
assert.equal(order(paymentButton(fixed, [], 0, "r1")).total_amount.value, 50000);
const own: any = cleanPayment({ ...base, amountBox: 2 }, "Hi {{1}}, pay {{2}} for {{3}}");
assert.equal(order(paymentButton(own, ["A", "750", "123"], 3, "r2")).order.subtotal.value, 75000);
// One empty box: the amount could be another box, so nothing is sent
assert.throws(() => paymentButton(own, ["750", "123"], 3, "r3"));
assert.throws(() => paymentButton(own, ["A", "soon", "123"], 3, "r4"));

assert.equal(boxesIn("{{1}} and {{3}}"), 3);
assert.equal(boxesIn(""), 0);

const old: any = codeComponents([{ type: "FOOTER", code_expiration_minutes: 5 }]);
assert.deepEqual(old, [{ type: "BODY", add_security_recommendation: true }, { type: "FOOTER", code_expiration_minutes: 5 }, { type: "BUTTONS", buttons: [{ type: "OTP", otp_type: "COPY_CODE" }] }]);
assert.equal(typeof codeComponents([{ type: "FOOTER", code_expiration_minutes: 91 }]), "string");
const tap = (x: any) => codeComponents([{ type: "BODY", add_security_recommendation: false }, { type: "BUTTONS", buttons: [{ otp_type: "ONE_TAP", ...x }] }]);
assert.equal(typeof tap({}), "string");
assert.equal(typeof tap({ supported_apps: [{ package_name: "app", signature_hash: "K8a/AINcGX7" }] }), "string");
assert.equal((tap({ supported_apps: [{ package_name: "com.example.app", signature_hash: "K8a/AINcGX7" }] }) as any)[0].add_security_recommendation, false);
assert.equal(typeof tap({ otp_type: "ZERO_TAP", supported_apps: [{ package_name: "com.example.app", signature_hash: "K8a/AINcGX7" }] }), "string");

const card = libraryCard({ id: 1, name: "order_1", language: "en_US", category: "UTILITY", body: "Hi {{1}}, order {{2}}", body_params: ["Jim", "#5"], industry: ["E_COMMERCE"], buttons: [{ type: "URL", text: "Track" }] })!;
assert.equal(card.example, "Hi Jim, order #5");
assert.equal(card.usable, true);
assert.equal(libraryCard({ name: "x", body: "a", buttons: [{ type: "FLOW" }] })!.usable, false);
assert.equal(libraryCard({ name: "x" }), null);
// What is really sent, with the database replaced
import Form from "../models/Form";
import PaymentRequest from "../models/PaymentRequest";
import Template from "../models/Template";
import { buildCommerceComponentsForTemplate } from "../lib/commerce";
import { formShape } from "../lib/template-kinds";
const found = (doc: any) => { const q: any = { sort: () => q, select: () => q, lean: async () => doc }; return () => q; };
const to = { phoneNumberId: "1", phone: "919800000000" };
async function sending() {
  const form = { fields: [{ label: "Name", type: "text", required: true }] };
  const body = (text: string) => [{ type: "BODY", text }];
  (Form as any).findOne = found(form);
  (Template as any).findOne = found({ components: body("Hi {{1}}"), commerce: { kind: "FLOW", formId: "f", formShape: formShape(form) } });
  const flow = (await buildCommerceComponentsForTemplate("u", "t_flow", ["Asha"], { ...to, header: { type: "header" } }))!.components;
  assert.deepEqual(flow.map((c) => c.type), ["header", "body", "button"]);
  assert.match(flow[2].parameters[0].action.flow_token, /^form:f:[0-9a-f]{12}$/);
  // A changed form: its answers would be saved under the wrong questions
  (Form as any).findOne = found({ fields: [...form.fields, { label: "Age", type: "number" }] });
  await assert.rejects(buildCommerceComponentsForTemplate("u", "t_changed", ["Asha"], to));

  (Template as any).findOne = found({ components: body("Hi {{1}}, pay {{2}} for {{3}}"), commerce: { kind: "ORDER_DETAILS", payment: own } });
  const pay = async () => order((await buildCommerceComponentsForTemplate("u", "t_pay", ["Asha", "750", "123"], to))!.components[1]);
  const [one, two] = [await pay(), await pay()];
  assert.equal(one.total_amount.value, 75000);
  assert.notEqual(one.reference_id, two.reference_id);
  assert.ok(one.reference_id.length <= 35);
  await assert.rejects(buildCommerceComponentsForTemplate("u", "t_pay", ["750", "123"], to));
  // The campaign worker first asks, without a person, whether there is a setup
  assert.deepEqual((await buildCommerceComponentsForTemplate("u", "t_pay"))!.components, []);

  (Template as any).findOne = found({ components: body("Sent"), commerce: { kind: "ORDER_STATUS", orderState: "shipped" } });
  (PaymentRequest as any).findOne = found({ reference: "pay_1" });
  assert.deepEqual((await buildCommerceComponentsForTemplate("u", "t_state", [], to))!.components[0].parameters[0].order_status, { reference_id: "pay_1", order: { status: "shipped" } });
  (PaymentRequest as any).findOne = found(null);
  await assert.rejects(buildCommerceComponentsForTemplate("u", "t_state", [], to));
}
sending().then(() => console.log("template kinds: all good"), (e) => { console.error(e); process.exitCode = 1; });
