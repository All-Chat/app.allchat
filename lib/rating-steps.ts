/** The to-do list of Google Business → Improve My Rating. The ids are saved with the business, so never change them. Safe for the browser. */
export type Step = { id: string; title: string; how: string; href?: string; button?: string };
const GOOGLE = "https://business.google.com/";
export const STEPS: { title: string; note: string; steps: Step[] }[] = [
  { title: "Do these once", note: "They take a few minutes each.", steps: [
    { id: "qr", title: "Put a QR code for reviews at your counter", how: "Copy your review link above and make a QR code from it. Print it for the counter, the bill and the bag.", href: "/qr-generator", button: "Make a QR code" },
    { id: "hours", title: "Check your opening hours and holidays on Google", how: "A closed door when Google says \"open\" quickly brings 1 star.", href: GOOGLE, button: "Open Google" },
    { id: "contact", title: "Check your phone number, address and website on Google", how: "People who can't reach you often write it in a review.", href: GOOGLE, button: "Open Google" },
    { id: "photos", title: "Add at least 10 real photos", how: "Show the outside, the inside, your team and your work. Then customers know what to expect.", href: GOOGLE, button: "Open Google" },
    { id: "about", title: "Write what you do, for whom and where", how: "Clear words bring the right customers, and fewer people are disappointed.", href: GOOGLE, button: "Open Google" },
    { id: "away", title: "Switch on an away message", how: "People who write when you are closed get an answer at once.", href: "/away", button: "Set it up" },
  ] },
  { title: "Make these a habit", note: "Tick them when your team does them every time.", steps: [
    { id: "ask", title: "Ask every customer for a review", how: "Ask on the same day, when the visit is still fresh. Send the message below with your link." },
    { id: "fix", title: "Ask \"Was everything all right?\" before they leave", how: "A problem you solve at once is seldom written on Google." },
    { id: "answer", title: "Answer every review within 2 days", how: "Unhappy customers first. Say sorry, offer to make it right, and never argue. Some people then change their stars.", href: "https://business.google.com/reviews", button: "Answer on Google" },
    { id: "learn", title: "Once a week, solve the most common complaint", how: "Google Reviews in AllChat shows what unhappy customers write about.", href: "/google-reviews", button: "See complaints" },
    { id: "compare", title: "Once a month, compare with others near you", how: "You see if you are catching up, and who does it better.", href: "/google-business/compare", button: "Compare" },
  ] },
];
export const STEP_IDS = STEPS.flatMap((g) => g.steps.map((s) => s.id));

export const NEVER = [
  "Never give money, a discount or a gift for a review.",
  "Never buy reviews or write them yourself. Your team and family should not write them either.",
  "Never ask only the happy customers. Ask everybody the same way.",
  "Never share private things about a customer in an answer.",
];
export const reviewLink = (placeId: string) => `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`;
export const messages = (name: string, link: string): { title: string; text: string }[] => [
  { title: "Ask for a review", text: `Hello! Thank you for visiting ${name}. How was it? Please tell us in a short Google review, it takes 1 minute: ${link}` },
  { title: "Answer to 4 or 5 stars", text: `Thank you very much for your kind review! We are happy that you liked it and look forward to seeing you again. Team ${name}` },
  { title: "Answer to 3 stars", text: `Thank you for your honest review. We want to do better next time. Please tell us what we can improve. Team ${name}` },
  { title: "Answer to 1 or 2 stars", text: `We are sorry that you were not happy with your visit. This is not how it should be. Please contact us, so we can make it right. Team ${name}` },
];
