/** The REST API guide of one key as a PDF: how to start, the rules, and every address the key may use with an example. */
import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import type { Brand } from "@/lib/brand";
import { rebrand } from "@/lib/brand";
import { API_GROUPS, curlOf } from "@/lib/rest-api";

export type GuideKey = { customer: string; name: string; prefix: string; /** Empty when only the hash is known */ key: string; groups: string[]; /** May have customers of its own */ customers?: boolean };

/** The built-in PDF letters only know western signs */
const plain = (t: string) => t.replace(/→/g, "->").replace(/[^\x20-\x7e\xa0-\xff\n…•–—‘’“”€]/g, "?");

export const guideGroups = (groups: string[], customers = false) => API_GROUPS.filter((g) => (g.forCustomers ? customers : !groups.length || groups.includes(g.title)));

export function apiGuidePdf(k: GuideKey, brand: Brand, base: string): Promise<Buffer> {
  return new Promise((done, bad) => {
    const say = (t: string) => plain(rebrand(t, brand));
    const doc = new PDFDocument({ size: "A4", margins: { top: 48, bottom: 56, left: 48, right: 48 }, bufferPages: true, info: { Title: say("AllChat REST API guide"), Author: plain(brand.name) } });
    const parts: Buffer[] = [];
    doc.on("data", (x: Buffer) => parts.push(x));
    doc.on("end", () => done(Buffer.concat(parts)));
    doc.on("error", bad);

    const dark = "#0f172a", text = "#334155", grey = "#64748b", line = "#e2e8f0", soft = "#f1f5f9", main = brand.isWhiteLabel ? brand.primaryColor : "#059669";
    const L = 48, W = doc.page.width - 96, END = doc.page.height - 60;
    const key = k.key || "<your API key>";
    const room = (h: number) => { if (doc.y + h > END) doc.addPage(); };
    const head = (t: string, size = 17) => { room(130); doc.font("Helvetica-Bold").fontSize(size).fillColor(dark).text(say(t), L, doc.y, { width: W }); doc.moveDown(0.4); };
    const para = (t: string) => { doc.font("Helvetica").fontSize(10).fillColor(text); const s = say(t); room(Math.min(60, doc.heightOfString(s, { width: W, lineGap: 2 }))); doc.text(s, L, doc.y, { width: W, lineGap: 2 }); doc.moveDown(0.5); };
    const code = (t: string) => {
      const H = 10.5;
      // 7.5 point letters: 107 fit in one line
      // Emojis as \\uXXXX, which is correct JSON
      const lines = t.replace(/[\u2700-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`).split("\n").flatMap((l) => l.match(/.{1,107}/g) || [""]);
      while (lines.length) {
        if (END - doc.y < Math.min(lines.length, 4) * H + 16) doc.addPage();
        const now = lines.splice(0, Math.floor((END - doc.y - 16) / H)), y = doc.y;
        doc.roundedRect(L, y, W, now.length * H + 14, 5).fill(soft);
        doc.font("Courier").fontSize(7.5).fillColor(dark);
        now.forEach((l, i) => doc.text(l, L + 9, y + 8 + i * H, { lineBreak: false }));
        doc.x = L;
        doc.y = y + now.length * H + 22;
      }
    };
    const table = (rows: [string, string][]) => {
      for (const [a, b] of rows) {
        doc.font("Helvetica").fontSize(9.5);
        const h = Math.max(14, doc.heightOfString(say(b), { width: W - 130 })) + 8;
        room(h);
        const y = doc.y;
        doc.font("Helvetica-Bold").fillColor(dark).text(say(a), L, y + 4, { width: 120 });
        doc.font("Helvetica").fillColor(text).text(say(b), L + 130, y + 4, { width: W - 130 });
        doc.moveTo(L, y + h).lineTo(L + W, y + h).lineWidth(0.5).strokeColor(line).stroke();
        doc.x = L;
        doc.y = y + h;
      }
      doc.moveDown(0.8);
    };

    // ---------- first page
    const logo = path.join(process.cwd(), "public", "allchat-logo.png");
    if (!brand.isWhiteLabel && fs.existsSync(logo)) doc.image(logo, L, 48, { width: 140 });
    else doc.font("Helvetica-Bold").fontSize(20).fillColor(main).text(plain(brand.name), L, 56);
    doc.y = 130;
    doc.font("Helvetica-Bold").fontSize(30).fillColor(dark).text("REST API guide", L, doc.y);
    doc.moveDown(0.3);
    doc.font("Helvetica").fontSize(11.5).fillColor(grey).text(say("How to use AllChat from your own software"), L, doc.y);
    doc.moveDown(1.2);
    table([["Made for", k.customer], ["Name of the key", k.name], ["Address", `${base}/api/v1`], ["May use", k.groups.length ? k.groups.join(", ") : "Everything in this guide"]]);
    doc.font("Helvetica-Bold").fontSize(10.5).fillColor(dark).text("Your access token", L, doc.y);
    doc.moveDown(0.4);
    if (k.key) code(k.key);
    else para(`This key starts with ${k.prefix}. The full key was shown once when it was made, so it is not in this guide. Put it where the examples say <your API key>.`);
    para("Keep this token secret, like a password. Who has it can send messages and change things in your account. Keep it on your server, never in a website or an app. If someone else has seen it, ask for a new one and have this one turned off.");
    const groups = guideGroups(k.groups, k.customers), own = k.customers ? ["A dashboard for your own customers"] : [];
    head("What is in this guide", 13);
    const spots: { y: number; title: string }[] = [], pages: Record<string, number> = {};
    const contents = doc.bufferedPageRange().count - 1;
    for (const title of ["Start here", "Rules", ...own, ...groups.map((g) => g.title)]) {
      doc.font("Helvetica").fontSize(9.5).fillColor(text);
      const y = doc.y;
      doc.text(say(title), L, y, { width: W - 40, goTo: title, lineGap: 1 });
      spots.push({ y, title });
    }
    const chapter = (title: string) => {
      doc.addPage();
      pages[title] = doc.bufferedPageRange().count;
      doc.addNamedDestination(title);
      doc.outline.addItem(say(title));
      doc.font("Helvetica-Bold").fontSize(20).fillColor(main).text(say(title), L, doc.y, { width: W });
      doc.moveDown(0.6);
    };

    // ---------- how to start
    chapter("Start here");
    head("1. Check your token", 13);
    para("Send the token with every call, in the header Authorization. This call shows your account and your WhatsApp numbers:");
    code(`curl "${base}/api/v1/me" \\\n  -H "Authorization: Bearer ${key}"`);
    para("The answer:");
    code(`{\n  "success": true,\n  "account": {\n    "id": "…",\n    "name": "…",\n    "whatsappNumbers": [\n      { "phoneNumberId": "1234567890", "name": "My Shop", "displayNumber": "+91 98765 43210" }\n    ]\n  }\n}`);
    if (!k.groups.length || k.groups.includes("WhatsApp numbers")) {
      head("No WhatsApp number yet? Connect with Meta", 13);
      para("This call gives you a link. Open it in a browser, click Connect with Meta and choose your number. The link works for 7 days.");
      code(`curl -X POST "${base}/api/v1/connect-link" \\\n  -H "Authorization: Bearer ${key}"`);
    }
    if (!k.groups.length || k.groups.includes("Send messages")) {
      head("2. Send your first message", 13);
      para("Use a template that Meta has approved. variables fill {{1}}, {{2}} and so on. Write the phone number with the country code and without +.");
      code(curlOf(base, API_GROUPS.find((g) => g.title === "Send messages")!.items[0], key));
      para("The answer has the WhatsApp message id and what was charged:");
      code(`{ "success": true, "messageId": "wamid.…", "to": "919876543210", "template": "welcome", "charged": 0.9 }`);
      head("The same in JavaScript (Node.js)", 11);
      code(`const res = await fetch("${base}/api/v1/messages", {\n  method: "POST",\n  headers: {\n    Authorization: "Bearer ${key}",\n    "Content-Type": "application/json",\n  },\n  body: JSON.stringify({\n    to: "919876543210",\n    template: { name: "welcome", language: "en", variables: ["Asha"] },\n  }),\n});\nconst answer = await res.json();\nif (!answer.success) throw new Error(answer.error);`);
      head("The same in PHP", 11);
      code(`$ch = curl_init("${base}/api/v1/messages");\ncurl_setopt_array($ch, [\n  CURLOPT_RETURNTRANSFER => true,\n  CURLOPT_HTTPHEADER => [\n    "Authorization: Bearer ${key}",\n    "Content-Type: application/json",\n  ],\n  CURLOPT_POSTFIELDS => json_encode(["to" => "919876543210", "template" =>\n    ["name" => "welcome", "language" => "en", "variables" => ["Asha"]]]),\n]);\n$answer = json_decode(curl_exec($ch), true);`);
      head("The same in Python", 11);
      code(`import requests\n\nanswer = requests.post(\n    "${base}/api/v1/messages",\n    headers={"Authorization": "Bearer ${key}"},\n    json={\n        "to": "919876543210",\n        "template": {"name": "welcome", "language": "en", "variables": ["Asha"]},\n    },\n).json()`);
    }

    chapter("Rules");
    head("How to send things", 13);
    table([
      ["Data", "Send JSON with the header Content-Type: application/json. Files go as multipart/form-data."],
      ["IP addresses", "The token works from every IP address (0.0.0.0/0). You don't have to send us a list of your servers."],
      ["Phone numbers", "With the country code, for example 919876543210."],
      ["phoneNumberId", "Chooses which of your WhatsApp numbers sends. Without it your main number is used. The list is in the answer of /me."],
      [":id in an address", "Put the id there that you got from the list, without the two dots."],
      ["legalConsent", "Some calls need legalConsent: true. With it you confirm the same legal points as the boxes on the screen: you may write to these people."],
      ["24 hours", "Normal messages only reach a customer who wrote to you in the last 24 hours. At any other time send a template."],
      ["Money and limits", "Messages are charged as usual, and the limits of your plan count here too."],
    ]);
    head("When something goes wrong", 13);
    para(`Every mistake has the same form: { "success": false, "error": "what is wrong" }. The number of the answer tells the kind:`);
    table([
      ["400 or 422", "Something in what you sent is missing or not correct."],
      ["401", "The token is missing, wrong or turned off."],
      ["402", "The balance is too low."],
      ["403", "This is not part of your plan or of this token, or the account is switched off."],
      ["404", "The address or the thing you asked for does not exist."],
      ["405", "The address is right, but use another method, for example POST instead of GET."],
      ["429", "A limit is reached. Try again later or ask for a higher limit."],
      ["500 or 502", "The server or Meta had a problem. Wait a little and try again."],
    ]);
    if (!k.groups.length || k.groups.includes("Account")) {
      head("Get news sent to you", 13);
      para("Set your own address with PUT /webhook. New messages, message status, orders and form answers are then sent there as they happen.");
      doc.font("Helvetica").fontSize(10).fillColor(text).text("Each one has the header X-AllChat-Signature: sha256=… It is the HMAC-SHA256 of the raw body with your signing secret. Compare it to be sure that it really comes from us.", L, doc.y, { width: W, lineGap: 2 });
    }

    if (k.customers) {
      chapter(own[0]);
      para("With this token you can build your own dashboard and have your own customers in it. Each customer is an account of its own, with its own numbers, chats, templates, contacts, campaigns, balance and limits.");
      head("1. Add a customer", 13);
      code(`curl -X POST "${base}/api/v1/customers" \\\n  -H "Authorization: Bearer ${key}" \\\n  -H "Content-Type: application/json" \\\n  -d '{ "name": "asha-traders", "password": "at least 8 letters" }'`);
      para("The answer has the id of the customer. Save it in your own database.");
      head("2. Work for this customer", 13);
      para("Every address in this guide works for a customer too. Send the customer's id in the header X-Customer-Id. Without this header the call is for your own account.");
      code(`curl "${base}/api/v1/me" \\\n  -H "Authorization: Bearer ${key}" \\\n  -H "X-Customer-Id: <id of the customer>"`);
      head("3. What a new customer needs", 13);
      table([
        ["WhatsApp number", "POST /connect-link with X-Customer-Id. The answer has a link: open it from a button in your dashboard. The customer clicks Connect with Meta there, and the number is set up by itself."],
        ["Balance", "POST /customers/:id/recharge moves money from your balance to the customer. Without balance nothing that costs money is sent."],
        ["Prices and limits", "They start the same as yours. Your customers can pay more than you, never less."],
        ["News", "PUT /webhook with X-Customer-Id sends the new messages of this customer to your address."],
      ]);
      head("4. The login of your dashboard", 13);
      para("Your login page sends the name and password to your server, and your server asks POST /customers/login. After that keep the customer's id in your own session. Never let the browser choose the id, and never put the token into the page: with it anyone could open all your customers.");
    }

    // ---------- every address
    const colour: Record<string, string> = { GET: "#0369a1", POST: "#047857", PUT: "#b45309", PATCH: "#b45309", DELETE: "#b91c1c" };
    for (const g of groups) {
      chapter(g.title);
      for (const e of g.items) {
        const example = curlOf(base, e, key);
        // The name of an address never stands alone at the foot of a page
        doc.font("Helvetica").fontSize(9.5);
        room(50 + doc.heightOfString(say(e.what), { width: W }) + Math.min(example.split("\n").length, 12) * 10.5);
        const y = doc.y;
        doc.roundedRect(L, y, 48, 16, 4).fill(colour[e.m]);
        doc.font("Helvetica-Bold").fontSize(8).fillColor("#ffffff").text(e.m, L, y + 4.5, { width: 48, align: "center" });
        doc.font("Courier-Bold").fontSize(10.5).fillColor(dark).text(`/api/v1${e.path}`, L + 57, y + 3.5, { width: W - 57 });
        doc.x = L;
        doc.y = Math.max(doc.y, y + 16) + 5;
        doc.font("Helvetica").fontSize(9.5).fillColor(text).text(say(e.what), L, doc.y, { width: W, lineGap: 1 });
        if (e.q) doc.fillColor(grey).text(`After the ? you can use: ${e.q.split(",").join(", ")}`, { width: W });
        if (e.consent) doc.fillColor(grey).text("Needs legalConsent: true", { width: W });
        doc.moveDown(0.4);
        code(example);
        doc.moveDown(0.4);
      }
    }

    // ---------- page numbers
    const range = doc.bufferedPageRange();
    doc.switchToPage(contents);
    for (const s of spots) doc.font("Helvetica").fontSize(9.5).fillColor(grey).text(String(pages[s.title]), L + W - 40, s.y, { width: 40, align: "right", lineBreak: false });
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0;
      doc.font("Helvetica").fontSize(8).fillColor(grey).text(say(`AllChat REST API guide for ${k.customer}. Secret, do not share.`).slice(0, 110), L, doc.page.height - 36, { width: W - 60, lineBreak: false });
      doc.text(`${i + 1} / ${range.count}`, L + W - 60, doc.page.height - 36, { width: 60, align: "right", lineBreak: false });
    }
    doc.end();
  });
}
