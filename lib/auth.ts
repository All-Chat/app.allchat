/* eslint-disable @typescript-eslint/no-explicit-any */
import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import User from "@/models/User";
import { connectDB } from "@/lib/mongodb";
import { resolveSwitchTarget, sessionFieldsFor } from "@/lib/account-switch";
import { findBrandOwnerByHost, hostFromHeaders, userBelongsToOwner } from "@/lib/whitelabel";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { logActivity } from "@/lib/activity";
import { deviceFromLogin } from "@/lib/device-name";
import { loginEnded } from "@/lib/session-end";
import { hashPassword, verifyPassword } from "@/lib/passwords";
import { clearFailures, clientIp, lockedSeconds, recordFailure } from "@/lib/login-throttle";
import { decryptSecret, hashRecovery, verifyTotp } from "@/lib/totp";

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        name: { label: "Username", type: "text" },
        password: { label: "Password", type: "password" },
        otp: { label: "Two-factor code", type: "text" },
      },
      async authorize(credentials, req) {
        if (!credentials?.name || !credentials?.password) {
          throw new Error("CredentialsSignin"); 
        }

        await connectDB();
        const ip = clientIp(req?.headers);
        // Too many wrong passwords recently for this username or IP
        // During a lock even the correct password is refused
        const wait = await lockedSeconds(credentials.name, ip);
        if (wait) throw new Error(`TOO_MANY_ATTEMPTS:${wait}`);
        /** Wrong details: say how many tries are left, or lock when none are */
        const wrong = async (code: string): Promise<never> => {
          const { left, lockSeconds } = await recordFailure(credentials.name, ip);
          throw new Error(lockSeconds > 0 ? `TOO_MANY_ATTEMPTS:${lockSeconds}` : `${code}:${left}`);
        };

        const user = await User.findOne({ name: credentials.name });
        if (!user) await wrong("WRONG_CREDENTIALS");

        const host = hostFromHeaders(req?.headers as any);
        // Shown to the AllChat admin under Manage → Logins
        const from = { host, ip, ...deviceFromLogin(req?.headers, (credentials as any).device) };
        const loginFailed = (reason: string) =>
          logActivity({ userId: String(user._id), type: "login", status: "failed", message: `Login failed: ${reason}`, meta: from });

        const check = await verifyPassword(user.password, credentials.password);
        if (!check.ok) {
          loginFailed("wrong password");
          await wrong("WRONG_CREDENTIALS");
        }
        await clearFailures(credentials.name);
        // Old plain-text password: store it as a hash from now on
        if (check.needsUpgrade) {
          await User.updateOne({ _id: user._id }, { $set: { password: await hashPassword(credentials.password) } }).catch(() => {});
        }

        if ((user as any).accountStatus === "suspended") {
          loginFailed("account suspended");
          throw new Error("ACCOUNT_SUSPENDED");
        }

        if (user.planExpiry) {
          const expiry = new Date(user.planExpiry);
          if (!isNaN(expiry.getTime()) && expiry < new Date()) {
            loginFailed("plan expired");
            throw new Error("PLAN_EXPIRED");
          }
        }

        // On a client's white label domain, only that client, its sub-users, its reseller customers and the AllChat admin may sign in.
        const brandOwner = await findBrandOwnerByHost(host);
        if (brandOwner && !isPlatformAdmin(user.name) && !(await userBelongsToOwner(user, brandOwner))) {
          loginFailed(`not allowed on ${host}`);
          throw new Error("WRONG_DOMAIN");
        }
        // Two-factor authentication: ask for the code after a correct password
        if ((user as any).twoFactor?.enabled && (user as any).twoFactor?.secret) {
          const otp = String((credentials as any).otp || "").trim();
          if (!otp) throw new Error("OTP_REQUIRED");
          let otpOk = verifyTotp(decryptSecret((user as any).twoFactor.secret), otp);
          if (!otpOk) {
            // A one-time recovery code also works (and is used up)
            const h = hashRecovery(otp);
            const codes: string[] = (user as any).twoFactor.recoveryCodes || [];
            if (codes.includes(h)) {
              otpOk = true;
              await User.updateOne({ _id: user._id }, { $pull: { "twoFactor.recoveryCodes": h } });
              logActivity({ userId: String(user._id), type: "security", status: "info", message: "Used a 2FA recovery code to log in" });
            }
          }
          if (!otpOk) {
            loginFailed("wrong two-factor code");
            await wrong("OTP_INVALID");
          }
        }

        logActivity({ userId: String(user._id), type: "login", status: "success", message: `Logged in${host ? ` on ${host}` : ""}`, meta: from });

        let parentTenantName = null;
        if (user.parentTenantId) {
          const parent = await User.findOne({ tenantId: user.parentTenantId }).select("name").lean();
          if (parent) parentTenantName = parent.name;
        }

        return {
          id: user._id.toString(),
          name: user.name,
          isTenant: user.isTenant,
          tenantId: user.tenantId,
          parentTenantId: user.parentTenantId,
          parentTenantName: parentTenantName,
        } as any;
      },
    }),
  ],
  callbacks: {
    // next-auth's client parses this with new URL(), so it must always be a full URL.
    // Allows your own domain and white label client domains (so users stay on the domain they're on).
    async redirect({ url, baseUrl }) {
      if (url.startsWith("/")) return `${baseUrl}${url}`;
      try {
        const u = new URL(url);
        if (u.origin === baseUrl) return url;
        if (u.protocol === "https:" && (await findBrandOwnerByHost(hostFromHeaders({ host: u.host })))) return url;
      } catch {}
      return baseUrl;
    },
    async jwt({ token, user, trigger, session }) {
      const t = token as any;
      if (user) {
        token.id = user.id;
        t.isTenant = (user as any).isTenant;
        t.tenantId = (user as any).tenantId;
        t.parentTenantId = (user as any).parentTenantId;
        t.parentTenantName = (user as any).parentTenantName;
        // The account that really logged in; only this server code sets it.
        t.originalId = user.id;
        // When this login happened (the AllChat admin panel needs a recent login)
        t.loginAt = Date.now();
        t.originalName = user.name;
      }
      // Sessions from before dashboard switching existed
      if (!t.originalId && t.id) {
        t.originalId = t.id;
        t.originalName = token.name;
      }
      // Logged out by the admin: next-auth then treats it as no login and clears the cookie
      if (!user && t.originalId && (await loginEnded(String(t.originalId), t.loginAt))) throw new Error("Login ended by the admin");

      // Dashboard switch requested with useSession().update({ switchTo })
      if (trigger === "update" && (session as any)?.switchTo) {
        const target = await resolveSwitchTarget(String(t.originalId), String((session as any).switchTo));
        if (target) {
          const f = await sessionFieldsFor(target);
          token.id = f.id;
          token.name = f.name;
          t.isTenant = f.isTenant;
          t.tenantId = f.tenantId;
          t.parentTenantId = f.parentTenantId;
          t.parentTenantName = f.parentTenantName;
          token.sub = f.id;
          // Audit trail: who opened whose dashboard
          if (String(f.id) !== String(t.originalId)) {
            logActivity({
              userId: String(f.id),
              type: "dashboard_opened",
              status: "info",
              actorName: String(t.originalName || ""),
              message: `Dashboard opened by ${t.originalName || "another account"} (no password needed)`,
            });
          }
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).id = token.id;
        (session.user as any).isTenant = (token as any).isTenant;
        (session.user as any).tenantId = (token as any).tenantId;
        (session.user as any).parentTenantId = (token as any).parentTenantId;
        (session.user as any).parentTenantName = (token as any).parentTenantName;
        (session.user as any).originalId = (token as any).originalId || token.id;
        (session.user as any).originalName = (token as any).originalName || token.name;
        (session.user as any).loginAt = (token as any).loginAt || null;
      }
      return session;
    },
  },
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  secret: process.env.NEXTAUTH_SECRET,
};
