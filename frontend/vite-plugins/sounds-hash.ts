import { Plugin } from "vite";
import { readdirSync, readFileSync } from "fs";
import { createHash } from "crypto";

const virtualModuleId = "virtual:sounds-hash";
const resolvedVirtualModuleId = `\0${virtualModuleId}`;

const soundDirectories = ["./static/sound", "./static/sounds"];

/** One hash of every sound file's path and content. */
function getHash(): string {
  const hash = createHash("sha256");
  for (const directory of soundDirectories) {
    const files = readdirSync(directory, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".wav"))
      // the same hash on every system
      .map((file) => file.replaceAll("\\", "/"))
      .sort();
    for (const file of files) {
      const path = `${directory}/${file}`;
      hash.update(path).update(readFileSync(path));
    }
  }
  return hash.digest("hex").slice(0, 8);
}

export function soundsHash(options?: { skip: boolean }): Plugin {
  return {
    name: "virtual-sounds-hash",
    resolveId(id) {
      if (id === virtualModuleId) return resolvedVirtualModuleId;
      return undefined;
    },
    load(id) {
      if (id === resolvedVirtualModuleId) {
        const hash = options?.skip ? "" : getHash();
        return `export const soundsHash = ${JSON.stringify(hash)};`;
      }
      return undefined;
    },
  };
}
