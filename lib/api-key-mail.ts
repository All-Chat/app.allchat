/** The email with a new API key. The token stands in the text, and in the PDF guide that goes with it. */
export type KeyMail = { brand: string; colour: string; customer: string; keyName: string; key: string; base: string; note: string; customers: boolean };

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function keyMail(m: KeyMail): { subject: string; text: string; html: string } {
  const hello = `Hello ${m.customer},`;
  const about = `Your ${m.brand} API key "${m.keyName}" is ready. With it your own software can use ${m.brand}: send messages, manage templates, contacts, campaigns and more, as far as your key allows.`;
  const steps = [
    "Open the attached PDF. It has your token, every address and an example for each one.",
    "Test your token with the command below. The answer shows your account and your WhatsApp numbers.",
    "No WhatsApp number in the answer yet? The PDF shows under Start here how to connect one with Meta.",
    "The token works from every IP address, so you don't have to send us a list.",
    ...(m.customers ? ["You can also add your own customers. The chapter \"A dashboard for your own customers\" shows how."] : []),
  ];
  const test = `curl "${m.base}/api/v1/me" -H "Authorization: Bearer ${m.key}"`;
  const secret = "Keep the token and the PDF secret, like a password. Use the token only on your server, never in a website or an app. If someone else has seen it, tell us and we will turn it off and make a new one.";
  const text = [hello, "", ...(m.note ? [m.note, ""] : []), about, "", "Your access token:", m.key, "", `API address: ${m.base}/api/v1`, "", "How to start:", ...steps.map((s, i) => `${i + 1}. ${s}`), "", "Test command:", test, "", secret, "", "Regards,", m.brand].join("\n");
  const p = (t: string) => `<p style="margin:0 0 16px">${esc(t).replace(/\n/g, "<br>")}</p>`;
  const box = (t: string) => `<div style="margin:6px 0 18px;padding:14px;background:#f1f5f9;border-radius:8px;font-family:Consolas,Menlo,monospace;font-size:13px;color:#0f172a;word-break:break-all">${esc(t)}</div>`;
  const html = `<div style="max-width:600px;margin:0 auto;padding:24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#334155">
<h1 style="margin:0 0 20px;font-size:22px;color:${m.colour}">Your ${esc(m.brand)} API key</h1>
${p(hello)}${m.note ? p(m.note) : ""}${p(about)}
<b style="color:#0f172a">Your access token</b>${box(m.key)}
<b style="color:#0f172a">API address</b>${box(`${m.base}/api/v1`)}
<b style="color:#0f172a">How to start</b><ol style="margin:6px 0 18px;padding-left:22px">${steps.map((s) => `<li style="margin-bottom:6px">${esc(s)}</li>`).join("")}</ol>
<b style="color:#0f172a">Test command</b>${box(test)}
${p(secret)}${p(`Regards,\n${m.brand}`)}</div>`;
  return { subject: `Your ${m.brand} API key and guide`, text, html };
}
