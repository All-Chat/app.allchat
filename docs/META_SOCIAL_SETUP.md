# Meta integration — setup checklist

AllChat now has three new sidebar sections:

| Section | Pages |
|---|---|
| **Social Media** | Connected Accounts · Create Post · Content Calendar · Social Inbox · Comments · Social Insights |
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

## 3. Webhooks

Webhooks → choose the object, **Callback URL** = `https://YOUR-DOMAIN/api/meta/webhook`,
**Verify token** = the value of `META_SOCIAL_VERIFY_TOKEN` in `.env.local`.

| Object | Fields to subscribe |
|---|---|
| **Page** | `messages`, `messaging_postbacks`, `message_echoes`, `message_reads`, `feed`, `leadgen` |
| **Instagram** | `messages`, `comments` |

WhatsApp keeps its own webhook (`/api/webhook`) — don't change it.
Requests are checked with the app secret signature (`X-Hub-Signature-256`).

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

## 5. Server

- The site must be on a **public https domain** (`APP_URL` in `.env.local`). Meta can't reach
  `localhost`, so webhooks and photo/video publishing only work on the live server.
- Uploaded post/ad media is stored in `storage/social-media/` (already git-ignored) and served
  publicly at `/api/meta/media/<random-name>` so Meta can download it. Back this folder up with
  the rest of `storage/`.
- Scheduled posts are published by the background loop in `instrumentation.ts` (every minute).
- If you use Nginx, allow large uploads for videos: `client_max_body_size 300m;`

## 6. Try it

1. Social Media → **Connected Accounts** → *Continue with Facebook* → allow every permission and tick your Pages.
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
