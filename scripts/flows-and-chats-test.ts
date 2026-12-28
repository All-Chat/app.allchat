/* eslint-disable @typescript-eslint/no-explicit-any */
/** npx tsx scripts/flows-and-chats-test.ts : Meta flows (lib/meta-flows) and the fast chat list (lib/chat-list) */
import assert from "node:assert/strict";
import { cleanScreens, flowAnswers, flowOfToken, FLOW_STARTS, metaFlowJson } from "../lib/meta-flows";
import { addRow, chatsIn, type Row } from "../lib/chat-list";

// Every ready-made flow is right, and each screen only uses data that the screen before it gave
for (const s of FLOW_STARTS) {
  const screens = cleanScreens(s.screens);
  assert.ok(Array.isArray(screens), `${s.id}: ${screens}`);
  const json = metaFlowJson(screens);
  json.screens.forEach((x: any, i) => {
    const footer = x.layout.children.at(-1), action = footer["on-click-action"], names = x.layout.children.map((c: any) => c.name).filter(Boolean);
    for (const v of Object.values<string>(action.payload)) { const [, from, name] = /^\$\{(data|form)\.(\w+)\}$/.exec(v)!; assert.ok(from === "data" ? name in x.data : names.includes(name)); }
    if (i < json.screens.length - 1) { assert.equal(action.next.name, json.screens[i + 1].id); assert.deepEqual(Object.keys(json.screens[i + 1].data), Object.keys(action.payload)); }
    else { assert.equal(action.name, "complete"); assert.equal(x.terminal, true); }
    for (const c of x.layout.children) if (["TextInput", "TextArea", "Dropdown"].includes(c.type)) assert.ok(c.label.length <= 20, c.label);
  });
}
// Mistakes are found before Meta sees them
assert.match(String(cleanScreens([{ title: "A", button: "Send", items: [{ kind: "body", text: "Hi" }] }])), /at least one question/);
assert.match(String(cleanScreens([{ title: "A", button: "Send", items: [{ kind: "radio", text: "Q", options: ["a", "a"] }] }])), /two different/);
assert.match(String(cleanScreens([{ title: "", button: "Send", items: [] }])), /title/);
// Answers come back with the words of the questions
const two = cleanScreens(FLOW_STARTS[1].screens) as any;
assert.deepEqual(flowAnswers(two, { flow_token: "x", s0_q1: "Asha", s0_q2: "a@b.in", s0_q3: true, s1_q0: ["0", "2"], s1_q1: "" }).map((x) => x.a), ["Asha", "a@b.in", "Yes", "New products, Events", ""]);
assert.deepEqual(flowAnswers(null, { flow_token: "x", screen_0_Your_name_1: "Ravi", screen_1_Pick_0: "2_Red" }), [{ q: "Your name", a: "Ravi" }, { q: "Pick", a: "Red" }]);
assert.equal(flowOfToken("flow:123456789:ab"), "123456789");
assert.equal(flowOfToken("form:64b000000000000000000000:ab"), "");

// The chat list: only people who wrote, the newest message counts, and nothing of another number
const rows = new Map<string, Row>(), add = (userId: string, phone: string, number: string, isIn: boolean, at: number) => addRow(rows, { userId, phone, number, in: isIn, at });
add("me", "911", "n1", true, 10); add("me", "911", "n1", false, 50); add("me", "911", "n1", true, 5);
add("me", "912", "n1", false, 99); add("me", "913", "n2", true, 70); add("me", "914", "", true, 60); add("mate", "915", "n1", true, 80); add("mate", "916", "", true, 90);
const match = { $or: [{ userId: { $in: ["me"] }, whatsappPhoneNumberId: { $in: [null, "", "n1"] } }, { userId: { $in: ["me", "mate"] }, whatsappPhoneNumberId: "n1" }] };
assert.deepEqual(chatsIn(rows.values(), match), [{ phone: "915", at: 80, lastIn: 80 }, { phone: "914", at: 60, lastIn: 60 }, { phone: "911", at: 50, lastIn: 10 }]);
assert.equal(chatsIn(rows.values(), { $or: [{ userId: { $in: ["me", "mate"] } }] }).length, 5);
console.log("flows and chats: all right");
process.exit(0);
