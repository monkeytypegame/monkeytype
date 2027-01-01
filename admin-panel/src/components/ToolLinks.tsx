import AsyncContent from "@frontend/components/common/AsyncContent";
import { FaProps } from "@frontend/components/common/Fa";
import { For, JSXElement, Show } from "solid-js";

import { api, load } from "../lib/api";
import { can } from "../lib/me";
import { run, useLoad } from "../lib/query";
import { Button } from "./Button";
import { openDialog } from "./Dialog";

const RELOAD = [["getTools"]];

const TILE = "min-w-0 flex-col px-2 py-5 sm:flex-row sm:text-lg";

type Tool = { name: string; url: string; fa?: FaProps };

/** Always there. This repository is public, so only add public addresses. */
const BUILT_IN: Tool[] = [
  {
    name: "monitoring",
    url: "https://monitoring.monkeytype.com/",
    fa: { icon: "fa-chart-line" },
  },
  {
    name: "status page",
    url: "https://monkeytype.instatus.com/",
    fa: { icon: "fa-heartbeat" },
  },
  {
    name: "github",
    url: "https://github.com/monkeytypegame/monkeytype",
    fa: { icon: "fa-github", variant: "brand" },
  },
  {
    name: "pull requests",
    url: "https://github.com/monkeytypegame/monkeytype/pulls",
    fa: { icon: "fa-code-branch" },
  },
  {
    name: "issues",
    url: "https://github.com/monkeytypegame/monkeytype/issues",
    fa: { icon: "fa-exclamation-circle" },
  },
];

/** The deploy page and links to what admins use outside of the panel, owners can add more. */
export function ToolLinks(): JSXElement {
  const tools = useLoad(
    () => ["getTools"],
    async () => load(api.getTools()),
  );

  const add = (): void =>
    openDialog({
      title: "add link",
      fields: [
        { name: "name", label: "name" },
        { name: "url", label: "opens", value: "https://" },
      ],
      submit: "add",
      onSubmit: async ({ name = "", url = "" }) =>
        run(api.addTool({ body: { name, url } }), RELOAD),
    });

  const remove = (): void =>
    openDialog({
      title: "remove link",
      fields: [
        {
          name: "id",
          label: "link",
          type: "select",
          options: (tools.data ?? []).map((it) => ({
            value: it._id,
            text: it.name,
          })),
        },
      ],
      submit: "remove",
      danger: true,
      onSubmit: async ({ id = "" }) =>
        run(api.deleteTool({ params: { id } }), RELOAD),
    });

  return (
    <div class="grid gap-2">
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))]">
        <Show when={can("deploy")}>
          <div class="relative grid">
            <Button
              to="/deploy"
              fa={{ icon: "fa-rocket" }}
              class={TILE}
              text="deploy"
            />
            {/* in the middle of the gap, so every button is equally wide */}
            <div class="absolute inset-y-0 -right-[7px] w-0.5 rounded bg-sub" />
          </div>
        </Show>
        <ToolButtons tools={BUILT_IN} />
        <AsyncContent queries={{ tools }}>
          {({ toolsData }) => <ToolButtons tools={toolsData()} />}
        </AsyncContent>
      </div>
      <Show when={tools.isSuccess}>
        <div class="flex flex-wrap gap-2">
          <Show when={can("addTool")}>
            <Button
              variant="text"
              fa={{ icon: "fa-plus" }}
              text="add link"
              onClick={add}
            />
          </Show>
          <Show when={can("deleteTool") && (tools.data?.length ?? 0) > 0}>
            <Button
              variant="text"
              fa={{ icon: "fa-trash" }}
              text="remove link"
              onClick={remove}
            />
          </Show>
        </div>
      </Show>
    </div>
  );
}

function ToolButtons(props: { tools: Tool[] }): JSXElement {
  return (
    <For each={props.tools}>
      {(tool) => (
        <Button
          href={tool.url}
          fa={{ icon: "fa-external-link-alt", ...tool.fa }}
          class={TILE}
          text={tool.name}
        />
      )}
    </For>
  );
}
