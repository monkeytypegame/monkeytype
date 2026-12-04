import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

const virtualModuleId = "virtual:firebase-config";
const resolvedVirtualModuleId = `\0${virtualModuleId}`;

const CONFIG_ENV_MAP = {
  apiKey: "FIREBASE_API_KEY",
  authDomain: "FIREBASE_AUTH_DOMAIN",
  projectId: "FIREBASE_PROJECT_ID",
  appId: "FIREBASE_APP_ID",
  storageBucket: "FIREBASE_STORAGE_BUCKET",
  messagingSenderId: "FIREBASE_MESSAGING_SENDER_ID",
  databaseURL: "FIREBASE_DATABASE_URL",
} as const;

const REQUIRED_KEYS: (keyof typeof CONFIG_ENV_MAP)[] = [
  "apiKey",
  "authDomain",
  "projectId",
  "appId",
];

function readEnvValue(env: Record<string, string>, key: string): string {
  return (env[key] ?? "").trim();
}

export function hasFirebaseEnvConfig(env: Record<string, string>): boolean {
  return Object.values(CONFIG_ENV_MAP).some(
    (envKey) => readEnvValue(env, envKey) !== "",
  );
}

export function firebaseConfigPlugin(options: {
  isDevelopment: boolean;
  env: Record<string, string>;
  frontendDir: string;
}): Plugin | null {
  if (options.isDevelopment) return null;

  if (!hasFirebaseEnvConfig(options.env)) {
    const liveFile = path.resolve(
      options.frontendDir,
      "src/ts/constants/firebase-config-live.ts",
    );
    if (!fs.existsSync(liveFile)) {
      throw new Error(
        "production: Firebase config missing. Set FIREBASE_API_KEY, FIREBASE_AUTH_DOMAIN, FIREBASE_PROJECT_ID, and FIREBASE_APP_ID in frontend/.env.production (see frontend/.env.production.example) or create frontend/src/ts/constants/firebase-config-live.ts.",
      );
    }
    return null;
  }

  const missing = REQUIRED_KEYS.filter(
    (key) => readEnvValue(options.env, CONFIG_ENV_MAP[key]) === "",
  ).map((key) => CONFIG_ENV_MAP[key]);

  if (missing.length > 0) {
    throw new Error(
      `production: Missing required Firebase env vars: ${missing.join(", ")}`,
    );
  }

  const config: Record<string, string> = {};
  for (const [prop, envKey] of Object.entries(CONFIG_ENV_MAP)) {
    const val = readEnvValue(options.env, envKey);
    if (val !== "") {
      config[prop] = val;
    }
  }

  return {
    name: "virtual-firebase-config",
    resolveId(source) {
      if (source === virtualModuleId) return resolvedVirtualModuleId;
      return undefined;
    },
    load(id) {
      if (id === resolvedVirtualModuleId) {
        return `export const firebaseConfig = ${JSON.stringify(config)};`;
      }
      return undefined;
    },
  };
}
