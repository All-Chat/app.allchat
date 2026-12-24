/**
 * Has the plan ended? Banks take an auto-pay amount on the day itself or some days later, so an account with auto-pay
 * keeps working until graceUntil. Client-safe.
 */
type Dates = { planExpiry?: Date | string | null; graceUntil?: Date | string | null } | null | undefined;
export const planEndOf = (u: Dates): number => (u?.planExpiry ? Math.max(new Date(u.planExpiry).getTime(), u.graceUntil ? new Date(u.graceUntil).getTime() : 0) : 0);
export const planOver = (u: Dates, now = Date.now()) => {
  const end = planEndOf(u);
  return end > 0 && end < now;
};
/** The same for a database search: users whose plan has ended */
export const overQuery = (now = new Date()) => ({ planExpiry: { $ne: null, $lt: now }, $or: [{ graceUntil: null }, { graceUntil: { $lt: now } }] });
