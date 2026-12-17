// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import type { ProxyOptions } from "vite";

const port = Number(process.env["PORT"]) || 8080;
const backendUrl = process.env["VITE_BACKEND_URL"];

const serverFnProxy: ProxyOptions | undefined = backendUrl
  ? {
      target: backendUrl,
      changeOrigin: true,
      configure: (proxy) => {
        proxy.on("proxyReq", (proxyReq) => {
          proxyReq.setHeader("origin", backendUrl);
        });
      },
    }
  : undefined;

export default defineConfig({
  vite: {
    server: {
      port,
      strictPort: Boolean(process.env["PORT"]),
      ...(backendUrl && serverFnProxy
        ? {
            proxy: {
              "/api": {
                target: backendUrl,
                changeOrigin: true,
              },
              "/_serverFn": serverFnProxy,
            },
          }
        : {}),
    },
  },
  nitro: {
    preset: "vercel",
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
