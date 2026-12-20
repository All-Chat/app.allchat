/* eslint-disable @typescript-eslint/no-explicit-any */
import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import User from "@/models/User";
import { connectDB } from "@/lib/mongodb";
import { resolveSwitchTarget, sessionFieldsFor } from "@/lib/account-switch";
import { findBrandOwnerByHost, hostFromHeaders, userBelongsToOwner } from "@/lib/whitelabel";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { logActivity } from "@/lib/activity";

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        name: { label: "Username", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, req) {
        if (!credentials?.name || !credentials?.password) {
          throw new Error("CredentialsSignin"); 
        }

        await connectDB();
        const user = await User.findOne({ name: credentials.name });
        if (!user) throw new Error("CredentialsSignin");

        const host = hostFromHeaders(req?.headers as any);
        const loginFailed = (reason: string) =>
          logActivity({ userId: String(user._id), type: "login", status: "failed", message: `Login failed: ${reason}`, meta: { host } });

        if (user.password !== credentials.password) {
          loginFailed("wrong password");
          throw new Error("CredentialsSignin");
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
        logActivity({ userId: String(user._id), type: "login", status: "success", message: `Logged in${host ? ` on ${host}` : ""}`, meta: { host } });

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
    {
      id: "admin-impersonate",
      name: "Admin Impersonate",
      type: "credentials",
      credentials: {},
      async authorize() { return null; },
    },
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
        t.originalName = user.name;
      }
      // Sessions from before dashboard switching existed
      if (!t.originalId && t.id) {
        t.originalId = t.id;
        t.originalName = token.name;
      }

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
      }
      return session;
    },
  },
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  secret: process.env.NEXTAUTH_SECRET,
};
