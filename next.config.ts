import { existsSync } from "node:fs";
import { join } from "node:path";

/** The logo for the dark look: put public/logo-dark.svg (or .png) there and build again. Without it the normal logo stays. */
const LOGO_DARK = ["logo-dark.svg", "logo-dark.png"].find((f) => existsSync(join(process.cwd(), "public", f)));

/** @type {import('next').NextConfig} */
// Browser security headers for every page and API response
const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }, // always use https
  { key: "X-Frame-Options", value: "SAMEORIGIN" }, // no embedding our pages on other sites (clickjacking)
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(self)" },
];

const nextConfig = {
  poweredByHeader: false,
  env: { LOGO_DARK: LOGO_DARK ? `/${LOGO_DARK}` : "" },
  // They read their own files, so they are not bundled
  serverExternalPackages: ['pdfkit', 'nodemailer'],
  // A page opened before shows at once when you come back (its data is always loaded fresh).
  experimental: { staleTimes: { dynamic: 300 } },
  async headers() {
    // Answers of the app and files of customers stay out of Google. The app icon must stay visible.
    const hide = ["/api/((?!app-icon).*)", "/uploads/:path*"].map((source) => ({ source, headers: [{ key: "X-Robots-Tag", value: "noindex" }] }));
    return [{ source: "/:path*", headers: SECURITY_HEADERS }, ...hide];
  },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  webpack: (config: any, { isServer }: { isServer: boolean }) => {
    // Our own code: lib/billing means billing.ts, also when an old billing.js lies next to it (Next looks for .js first)
    config.module.rules.push({ test: /\.(ts|tsx|js|jsx|mjs)$/, exclude: /node_modules/, resolve: { extensions: ['.ts', '.tsx', '.js', '.mjs', '.jsx', '.json', '.wasm'] } });
    // Prevent bundling of node-specific modules in the browser
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
      path: false,
      crypto: false,
      sharp: false,
      'onnxruntime-node': false,
    };
    
    return config;
  },
};

export default nextConfig;