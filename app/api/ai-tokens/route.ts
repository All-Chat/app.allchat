import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { readTokenRupees } from "@/lib/ai-token-price";
import { incrementUsage, limitGuard } from "@/lib/limits";
import { buyTokens, tokenWallet } from "@/lib/ai-tokens";

const fail = (error: string, status: number, more = {}) => Response.json({ success: false, error, ...more }, { status });

/** The signed-in person and the main account that owns the tokens */
async function mine() {
  const userId = (await getServerSession(authOptions))?.user?.id;
  const w = userId ? await tokenWallet(userId) : null;
  return w && { ...w, canBuy: w.payerId === userId };
}

export async function GET() {
  try {
    const m = await mine();
    return m ? Response.json({ success: true, wallet: m.wallet, balance: m.balance, canBuy: m.canBuy }) : fail("Unauthorized", 401);
  } catch (e) {
    console.error("[AI tokens]", (e as Error)?.message);
    return fail("Could not load your AI tokens", 500);
  }
}

/** { rupees }: moves this amount from the balance into AI tokens */
export async function POST(req: Request) {
  try {
    const m = await mine();
    if (!m) return fail("Unauthorized", 401);
    if (!m.canBuy) return fail("Only the main account can buy AI tokens. Please ask its owner.", 403);
    const rupees = readTokenRupees((await req.json().catch(() => null))?.rupees);
    if (typeof rupees === "string") return fail(rupees, 400);
    const blocked = await limitGuard(m.payerId, "aiTokenBuys");
    if (blocked) return blocked;
    const wallet = await buyTokens(m.payerId, rupees);
    if (wallet) await incrementUsage(m.payerId, "aiTokenBuys");
    return wallet ? Response.json({ success: true, wallet }) : fail("Your balance is not enough for this. Add balance first.", 402, { addBalance: true });
  } catch (e) {
    console.error("[AI tokens]", (e as Error)?.message);
    return fail("Could not buy AI tokens. Please check your tokens before you try again.", 500);
  }
}
