/* eslint-disable @typescript-eslint/no-explicit-any */
import { TelegramBot, TelegramChat } from "@/models/Telegram";
import { tgRoute, tg, TgError, TOKEN_RE, encryptToken, botToken, newSecret, publicBase, webhookUrl, syncWebhook, TG_PAGES, TG_UPDATES } from "@/lib/telegram";

export const runtime = "nodejs";

const UPDATES = TG_UPDATES;

function botView(bot: any) {
  return {
    botId: bot.botId,
    username: bot.username,
    firstName: bot.firstName,
    tokenHint: bot.tokenHint,
    welcomeMessage: bot.welcomeMessage || "",
    connectedAt: bot.connectedAt,
    link: bot.username ? `https://t.me/${bot.username}` : "",
  };
}

/** Connection status, health and numbers for the Telegram pages. */
export const GET = tgRoute(
  async (actor) => {
    const bot: any = await TelegramBot.findOne({ userId: actor.ownerId });
    if (!bot) return Response.json({ connected: false, isOwner: actor.isOwner, httpsReady: publicBase().startsWith("https://") });
    const [people, unread, blocked] = await Promise.all([
      TelegramChat.countDocuments({ userId: actor.ownerId, botId: bot.botId }),
      TelegramChat.aggregate([{ $match: { userId: actor.ownerId, botId: bot.botId } }, { $group: { _id: null, n: { $sum: "$unread" } } }]),
      TelegramChat.countDocuments({ userId: actor.ownerId, botId: bot.botId, blocked: true }),
    ]);
    // Webhook health straight from Telegram (shows delivery errors, e.g. the site was down)
    let health: any = null;
    try {
      let info: any = await tg(botToken(bot), "getWebhookInfo");
      // Wrong address (e.g. it was set to a domain that redirects): fix it right away.
      // Telegram then re-delivers the waiting messages.
      const missingUpdates = TG_UPDATES.some((u) => !(info.allowed_updates || TG_UPDATES).includes(u));
      if ((info.url !== webhookUrl(String(bot._id)) || missingUpdates) && publicBase().startsWith("https://")) {
        await syncWebhook(bot);
        info = await tg(botToken(bot), "getWebhookInfo");
      }
      health = {
        // An old error that's already over (nothing waiting, not recent) doesn't count
        ok:
          info.url === webhookUrl(String(bot._id)) &&
          !(info.last_error_date && ((info.pending_update_count || 0) > 0 || Date.now() / 1000 - info.last_error_date < 15 * 60)),
        urlMatches: info.url === webhookUrl(String(bot._id)),
        pending: info.pending_update_count || 0,
        lastError: info.last_error_message || "",
        lastErrorAt: info.last_error_date ? new Date(info.last_error_date * 1000) : null,
      };
    } catch (e: any) {
      health = { ok: false, urlMatches: false, pending: 0, lastError: e.message, lastErrorAt: null, tokenDead: e instanceof TgError && e.code === 401 };
    }
    return Response.json({
      connected: true,
      isOwner: actor.isOwner,
      bot: botView(bot),
      stats: { people, unread: unread[0]?.n || 0, blocked },
      health,
    });
  },
  { pages: [...TG_PAGES] }
);

/** Connect a bot: check the token, point its webhook at AllChat, save it. */
export const POST = tgRoute(
  async (actor, req: Request) => {
    const { token: raw } = await req.json().catch(() => ({}));
    const token = String(raw || "").trim();
    if (!TOKEN_RE.test(token)) throw new TgError("That doesn't look like a bot token. It looks like 123456789:AAE… — copy it from @BotFather.");
    const base = publicBase();
    if (!base.startsWith("https://"))
      throw new TgError("Telegram can only send messages to a public https address. Set APP_URL (or NEXTAUTH_URL) to your https domain, e.g. https://app.allchat.in.", 400);

    const me: any = await tg(token, "getMe");
    if (!me?.is_bot) throw new TgError("This token doesn't belong to a bot.");
    const botId = String(me.id);
    const taken = await TelegramBot.findOne({ botId, userId: { $ne: actor.ownerId } }).lean();
    if (taken) throw new TgError("This bot is already connected to another AllChat account. Disconnect it there first, or make a new bot with @BotFather.", 409);

    const existing: any = await TelegramBot.findOne({ userId: actor.ownerId });
    // Switching to a different bot: stop the old one sending here
    if (existing && existing.botId !== botId) {
      await tg(botToken(existing), "deleteWebhook", { drop_pending_updates: false }).catch(() => {});
    }
    const secret = newSecret();
    const doc: any =
      existing ||
      new TelegramBot({ userId: actor.ownerId, botId, tokenEnc: encryptToken(token), webhookSecret: secret, connectedBy: actor.actorId });
    doc.set({
      botId,
      username: me.username || "",
      firstName: me.first_name || "",
      tokenEnc: encryptToken(token),
      tokenHint: token.slice(-4),
      webhookSecret: secret,
      connectedBy: actor.actorId,
      connectedAt: existing && existing.botId === botId ? existing.connectedAt : new Date(),
    });
    await doc.validate();

    await tg(token, "setWebhook", { url: webhookUrl(String(doc._id)), secret_token: secret, allowed_updates: UPDATES, max_connections: 40 });
    await doc.save();
    return Response.json({ success: true, bot: botView(doc) });
  },
  { ownerOnly: true, pages: [...TG_PAGES] }
);

/** Change settings (welcome message). */
export const PATCH = tgRoute(
  async (actor, req: Request) => {
    const body = await req.json().catch(() => ({}));
    const bot: any = await TelegramBot.findOne({ userId: actor.ownerId });
    if (!bot) throw new TgError("Connect your Telegram bot first.", 409);
    if (body.welcomeMessage !== undefined) bot.welcomeMessage = String(body.welcomeMessage).slice(0, 2000);
    if (body.resync) await syncWebhook(bot);
    await bot.save();
    return Response.json({ success: true, bot: botView(bot) });
  },
  { ownerOnly: true, pages: [...TG_PAGES] }
);

/** Disconnect: stop Telegram sending to AllChat. Chats stay, so reconnecting the same bot brings them back. */
export const DELETE = tgRoute(
  async (actor) => {
    const bot: any = await TelegramBot.findOne({ userId: actor.ownerId });
    if (!bot) return Response.json({ success: true });
    try {
      await tg(botToken(bot), "deleteWebhook", { drop_pending_updates: false });
    } catch {
      /* token may already be revoked; disconnect anyway */
    }
    await bot.deleteOne();
    return Response.json({ success: true });
  },
  { ownerOnly: true, pages: [...TG_PAGES] }
);
