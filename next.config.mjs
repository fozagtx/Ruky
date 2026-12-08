/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    instrumentationHook: true,
    serverComponentsExternalPackages: ["postgres"],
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
