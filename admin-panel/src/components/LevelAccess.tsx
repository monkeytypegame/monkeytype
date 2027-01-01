import { cn } from "@frontend/utils/cn";
import { adminContract } from "@monkeytype/contracts/admin";
import { EndpointMetadata } from "@monkeytype/contracts/util/api";
import {
  AdminLevel,
  AdminLevelSchema,
  hasAdminLevel,
} from "@monkeytype/schemas/admin";
import { For, JSXElement } from "solid-js";

// everybody with access has the first two, the last is part of another
const HIDDEN = new Set(["getMe", "logout", "getConfigurationSchema"]);

/** What becomes possible at a level, as the endpoints declare it. */
const getAccess = (level: AdminLevel): string[] =>
  Object.entries(adminContract)
    .filter(([name, { metadata }]) => {
      const { requireAdminLevel }: EndpointMetadata = metadata;
      return requireAdminLevel === level && !HIDDEN.has(name);
    })
    .map(([, { summary }]) => summary.replace(/^get /, "see "));

/** Everything admins can do, with what the level can't do greyed out. */
export function LevelAccess(props: { level: AdminLevel }): JSXElement {
  return (
    <div class="grid gap-4 text-sm">
      <For each={AdminLevelSchema.options}>
        {(level, index) => (
          <div
            class={cn(
              "transition-opacity",
              !hasAdminLevel(props.level, level) && "opacity-25",
            )}
          >
            <div class="text-main">
              {level}
              <span class="text-sub">
                {index() === 0 ? " can" : " can also"}
              </span>
            </div>
            <ul class="grid list-disc gap-x-8 gap-y-1 pl-5 marker:text-sub sm:grid-cols-2">
              <For each={getAccess(level)}>{(it) => <li>{it}</li>}</For>
            </ul>
          </div>
        )}
      </For>
    </div>
  );
}
