/* eslint-disable @typescript-eslint/no-explicit-any */
import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import User from "@/models/User";
import { connectDB } from "@/lib/mongodb";
import { resolveSwitchTarget, sessionFieldsFor } from "@/lib/account-switch";

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        name: { label: "Username", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.name || !credentials?.password) {
          throw new Error("CredentialsSignin"); 
        }

        await connectDB();
        const user = await User.findOne({ name: credentials.name });
        if (!user) throw new Error("CredentialsSignin");

        if (user.password !== credentials.password) throw new Error("CredentialsSignin"); 

        if ((user as any).accountStatus === "suspended") throw new Error("ACCOUNT_SUSPENDED");

        if (user.planExpiry) {
          const expiry = new Date(user.planExpiry);
          if (!isNaN(expiry.getTime()) && expiry < new Date()) throw new Error("PLAN_EXPIRED");
        }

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
          whiteLabel: user.whiteLabel, // ✅ PASS WHITE LABEL DATA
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
    async jwt({ token, user, trigger, session }) {
      const t = token as any;
      if (user) {
        token.id = user.id;
        t.isTenant = (user as any).isTenant;
        t.tenantId = (user as any).tenantId;
        t.parentTenantId = (user as any).parentTenantId;
        t.parentTenantName = (user as any).parentTenantName;
        t.whiteLabel = (user as any).whiteLabel; // ✅ SAVE TO TOKEN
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
          t.whiteLabel = f.whiteLabel;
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
        (session.user as any).whiteLabel = (token as any).whiteLabel; // ✅ EXPOSE TO SESSION
        (session.user as any).originalId = (token as any).originalId || token.id;
        (session.user as any).originalName = (token as any).originalName || token.name;
      }
      return session;
    },
  },
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  secret: process.env.NEXTAUTH_SECRET,
};
