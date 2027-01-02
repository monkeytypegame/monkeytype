import { fileURLToPath } from "node:url";
import { workspacePackagesAlias } from "../frontend/vite-plugins/workspace-packages";

/** `@frontend/` is the site's source, also in tsconfig.json. */
export const alias = [
  {
    find: /^@frontend\//,
    replacement: fileURLToPath(new URL("../frontend/src/ts/", import.meta.url)),
  },
  ...workspacePackagesAlias,
];
