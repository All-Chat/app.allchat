/* eslint-disable @typescript-eslint/no-explicit-any */
/* Run: npx tsx scripts/carousel-buttons-test.ts */
import assert from "node:assert/strict";
import { cardPayload, readCardPayload, takeCard } from "../lib/card-taps";
import { tapWords } from "../lib/card-words";
import { buildCarouselComponentsFromMeta, buildCommerceSendComponents } from "../lib/commerce";
import { mergeButtonParams } from "../lib/link-tracking";
import { addNumbers, groupChange } from "../lib/template-groups";
import { addToButtons, cleanButtons } from "../lib/template-kinds";

// Buttons
const reply = (text = "Yes") => ({ type: "QUICK_REPLY", text }), link = { type: "URL", text: "Open", url: "https://a.com" };
assert.deepEqual(addToButtons([reply("1"), link], reply("2")).map((b: any) => b.text), ["1", "2", "Open"]);
assert.deepEqual(addToButtons([link, reply("1")], { type: "PHONE_NUMBER", text: "Call" }).map((b: any) => b.text), ["Open", "Call", "1"]);
assert.deepEqual(cleanButtons([reply(), link, { type: "COPY_CODE", example: "SAVE20" }, { type: "REQUEST_CONTACT_INFO" }, { type: "VOICE_CALL", text: "Call" }]), [
  reply(), link, { type: "COPY_CODE", example: "SAVE20" }, { type: "REQUEST_CONTACT_INFO" }, { type: "voice_call", text: "Call", ttl_minutes: 10080 },
]);
for (const bad of [[reply(), link, reply()], [link, link, link], [{ type: "COPY_CODE", example: "HAS SPACE" }], [{ type: "COPY_CODE" }], [reply("")], [{ type: "ORDER_DETAILS" }, reply()], [{ type: "NEW" }], Array(11).fill(reply())])
  assert.equal(typeof cleanButtons(bad), "string", JSON.stringify(bad));

// Every card is recognised, also the 10th, and workflows still get the text the user chose
for (const i of [0, 9]) for (const own of [undefined, "BUY"]) {
  const msg = { type: "button", button: { text: "Buy", payload: cardPayload(i, own, "Buy") } };
  assert.equal(takeCard(msg), i + 1);
  if (own) assert.equal(msg.button.payload, "BUY");
}
assert.deepEqual(readCardPayload("Yes please"), { payload: "Yes please", card: 0 });
assert.equal(takeCard({ type: "text", text: { body: "card_1_x" } }), 0);
assert.equal(cardPayload(1, "x".repeat(121), ""), "x".repeat(121));

// Same buttons on all cards: what is sent differs
const cards = [1, 2].map((n) => ({ body: `Card ${n}`, mediaUrl: "https://a.com/x.jpg", buttons: [{ type: "QUICK_REPLY", text: "Buy" }, { type: "URL", text: "Open", url: "https://a.com/{{1}}", urlSuffix: `p${n}` }] }));
const sent = buildCommerceSendComponents({ kind: "MEDIA_CAROUSEL", cards } as any, {} as any);
const buttons = (list: any[], card: number) => list.find((c) => c.type === "carousel").cards[card].components.filter((c: any) => c.type === "button");
assert.notEqual(buttons(sent, 0)[0].parameters[0].payload, buttons(sent, 1)[0].parameters[0].payload);
const token = (card: number) => ({ type: "button", sub_type: "url", index: "1", card, parameters: [{ type: "text", text: `t${card}` }] });
const merged = mergeButtonParams(sent, [token(0), token(1)]);
assert.equal(merged.length, sent.length);
for (const c of [0, 1]) {
  assert.equal(buttons(merged, c).length, 2);
  assert.deepEqual(buttons(merged, c)[1], { type: "button", sub_type: "url", index: "1", parameters: [{ type: "text", text: `t${c}` }] });
}
const meta = { components: [{ type: "CAROUSEL", cards: [1, 2].map(() => ({ components: [{ type: "BUTTONS", buttons: [reply("Buy")] }] })) }] };
assert.deepEqual([0, 1].map((c) => readCardPayload(buttons(buildCarouselComponentsFromMeta(meta)!, c)[0].parameters[0].payload)), [{ payload: "Buy", card: 1 }, { payload: "Buy", card: 2 }]);
// Normal buttons: what the sender filled stays
assert.equal(mergeButtonParams([{ type: "button", index: 0 }], [{ type: "button", index: "0" }, { type: "button", index: "1" }]).length, 2);

const tap = { card: 2, button: "Buy", kind: "reply" };
assert.equal(tapWords([tap, tap, { card: 3, button: "Open", kind: "link" }]), "Card 2: Buy, Card 3: Open (link)");
assert.equal(tapWords(undefined), "");

// Template groups
assert.deepEqual(groupChange(["1", "2"], ["2", "3"]), { add: ["3"], remove: ["1"] });
assert.deepEqual(addNumbers({ data: [{ data_points: [
  { template_group_id: 7, sent: 5, delivered: 4, read: 3, clicked: [{ type: "url_button", count: 2 }, { type: "unique_url_button", count: 1 }] },
  { template_group_id: 7, sent: 1, delivered: 1, read: 0 },
] }] }), { 7: { sent: 6, delivered: 5, read: 3, clicked: 2 } });
console.log("carousel and buttons: all good");
process.exit(0);
