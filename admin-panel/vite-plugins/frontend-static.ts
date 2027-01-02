import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Plugin } from "vite";

export const frontendStaticDir = fileURLToPath(
  new URL("../../frontend/static", import.meta.url),
);

/** Adds single files of the frontend's static folder to the build. */
export function frontendStatic(files: string[]): Plugin {
  return {
    name: "frontend-static",
    apply: "build",
    generateBundle() {
      for (const fileName of files) {
        this.emitFile({
          type: "asset",
          fileName,
          source: readFileSync(`${frontendStaticDir}/${fileName}`),
        });
      }
    },
  };
}
