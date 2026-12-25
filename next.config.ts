import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  webpack: (config, { isServer, webpack }) => {
    config.resolve = config.resolve ?? {};
    config.resolve.alias = {
      ...(config.resolve.alias ?? {}),
      canvas: false,
      "onnxruntime-node": false,
    };

    if (!isServer) {
      config.resolve.fallback = {
        ...(config.resolve.fallback ?? {}),
        fs: false,
        path: false,
        crypto: false,
        stream: false,
        zlib: false,
        http: false,
        https: false,
        canvas: false,
      };
      config.plugins = config.plugins ?? [];
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(
          /^node:/,
          (resource: { request: string }) => {
            resource.request = resource.request.replace(/^node:/, "");
          }
        )
      );
    }

    return config;
  },
  turbopack: {
    resolveAlias: {
      canvas: "./lib/empty-module.ts",
      "onnxruntime-node": "./lib/empty-module.ts",
      "node:fs": "./lib/empty-module.ts",
      "node:https": "./lib/empty-module.ts",
    },
  },
};

export default nextConfig;
