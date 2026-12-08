/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    instrumentationHook: true,
    serverComponentsExternalPackages: ["postgres"],
  },
  // The background and logo are fixed files: let browsers keep them for a day instead of asking every visit.
  async headers() {
    const day = [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }];
    return [
      { source: "/landing-bg.webp", headers: day },
      { source: "/logo-sm.png", headers: day },
    ];
  },
  webpack: (config) => {
    // pino-pretty / encoding are optional deps of wallet libs; silence resolution noise.
    config.resolve.fallback = { ...config.resolve.fallback, fs: false, net: false, tls: false };
    // Optional Privy integrations Ruky doesn't use (Farcaster mini apps, EVM smart wallets).
    config.resolve.alias = {
      ...config.resolve.alias,
      "@farcaster/mini-app-solana": false,
      "@farcaster/miniapp-sdk": false,
      "@abstract-foundation/agw-client": false,
      permissionless: false,
    };
    return config;
  },
};
export default nextConfig;
