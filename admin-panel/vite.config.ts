import tailwindcss from "@tailwindcss/vite";
import autoprefixer from "autoprefixer";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import solidPlugin from "vite-plugin-solid";
import { envConfig } from "../frontend/vite-plugins/env-config";
import { languageHashes } from "../frontend/vite-plugins/language-hashes";
import { alias } from "./alias";
import {
  frontendStatic,
  frontendStaticDir,
} from "./vite-plugins/frontend-static";

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const isDevelopment = mode !== "production";

  return {
    plugins: [
      envConfig({ isDevelopment, clientVersion: "admin-panel", env }),
      languageHashes({ skip: true }),
      solidPlugin(),
      tailwindcss(),
      frontendStatic([
        "images/favicon/favicon.svg",
        "layouts/qwerty.json",
        "webfonts/LexendDeca-Regular.woff2",
        "webfonts/RobotoMono-Regular.woff2",
      ]),
    ],
    // the build only gets the files above
    publicDir: command === "serve" ? frontendStaticDir : false,
    css: { postcss: { plugins: [autoprefixer({})] } },
    resolve: {
      alias,
      // the frontend's components have their own copies
      dedupe: [
        "solid-js",
        "@tanstack/solid-query",
        "@tanstack/solid-router",
        "chart.js",
      ],
    },
    server: {
      port: 3002,
      // passkeys only work on the origin the backend expects
      strictPort: true,
      fs: { allow: [fileURLToPath(new URL("..", import.meta.url))] },
    },
    optimizeDeps: { exclude: ["@fortawesome/fontawesome-free"] },
  };
});
