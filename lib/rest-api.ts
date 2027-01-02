/**
 * Every address of the AllChat REST API (/api/v1/…). Safe for the browser: the customer's guide and the server read the
 * same list, and what is not in it can't be reached with an API key.
 * Most of them do the same as the dashboard itself, so limits, rights, locked pages and the wallet count here too.
 */
export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type Endpoint = {
  m: Method; path: string; what: string;
  /** The dashboard's own address that does the work. Without it: lib/integrations/api-direct.ts or a file in app/api/v1 */
  to?: string; via?: Method;
  /** The only ?words= that are passed on, or needed */
  q?: string;
  /** An example of what to send */
  body?: Record<string, unknown>;
  /** Added to what is sent; ":id" is taken from the address */
  add?: Record<string, string>;
  /** The dashboard takes this one as a form; JSON is changed into one */
  form?: boolean;
  /** legalConsent: true stands for the ticked boxes of lib/consent-text.ts */
  consent?: "bulk" | "template";
  /** Where the WhatsApp number to send from goes when none is given */
  from?: "number" | "whatsappPhoneNumberId";
  /** The campaign in the address must belong to the account */
  own?: boolean;
  /** A file has to be sent with it (multipart/form-data): the name of the field */
  file?: string;
};
export type ApiGroup = { title: string; page?: string; /** Only for keys with the right to have customers */ forCustomers?: boolean; items: Endpoint[] };

const get = (path: string, what: string, to?: string, more: Partial<Endpoint> = {}): Endpoint => ({ m: "GET", path, what, to, ...more });
const post = (path: string, what: string, to?: string, more: Partial<Endpoint> = {}): Endpoint => ({ m: "POST", path, what, to, ...more });
const patch = (path: string, what: string, to?: string, more: Partial<Endpoint> = {}): Endpoint => ({ m: "PATCH", path, what, to, ...more });
const put = (path: string, what: string, to?: string, more: Partial<Endpoint> = {}): Endpoint => ({ m: "PUT", path, what, to, ...more });
const del = (path: string, what: string, to?: string, more: Partial<Endpoint> = {}): Endpoint => ({ m: "DELETE", path, what, to, ...more });

const PHONE = "919876543210";

