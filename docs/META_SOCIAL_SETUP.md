# Meta integration — setup checklist

AllChat now has three new sidebar sections:

| Section | Pages |
|---|---|
| **Social Media** | Connected Accounts · Create Post · Content Calendar · Social Inbox · Comments · Social Insights · Hashtag Search · Influencers · Instagram Events · Messenger Offers & Updates · Sales Tracking |
| **Meta Ads** | Ad Campaigns · Create Ad Campaign · Ad Performance |
| **Lead Ads** | Lead Submissions · Lead Forms · Lead Sync Settings |

Everything uses the Meta app already in `.env.local` (`META_APP_ID` / `META_APP_SECRET`).
Follow these steps once in the [Meta developer dashboard](https://developers.facebook.com/apps).

---

## 1. Add products to the Meta app

In your app → **Add product**:

- **Facebook Login for Business** (or "Facebook Login")
- **Webhooks**
- **Messenger** (for Page DMs)
- **Instagram** → *API setup with Facebook login* (for IG publishing, comments, DMs)
- **Marketing API** (for ads)

## 2. Facebook Login settings

Facebook Login → Settings → **Valid OAuth Redirect URIs**:

```
https://YOUR-DOMAIN/api/meta/auth/callback
```

(The exact value is shown in AllChat → Social Media → Connected Accounts → "Meta app setup".)

*Optional:* if you create a **Facebook Login for Business configuration**, put its id in
`.env.local` as `META_SOCIAL_CONFIG_ID=` — AllChat will then use it instead of the scope list.

## 2b. Login with Instagram only (no Facebook Page)

1. In the Meta app: **Use cases → Manage messaging & content on Instagram → Customize → API setup with Unified login**.
   (The tab shows only when the app belongs to a business portfolio.)
2. **Configure your app → Create new configuration**. Permissions: `instagram_basic`, `instagram_content_publish`,
   `instagram_manage_comments`, `instagram_manage_messages`, `instagram_manage_insights`. Remove the ads ones.
   For the newer features also: `instagram_manage_engagement`, `instagram_manage_contents`, `instagram_manage_upcoming_events`,
   `instagram_manage_events`, `instagram_shopping_tag_products`, `catalog_management`, `instagram_creator_marketplace_discovery`,
   `instagram_branded_content_ads_brand`. The configuration must show the label **Instagram Login Compatible**.
   Token expiry: **never**.
3. **Redirect URL**: `https://YOUR-DOMAIN/api/meta/auth/callback` (the same one as above).
4. **Configure webhooks**: same callback URL and verify token as in step 3; fields `messages` and `comments`.
5. Put the configuration ID in `.env.local` as `META_INSTAGRAM_CONFIG_ID=` and restart AllChat.

Permissions that already have Advanced Access need no new review. The customer needs a Business or Creator account and
access to the business portfolio it belongs to. Ads, boosting and lead forms still need the Facebook login.

## 3. Webhooks

Webhooks → choose the object, **Callback URL** = `https://YOUR-DOMAIN/api/meta/webhook`,
**Verify token** = the value of `META_SOCIAL_VERIFY_TOKEN` in `.env.local`.

| Object | Fields to subscribe |
|---|---|
| **Page** | `messages`, `messaging_postbacks`, `message_echoes`, `message_reads`, `feed`, `leadgen` |
| **Instagram** | `messages`, `comments` |

WhatsApp keeps its own webhook (`/api/webhook`) — don't change it.
Requests are checked with the app secret signature (`X-Hub-Signature-256`).

## 3b. Privacy links (required for App Review)

| Where in the Meta app | URL |
|---|---|
| App settings → Basic → **Privacy Policy URL** | `https://YOUR-DOMAIN/privacy` |
| App settings → Basic → **Data deletion** → *Data deletion callback URL* | `https://YOUR-DOMAIN/api/meta/data-deletion` |
| Facebook Login for Business → Settings → **Deauthorize callback URL** | `https://YOUR-DOMAIN/api/meta/deauthorize` |

Both callbacks check Meta's `signed_request` with the app secret. A deletion request removes the
Facebook tokens, Pages / Instagram accounts, DMs, posts, Lead Ads submissions and ad billing details
AllChat stored for that person, and Meta shows them a confirmation code they can check at
`https://YOUR-DOMAIN/meta-data-deletion`.

## 4. Permissions (App Review)

While the app is in **Development mode**, only people with a role on the app (admin / developer / tester)
can connect. To let any business connect, request **Advanced Access** for:

```
pages_show_list            pages_read_engagement     pages_manage_posts
pages_manage_engagement    pages_read_user_content   pages_manage_metadata
pages_messaging            read_insights             business_management
instagram_basic            instagram_content_publish instagram_manage_comments
instagram_manage_insights  instagram_manage_messages
ads_management             ads_read                  leads_retrieval
```

Meta asks for a screen recording of each feature — record the matching AllChat page.
**Business Verification** is required for Advanced Access.

### Newer features (each needs its own App Review)

| Permission | Feature in AllChat |
| --- | --- |
| `instagram_manage_contents` | Delete an Instagram post (Content Calendar) |
| `instagram_manage_engagement` | Like Instagram posts and comments (Comments) |
| `instagram_shopping_tag_products`, `catalog_management` | Tag products (Create Post) |
| `instagram_manage_upcoming_events` | Instagram Events |
| `instagram_creator_marketplace_discovery` | Influencers: search |
| `instagram_branded_content_ads_brand` | Influencers: ask for partnership ads |
| Feature `Instagram Public Content Access` | Hashtag Search |
| `marketing_messages_messenger` | Messenger offers. Also accept the terms in Messenger → Messenger API settings → Advanced |
| `pages_utility_messaging` | Messenger updates |
| `page_events`, `instagram_manage_events`, `whatsapp_business_manage_events` | Sales Tracking |

After approval add them to the login configurations (`META_SOCIAL_CONFIG_ID`, `META_INSTAGRAM_CONFIG_ID`, and the WhatsApp
Embedded Signup one for `whatsapp_business_manage_events`), then customers connect again. Without a configuration, set
`META_EXTRA_SCOPES=1` after **all** of them are approved: one name that is not approved makes the whole login fail.

## 5. Server

- The site must be on a **public https domain** (`APP_URL` in `.env.local`). Meta can't reach
  `localhost`, so webhooks and photo/video publishing only work on the live server.
- Uploaded post/ad media is stored in `storage/social-media/` (already git-ignored) and served
  publicly at `/api/meta/media/<random-name>` so Meta can download it. Back this folder up with
  the rest of `storage/`.
- Scheduled posts are published by the background loop in `instrumentation.ts` (every minute).
- If you use Nginx, allow large uploads for videos: `client_max_body_size 300m;`

## 6. Try it

1. Social Media → **Connected Accounts** → *Connect Facebook* → allow every permission and tick your Pages.
2. **Create Post** → pick a Page → *Publish now*.
3. Send your Page a Messenger message → it appears in **Social Inbox**.
4. Lead Ads → **Lead Sync Settings** → choose a default pipeline stage → use Meta's
   [Lead Ads Testing Tool](https://developers.facebook.com/tools/lead-ads-testing) → the lead appears
   in **Lead Submissions** and in **Lead Pipeline**.
5. Meta Ads → **Create Ad Campaign** → it's created **paused**; turn it on from **Ad Campaigns**
   (a confirm box shows the budget first).

## Notes & limits (set by Meta)

- Instagram: max 2,200 caption characters, 30 hashtags, 10 carousel items; posts can't be deleted through the API.
- DMs: free replies for 24 h after the customer's last message, then 7 days as "Human agent".
- Insights: some metrics need 100+ followers; Meta retires metrics from time to time — missing ones are listed under the charts.
- Facebook user tokens last ~60 days, but the Page tokens made from them don't expire. After 60 days posting,
  inbox, comments, insights and Lead Ads keep working; only Meta Ads and "Refresh" need a one-click Reconnect.
  AllChat warns 10 days before. Page tokens only stop if the person changes their Facebook password, removes
  AllChat's access, or loses admin rights on the Page.

## Team access

Social Media → Connected Accounts → **Team access** decides what team members (sub-users) may do:
publish posts, reply to DMs/comments, change ad campaigns (off by default — it spends money) and manage
leads. Billing & Payments, connecting and disconnecting are always owner-only. Pages hidden for a user
in Team → Users are also blocked on the server, not just in the sidebar.

## WhatsApp message to new leads

Lead Ads → Lead Sync Settings → **Send a WhatsApp message to every new lead** (owner only). Pick an
approved template, the sending number and the country code for 10-digit numbers. Placeholders:
`{name}`, `{first_name}`, `{phone}`, `{email}`, `{form}`, `{campaign}`, `{ad}`, `{page}` and any form
field such as `{city}`. Only leads that arrive through the webhook are messaged automatically — leads
downloaded from old forms never are. Messages appear in Live Chat and are charged like other templates.

## Location search in Create Ad

**Google (optional, paid above a free amount).** Finds cities, areas, shops and landmarks, on a Google map:
1. Open console.cloud.google.com, pick or make a project and turn on billing (a card is needed).
2. APIs & Services → Library: turn on **Places API (New)** and **Map Tiles API**.
3. APIs & Services → Credentials → Create credentials → API key. Restrict it to those two APIs, and to the server's IP address.
4. Put it in `.env.local` as `GOOGLE_MAPS_API_KEY=...` and restart AllChat. The key is never sent to the browser.
5. Set a budget alert and daily quotas in Google Cloud, because Google charges for use above its free amount.

A Google city, state or PIN is matched to Meta's own location. Anything else becomes a circle on the map. If the key
stops working, the search below is used and the admin sees why on the page.

**Without a key.** "tata motr ambla" finds Tata Motors in Ambala: the city is corrected with a GeoNames list
(`lib/data/cities.tsv`), and businesses come from Overture Maps, a free worldwide list. The first search in a city
downloads that area (a few seconds) and keeps it in `storage/places-cache`, which is safe to delete.

A business that is not in that list is searched by name in the whole country on OpenStreetMap (Photon, also free).
Still missing? The list has a link that opens the search in Google Maps. Paste the company's link into the search box:
its name is remembered for the account, so typing the name or its initials finds it next time.
