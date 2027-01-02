/** Instagram's limits, used by both the Create Post screen and the server. Checked December 2026. */
export const IG_CAPTION_MAX = 2200;
/** help.instagram.com/351460621611097: "You can use up to 5 tags on a post" (was 30 until December 2025). */
export const IG_HASHTAG_MAX = 5;
/** @names in a caption (Meta's IG User Media page). */
export const IG_MENTION_MAX = 20;
/**
 * Meta's page for publishing from an app (IG User Media) says 3. The Instagram app itself allows 5,
 * but sending more than 3 from AllChat may make the whole post fail.
 */
export const IG_COLLAB_MAX = 3;
/** People tagged on one photo or video. Meta gives no number for this; 20 is what is widely reported. */
export const IG_PEOPLE_MAX = 20;
/** Products tagged on one photo or video. In a post with several items it is 5 on each, and 20 together. */
export const igProductMax = (items: number) => (items > 1 ? 5 : 20);
export const IG_PRODUCTS_TOTAL = 20;

export const mentionCount = (t: string) => (t.match(/(^|[^\w@.])@[A-Za-z0-9._]+/g) || []).length;