export const API_GROUPS: ApiGroup[] = [
  { title: "Account", items: [
    get("/me", "Checks the key and lists your WhatsApp numbers"),
    get("/limits", "What your plan allows and what is used", "user/limits", { q: "resource" }),
    get("/transactions", "What was paid and spent", "user/transactions", { q: "page,limit,type,search" }),
    get("/webhook", "Where AllChat sends new messages, message status, orders and form answers", "integrations/webhooks"),
    put("/webhook", "Sets that address. Events: message.received, message.status, order.created, form.submitted, lead.received", "integrations/webhooks", { body: { enabled: true, config: { url: "https://your-site.com/hook", events: ["message.received", "message.status"] } } }),
  ] },
  { title: "WhatsApp numbers", items: [
    get("/numbers", "Your numbers. _id is used below, whatsappPhoneNumberId for sending", "user/whatsapp-numbers"),
    post("/connect-link", "Connect with Meta: the answer has a link to a page with that button. Open it for the person who owns the number; it works for 7 days. back is where they go afterwards. Then GET /numbers shows the new number", undefined, { body: { back: "https://your-site.com/whatsapp-done" } }),
    del("/numbers/:id", "Takes a number out of the account. :id = _id", "settings?numberId=:id"),
    get("/numbers/:id/health", "Quality and daily limit at Meta. :id = whatsappPhoneNumberId"),
    get("/numbers/:id/profile", "The business profile customers see. :id = _id", "settings/whatsapp-profile?numberId=:id"),
    patch("/numbers/:id/profile", "Changes the business profile", "settings/whatsapp-profile", { via: "POST", add: { numberId: ":id", action: "profile" }, body: { about: "Open 9 to 6", address: "Delhi", email: "hello@your-site.com", websites: ["https://your-site.com"] } }),
    post("/numbers/:id/photo", "New profile photo (JPG or PNG)", "settings/whatsapp-profile", { add: { numberId: ":id" }, file: "photo" }),
    post("/numbers/:id/name", "Asks Meta for a new display name", "settings/whatsapp-profile", { add: { numberId: ":id", action: "name" }, body: { name: "My Shop" } }),
    get("/qr-codes", "WhatsApp QR codes and short links of a number", undefined, { q: "phoneNumberId" }),
    post("/qr-codes", "Makes a QR code with a ready message", undefined, { body: { message: "Hi, I want to know more" } }),
    patch("/qr-codes/:id", "Changes its message. :id = code", undefined, { body: { message: "Hello" } }),
    del("/qr-codes/:id", "Deletes a QR code", undefined, { q: "phoneNumberId" }),
    get("/analytics/messages", "Messages sent and delivered, counted by Meta. start and end are dates like 2026-12-01", undefined, { q: "start,end" }),
    get("/analytics/templates", "Sent, delivered, read and clicked per template. ids = template ids with commas", undefined, { q: "start,end,ids" }),
  ] },
  { title: "Send messages", page: "/chat", items: [
    post("/messages", "Sends a template. variables fill {{1}}, {{2}}…; or send components as in Meta's own API", undefined, { body: { to: PHONE, template: { name: "welcome", language: "en", variables: ["Asha"] } } }),
    post("/messages", "Sends a normal message in the 24 hours after the customer wrote. type: text, image, video, audio, document, sticker, location, contacts or interactive, each as in Meta's API", undefined, { body: { to: PHONE, type: "image", image: { link: "https://your-site.com/photo.jpg", caption: "New!" } } }),
    get("/messages", "The messages of one chat", "chat", { q: "phone,whatsappPhoneNumberId,before,limit" }),
    post("/messages/read", "Blue ticks for the customer's newest message", undefined, { body: { phone: PHONE } }),
    post("/messages/typing", "Shows that you are typing", undefined, { body: { phone: PHONE } }),
    post("/messages/react", "Reacts with an emoji; an empty emoji takes it away", "chat/react", { from: "number", body: { phone: PHONE, messageId: "wamid.…", emoji: "👍" } }),
    post("/messages/buttons", "Up to 3 buttons, or a list of up to 10", "chat/choices", { from: "number", body: { phone: PHONE, text: "Which day?", choices: ["Monday", "Tuesday"] } }),
    post("/messages/form", "Sends one of your forms as a WhatsApp form", "chat/form", { from: "number", body: { phone: PHONE, formId: "…" } }),
    post("/messages/product", "Sends products from your catalogue. kind: product, product_list or catalog", "ecommerce/send-product", { from: "whatsappPhoneNumberId", body: { phone: PHONE, kind: "product", catalogueId: "…", productIds: ["…"], bodyText: "Have a look" } }),
    post("/messages/payment", "Sends a payment link", "chat/payment", { from: "number", body: { phone: PHONE, amount: 499, note: "Order 12" } }),
    post("/messages/later", "Sends a text at a later time", "chat/scheduled", { from: "number", body: { phone: PHONE, text: "See you tomorrow", sendAt: "2027-01-05T10:00:00+05:30" } }),
    del("/messages/later/:id", "Cancels a planned text", "chat/scheduled?id=:id"),
    post("/media", "Uploads a photo, video, audio or file to WhatsApp. The answer has the id for sending", undefined, { file: "file" }),
    get("/media/:id", "Downloads a file a customer sent", "media/:id"),
  ] },
  { title: "Chats", page: "/chat", items: [
    get("/chats", "Your chats, newest first", "chats", { q: "page,limit,search,whatsappPhoneNumberId" }),
    post("/chats/:phone/state", "action: done, open, read, unread, pin, unpin, block or unblock", "chat/state", { from: "number", add: { phone: ":phone" }, body: { action: "done" } }),
    post("/chats/:phone/ai", "Stops or starts the AI and workflows for this chat", "chat/ai-pause", { from: "number", add: { phone: ":phone" }, body: { paused: true } }),
    post("/chats/:phone/notes", "Adds a note only your team sees", "chat/notes", { add: { phone: ":phone" }, body: { text: "Wants a call" } }),
    get("/team", "The people a chat can be given to", "chat/assign"),
    post("/chats/:phone/assign", "Gives the chat to a person; an empty to takes it back", "chat/assign", { from: "number", add: { phone: ":phone" }, body: { to: "…" } }),
    del("/chats/:phone", "Deletes the messages of a chat", "chat/delete?phone=:phone", { q: "whatsappPhoneNumberId" }),
    get("/blocked", "People blocked on a number", undefined, { q: "phoneNumberId" }),
  ] },
  { title: "Templates", page: "/dashboard/templates", items: [
    get("/templates", "Templates you can send. all=1: every template with its status and parts", undefined, { q: "all" }),
    post("/templates", "Sends a new template to Meta. components as in Meta's API. For a photo, video or PDF on top add sampleSource: \"url\" and sampleUrl, or send a form with sampleFile", "templates/create", { form: true, consent: "template", body: { name: "order_ready", category: "UTILITY", language: "en", components: [{ type: "BODY", text: "Hi {{1}}, your order is ready.", example: { body_text: [["Asha"]] } }, { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Thanks" }] }], legalConsent: true } }),
    patch("/templates/:id", "Changes a template. editName = its name now", "templates/create", { via: "POST", form: true, consent: "template", add: { editId: ":id" }, body: { editName: "order_ready", name: "order_ready", category: "UTILITY", language: "en", components: [{ type: "BODY", text: "Your order is ready." }], legalConsent: true } }),
    del("/templates/:id", "Deletes a template. name is needed too", "templates/delete?id=:id", { q: "name" }),
    post("/templates/sync", "Gets the newest status of all templates from Meta", "templates/sync"),
    get("/templates/library", "Meta's ready-made templates", "templates/library", { q: "language" }),
    post("/templates/library", "Adds one of them to your account", "templates/library", { consent: "template", body: { libraryName: "delivery_update_1", name: "my_delivery", language: "en_US", buttons: [], legalConsent: true } }),
    post("/templates/offer", "A limited-time offer with countdown and code", "offers", { form: true, consent: "template", body: { data: { name: "new_year", language: "en", text: "Ends soon", body: "20% off for you", hours: 24, code: "NEW20", buttonText: "Shop now", url: "https://your-site.com" }, legalConsent: true } }),
  ] },
  { title: "Template groups", page: "/dashboard/template-groups", items: [
    get("/template-groups", "Your groups. numbers=1: what Meta counted for them", "templates/groups", { q: "numbers" }),
    post("/template-groups", "Makes a group. templates = template ids", "templates/groups", { body: { name: "Diwali", description: "All Diwali offers", templates: ["…"] } }),
    patch("/template-groups/:id", "Changes a group", "templates/groups", { add: { id: ":id" }, body: { name: "Diwali", description: "All Diwali offers", templates: ["…"] } }),
    del("/template-groups/:id", "Deletes a group; its templates stay", "templates/groups?id=:id"),
  ] },
  { title: "Flows", page: "/dashboard/flows", items: [
    get("/flows", "Your flows with status and number of answers", "flows"),
    get("/flows/answers", "The newest answers of all flows", "flows?answers=all"),
    get("/flows/:id", "Meta's preview link of a flow", "flows?id=:id"),
    get("/flows/:id/answers", "The answers of one flow", "flows?answers=:id"),
    post("/flows", "Makes a flow. publish: true puts it live at once", "flows", { body: { name: "Feedback", categories: ["SURVEY"], screens: [{ title: "Your visit", items: [{ kind: "radio", text: "How was it?", required: true, options: ["Good", "Bad"] }], button: "Send" }], thanks: "Thank you!", publish: false } }),
    patch("/flows/:id", "Changes a draft", "flows", { via: "POST", add: { id: ":id" }, body: { name: "Feedback", categories: ["SURVEY"], screens: ["…"], thanks: "Thank you!" } }),
    post("/flows/:id/publish", "Puts a flow live", "flows", { via: "PATCH", add: { id: ":id", action: "publish" } }),
    post("/flows/:id/stop", "Stops a live flow", "flows", { via: "PATCH", add: { id: ":id", action: "stop" } }),
    del("/flows/:id", "Deletes a draft", "flows?id=:id"),
  ] },
  { title: "Campaigns", page: "/campaigns/list", items: [
    get("/campaigns", "Your campaigns", "campaigns/list", { q: "page,limit" }),
    post("/campaigns", "Saves a campaign. variables fill {{1}}, {{2}}…; with scheduledAt it starts by itself, else use /start", "campaigns/save", { consent: "bulk", body: { name: "January offer", templateName: "welcome", templateCategory: "MARKETING", languageCode: "en", phoneNumbers: [PHONE], names: ["Asha"], variables: ["Asha"], scheduledAt: null, legalConsent: true } }),
    get("/campaigns/:id", "One campaign with its numbers", "campaigns/list?viewId=:id"),
    get("/campaigns/:id/report", "Every person with status, clicks and replies", "campaigns/list?id=:id", { own: true, q: "page,search,showOnly,filterOut,clicked,card" }),
    patch("/campaigns/:id", "Changes a saved campaign; send everything again", "campaigns/update", { via: "POST", consent: "bulk", add: { id: ":id" }, body: { name: "January offer", templateName: "welcome", languageCode: "en", phoneNumbers: [PHONE], legalConsent: true } }),
    ...([["start", "Starts it"], ["pause", "Pauses it"], ["resume", "Goes on after a pause"], ["stop", "Stops it for good"]].map(([a, what]) => post(`/campaigns/:id/${a}`, what, `campaigns/${a}`, { own: true, add: { campaignId: ":id" } }))),
    del("/campaigns/:id", "Deletes a campaign", "campaigns/delete", { via: "POST", add: { campaignId: ":id" } }),
  ] },
  { title: "Repeating campaigns", page: "/campaigns/repeat", items: [
    get("/repeat-campaigns", "Campaigns that are sent again by themselves", "repeat-campaigns"),
    post("/repeat-campaigns", "every: day, week or month", "repeat-campaigns", { body: { campaignId: "…", every: "week", firstAt: "2027-01-05T10:00:00+05:30", endAt: "2027-03-31" } }),
    patch("/repeat-campaigns/:id", "Switches it on or off", "repeat-campaigns", { add: { id: ":id" }, body: { on: false } }),
    del("/repeat-campaigns/:id", "Deletes it", "repeat-campaigns?id=:id"),
  ] },
  { title: "Drip campaigns", page: "/drip-campaigns", items: [
    get("/drip-campaigns", "Your drip campaigns", "drip-campaigns"),
    post("/drip-campaigns", "Saves one as a draft", "drip-campaigns", { consent: "bulk", body: { name: "Welcome series", senderPhoneId: "…", contacts: [{ phone: PHONE, name: "Asha" }], steps: [{ type: "template", templateName: "welcome", languageCode: "en", delayValue: 0, delayUnit: "days", variables: ["Asha"] }], legalConsent: true } }),
    get("/drip-campaigns/:id", "One drip campaign", "drip-campaigns/:id", { q: "page,q,status" }),
    patch("/drip-campaigns/:id", "action: start, pause, resume or stop", "drip-campaigns/:id", { body: { action: "start" } }),
    del("/drip-campaigns/:id", "Deletes it", "drip-campaigns/:id"),
  ] },
  { title: "Contacts", page: "/contacts", items: [
    get("/contacts", "Your contacts", undefined, { q: "tag,search,page,limit" }),
    post("/contacts", "Adds or changes a contact", undefined, { body: { phone: PHONE, name: "Asha", tags: ["vip"] } }),
    post("/contacts/import", "Adds up to 20,000 at once", "contacts/manage", { body: { contacts: [{ phone: PHONE, name: "Asha", email: "", tags: ["vip"], customFields: {} }] } }),
    post("/contacts/tags", "Puts tags on contacts, or takes them away. action: addTag or removeTag", "contacts/manage", { via: "PATCH", body: { ids: ["…"], action: "addTag", tags: ["vip"] } }),
    put("/contacts/:id", "Changes one contact", "contacts/manage/:id", { body: { name: "Asha", email: "", notes: "", tags: ["vip"], customFields: {} } }),
    del("/contacts/:id", "Deletes one contact", "contacts/manage/:id"),
    get("/contact-fields", "Your own contact fields", "contact-fields"),
    post("/contact-fields", "Adds a field. type: text, number, date or select", "contact-fields", { body: { label: "Birthday", type: "date" } }),
    del("/contact-fields/:id", "Deletes a field", "contact-fields/:id"),
  ] },
  { title: "Opted-out numbers", page: "/opt-numbers", items: [
    get("/opt-outs", "People who do not want messages", "opt-numbers"),
    post("/opt-outs", "Adds a number", "opt-numbers", { body: { phoneNumber: PHONE, name: "Asha" } }),
    del("/opt-outs/:id", "Takes a number off the list", "opt-numbers/:id"),
  ] },
  { title: "Tags", page: "/tags", items: [
    get("/tags", "Your tags", "tags"),
    post("/tags", "Makes a tag", "tags", { body: { name: "vip" } }),
    del("/tags/:id", "Deletes a tag", "tags/:id"),
  ] },
  { title: "Segments", page: "/segments", items: [
    get("/segments", "Your segments", "segments"),
    post("/segments", "Makes a segment", "segments", { body: { name: "My list", audience: "upload", staticContacts: [{ phone: PHONE, name: "Asha" }] } }),
    get("/segments/:id/contacts", "The people in it now", "segments/:id/contacts"),
    del("/segments/:id", "Deletes a segment", "segments/:id"),
  ] },
  { title: "Forms", page: "/forms", items: [
    get("/forms", "Your forms", "forms"),
    del("/forms/:id", "Deletes a form", "forms/:id"),
    get("/form-responses", "The answers of your forms", "forms/responses"),
  ] },
  { title: "Workflows", page: "/workflows", items: [
    get("/workflows", "Your workflows. Copy the parts of one to make another", "workflow"),
    post("/workflows", "Makes a workflow", "workflow", { body: { name: "Hello", triggers: ["…"], rootStepId: "step1", steps: { step1: "…" } } }),
    put("/workflows/:id", "Changes a workflow, or switches it with active", "workflow", { add: { id: ":id" }, body: { active: false } }),
    del("/workflows/:id", "Deletes a workflow", "workflow/:id"),
  ] },
  { title: "Shop", page: "/ecommerce/products/list", items: [
    get("/products", "Your products", "ecommerce/products"),
    post("/products", "Adds a product. Send a form with images to add photos", "ecommerce/products", { form: true, body: { name: "Mug", categoryId: "…", price: 299, currency: "INR", status: "ACTIVE", inventoryQuantity: 20, description: "Blue mug" } }),
    put("/products/:id", "Changes a product; send everything again", "ecommerce/products/:id", { form: true, body: { name: "Mug", categoryId: "…", price: 249, currency: "INR", status: "ACTIVE", inventoryQuantity: 15 } }),
    del("/products/:id", "Deletes a product", "ecommerce/products/:id"),
    get("/categories", "Product categories", "ecommerce/categories"),
    post("/categories", "Adds a category", "ecommerce/categories", { body: { name: "Kitchen", description: "" } }),
    del("/categories/:id", "Deletes a category", "ecommerce/categories/:id"),
  ] },
  { title: "Catalogues", page: "/ecommerce/catalogues/list", items: [
    get("/catalogues", "Your catalogues", "ecommerce/catalogues"),
    post("/catalogues", "Makes a catalogue", "ecommerce/catalogues", { form: true, body: { name: "All products", description: "", slug: "all", status: "ACTIVE", productIds: ["…"] } }),
    post("/catalogues/:id/sync", "Sends a catalogue to Meta", "ecommerce/catalogues/:id/sync"),
    del("/catalogues/:id", "Deletes a catalogue", "ecommerce/catalogues/:id"),
  ] },
  { title: "WhatsApp shop and orders", page: "/ecommerce/orders", items: [
    get("/shop", "Which catalogue a number shows", "ecommerce/whatsapp-commerce", { q: "phoneNumberId" }),
    get("/orders", "Orders from WhatsApp", "ecommerce/orders", { q: "status,payment,q" }),
    get("/orders/:id", "One order", "ecommerce/orders/:id"),
    get("/orders/:id/shipping", "Connected shipping apps, and the PIN code and state found in the address", "ecommerce/orders/:id/shipping"),
    post("/orders/:id/shipping", "action: rates, book, label, track or cancel. Booking costs money in your shipping app", "ecommerce/orders/:id/shipping", { body: { action: "rates", app: "shiprocket", name: "Asha Verma", phone: "9876543210", address: "12 MG Road", city: "Pune", state: "Maharashtra", pincode: "411001", grams: 500, length: 20, width: 15, height: 5 } }),
    patch("/orders/:id", "status: NEW, CONFIRMED, SHIPPED, DELIVERED or CANCELLED. notify tells the customer", "ecommerce/orders", { add: { id: ":id" }, body: { status: "SHIPPED", notify: true } }),
  ] },
  { title: "Facebook and Instagram", items: [
    get("/social/accounts", "Your connected Pages and Instagram accounts", "meta/status"),
    post("/social/media", "Uploads a photo or video. The answer has the address for a post or an ad", "meta/media", { file: "file" }),
    get("/social/posts", "Your posts", "meta/posts", { q: "from,to,status,limit" }),
    post("/social/posts", "action: publish, schedule (with scheduledAt) or draft", "meta/posts", { body: { action: "draft", accountIds: ["…"], postType: "post", caption: "Hello!", media: [] } }),
    get("/social/posts/:id", "One post", "meta/posts/:id"),
    patch("/social/posts/:id", "Changes a draft or planned post, or action: publish, retry, schedule, unschedule", "meta/posts/:id", { body: { action: "publish" } }),
    del("/social/posts/:id", "Deletes a post. from: allchat, facebook, instagram or both", "meta/posts/:id", { q: "from" }),
    get("/social/comments", "Comments of a post", "meta/comments", { q: "accountId,objectId" }),
    post("/social/comments", "Answers a comment; private: true sends a message instead", "meta/comments", { body: { accountId: "…", objectId: "…", commentId: "…", message: "Thank you!" } }),
    patch("/social/comments", "Hides or shows a comment", "meta/comments", { body: { accountId: "…", commentId: "…", hidden: true } }),
    del("/social/comments", "Deletes a comment", "meta/comments", { q: "accountId,commentId" }),
    put("/social/likes", "Likes a post (objectId) or a comment (commentId) as your account; like: false takes it back", "meta/comments", { body: { accountId: "…", commentId: "…", like: true } }),
    get("/social/hashtags", "Public Instagram posts with a hashtag. kind: top or recent", "meta/hashtags", { q: "accountId,tag,kind,after" }),
    get("/social/products", "Products that can be tagged in an Instagram post (media[].products)", "meta/products", { q: "accountId,q" }),
    get("/social/events", "Coming Instagram events", "meta/events", { q: "accountId" }),
    post("/social/events", "Makes an Instagram event, or changes one when id is sent", "meta/events", { body: { accountId: "…", title: "New Year Sale", start: "2027-01-30T19:00:00+05:30" } }),
    get("/social/influencers", "Finds Instagram influencers; list=partners shows the ones you asked", "meta/creators", { q: "accountId,list,q,username,country,min,max,interest,after" }),
    post("/social/influencers", "Asks an influencer for partnership ads", "meta/creators", { body: { accountId: "…", username: "…" } }),
    get("/social/messenger/offers", "Sent Messenger offers; people=1 counts who asked for offers", "meta/messenger-offers", { q: "accountId,people" }),
    post("/social/messenger/offers", "Sends an offer to everybody who asked for offers. Meta charges your ad account, at most the budget", "meta/messenger-offers", { body: { accountId: "…", adAccountId: "act_…", title: "20% off this weekend", text: "", buttonText: "Shop now", url: "https://your-shop.com", budget: 500, agree: true } }),
    get("/social/messenger/updates", "Templates for order and appointment updates", "meta/messenger-updates", { q: "accountId" }),
    post("/social/messenger/updates", "Makes such a template", "meta/messenger-updates", { body: { accountId: "…", name: "order_sent", language: "en", text: "Hi {{1}}, your order {{2}} is on its way.", examples: ["Asha", "1001"] } }),
    put("/social/messenger/updates", "Sends an update to one customer", "meta/messenger-updates", { body: { conversationId: "…", template: "order_sent", language: "en", values: ["Asha", "1001"] } }),
    get("/social/sales", "Sales and leads told to Meta", "meta/sales"),
    post("/social/sales", "Tells Meta about a sale or lead: conversationId for Messenger and Instagram, or phone and number (phone number id) for WhatsApp", "meta/sales", { body: { conversationId: "…", event: "Purchase", value: 499, currency: "INR" } }),
    get("/social/inbox", "Messenger and Instagram chats", "meta/inbox", { q: "platform,accountId,status,q" }),
    get("/social/inbox/:id", "The messages of one chat", "meta/inbox/:id", { q: "before" }),
    post("/social/inbox/:id", "Answers with text or imageUrl", "meta/inbox/:id", { body: { text: "Hello!" } }),
    get("/social/insights", "Numbers of an account. days: 7, 14 or 28", "meta/insights", { q: "accountId,days" }),
  ] },
  { title: "Team users", items: [
    get("/users", "The people who work in this account, with their own login", "tenant/users"),
    post("/users", "Adds one, if the account may have users", "tenant/users", { body: { name: "asha-sales", password: "at least 8 letters" } }),
    put("/users", "Changes one. action: status (with suspend true or false) or limits", "tenant/users", { body: { userId: "…", action: "status", suspend: true } }),
    del("/users", "Deletes one", "tenant/users", { q: "userId" }),
  ] },
  { title: "Meta ads", items: [
    get("/ads", "Campaigns of an ad account (act) with their numbers", "meta/ads/campaigns", { q: "act,preset" }),
    post("/ads", "Makes campaign, ad set and ad. It is always paused at first", "meta/ads/campaigns", { body: { act: "act_…", name: "Leads", objective: "…", budgetType: "daily", budget: 500, audience: { countries: ["IN"], ageMin: 21, ageMax: 55, genders: [], interests: [] }, placements: { automatic: true, facebook: [], instagram: [] }, creative: { pageId: "…", imageUrl: "https://…", primaryText: "…", headline: "…", cta: "LEARN_MORE", link: "https://…" } } }),
    get("/ads/insights", "Results by day, age, place and more", "meta/ads/insights", { q: "act,preset" }),
    get("/ads/:id", "One campaign", "meta/ads/campaigns/:id", { q: "act,preset" }),
    patch("/ads/:id", "Changes status (ACTIVE or PAUSED), name or budget. ACTIVE starts spending money", "meta/ads/campaigns/:id", { body: { act: "act_…", status: "PAUSED" } }),
    del("/ads/:id", "Deletes a campaign", "meta/ads/campaigns/:id", { q: "act" }),
  ] },
  { title: "Lead ads", items: [
    get("/leads", "Leads from Facebook and Instagram forms", "meta/leads", { q: "q,formId,platform,crm,from,to,page" }),
    post("/leads", "action pull gets the leads of a form, push copies ids into the Lead Pipeline", "meta/leads", { body: { action: "pull", pageId: "…", formId: "…" } }),
    get("/leads/forms", "Your lead forms", "meta/leads/forms"),
  ] },
  { title: "Your own customers", forCustomers: true, items: [
    get("/customers", "Your customers with balance, plan and numbers, and your own balance", undefined, { q: "q,page,limit" }),
    post("/customers", "Adds a customer. It starts with your prices, limits and plan, and no balance. The name is also its login and must be free", undefined, { body: { name: "asha-traders", password: "at least 8 letters" } }),
    post("/customers/login", "Checks the name and password of a customer, for the login page of your own dashboard. The answer has the customer's id", undefined, { body: { name: "asha-traders", password: "what they typed" } }),
    get("/customers/:id", "One customer, also with prices, limits and what is used"),
    patch("/customers/:id", "Changes any of these: name, password, teamUsers (how many people may work in the account), status (active or suspended)", undefined, { body: { teamUsers: 5, status: "active" } }),
    del("/customers/:id", "Deletes a customer"),
    post("/customers/:id/numbers", "Connects a number without Meta's window, for those who have the details already. Most use /connect-link instead. All three come from their Meta account, and Meta is asked if they fit together", undefined, { body: { wabaId: "…", phoneNumberId: "…", accessToken: "…", name: "Asha Traders" } }),
    post("/customers/:id/recharge", "Moves money from your balance to the customer. It moves again with every call: after a time-out, look at the balance first", undefined, { body: { amount: 500 } }),
    put("/customers/:id/prices", "What the customer pays per message in rupees, never less than you pay", undefined, { body: { priceMarketing: 1.1, priceUtility: 0.6, priceAuthentication: 0.5 } }),
    put("/customers/:id/limits", "How much the customer may use, never more than you may. period: day, month, year, total or unlimited", undefined, { body: { limits: { campaigns: { max: 50, period: "month" } } } }),
    put("/customers/:id/plan", "How long the account works, from today: 30d, 2w, 1mo, 1y or unlimited, never longer than your own plan", undefined, { body: { duration: "1mo" } }),
  ] },
];

/** The functions a key can be limited to */
export const PLAIN_GROUPS = API_GROUPS.filter((g) => !g.forCustomers);

const safe = "([A-Za-z0-9_:+-]+)";
/** Finds the address, with the words from its ":places". Dots and slashes never get through. */
export function findEndpoint(method: string, path: string): { group: ApiGroup; item: Endpoint; params: Record<string, string> } | null {
  for (const group of API_GROUPS) for (const item of group.items) {
    if (item.m !== method) continue;
    const names = [...item.path.matchAll(/:(\w+)/g)].map((m) => m[1]);
    const hit = path.match(new RegExp(`^${item.path.replace(/:\w+/g, safe)}$`));
    if (hit) return { group, item, params: Object.fromEntries(names.map((n, i) => [n, hit[i + 1]])) };
  }
  return null;
}
/** Is the address known for another method? For a helpful answer. */
export const methodsOf = (path: string): Method[] => [...new Set((["GET", "POST", "PUT", "PATCH", "DELETE"] as Method[]).filter((m) => findEndpoint(m, path)))];

const fill = (text: string, params: Record<string, string>, encode = false) => text.replace(/:(id|phone)\b/g, (_, n) => (encode ? encodeURIComponent(params[n] || "") : params[n] || ""));
/** The dashboard address with only the allowed words of the query */
export function targetOf(item: Endpoint, params: Record<string, string>, query: URLSearchParams): string {
  const [path, own = ""] = fill(item.to || "", params, true).split("?");
  const q = new URLSearchParams(own);
  for (const k of (item.q || "").split(",").filter(Boolean)) if (query.has(k) && !q.has(k)) q.set(k, query.get(k)!);
  return `/api/${path}${q.size ? `?${q}` : ""}`;
}
/** What is added to the body */
export const addedTo = (item: Endpoint, params: Record<string, string>) => Object.fromEntries(Object.entries(item.add || {}).map(([k, v]) => [k, fill(v, params)]));

/** The call as a command to copy */
export function curlOf(base: string, e: Endpoint, key = "<your API key>") {
  const lines = [`curl -X ${e.m} "${base}/api/v1${e.path}${e.q ? `?${e.q.split(",")[0]}=…` : ""}"`, `  -H "Authorization: Bearer ${key}"`];
  if (e.file) lines.push(`  -F "${e.file}=@/path/to/file"`);
  // A single quote would end the text in the command
  else if (e.body) lines.push(`  -H "Content-Type: application/json"`, `  -d '${JSON.stringify(e.body, null, 2).replace(/'/g, "'\\''")}'`);
  return lines.join(" \\\n");
}
