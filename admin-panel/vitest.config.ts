import { defineConfig } from "vitest/config";
import { alias } from "./alias";

export default defineConfig({
  resolve: { alias },
  test: { name: "admin-panel", include: ["__tests__/**/*.spec.ts"] },
});
