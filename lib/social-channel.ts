/** Workflows on Facebook and Instagram are linked to an account by "fb:<Page id>" or "ig:<account id>". Safe for the browser. */
export type SocialPlatform = "facebook" | "instagram";

export const socialChannelId = (platform: string, accountId: string) => `${platform === "instagram" ? "ig" : "fb"}:${accountId}`;
export const isSocialChannel = (id?: string | null) => !!id && /^(fb|ig):/.test(id);
export const socialPlatform = (id: string): SocialPlatform => (id.startsWith("ig:") ? "instagram" : "facebook");

/** Steps that work there. The others need a phone number. */
export const SOCIAL_STEPS = ["message", "url_action", "call_action", "delay_node", "condition_node", "business_hours_node", "split_node", "goto_node"];
