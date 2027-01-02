import AsyncContent from "@frontend/components/common/AsyncContent";
import { JSXElement, Show } from "solid-js";

import { Button } from "../components/Button";
import { DataTable } from "../components/DataTable";
import { openDialog } from "../components/Dialog";
import { Page } from "../components/Page";
import { Time } from "../components/Time";
import { api, load } from "../lib/api";
import { run, useLoad } from "../lib/query";

const RELOAD = [["getLinks"]];

export function LinksPage(): JSXElement {
  const links = useLoad(
    () => ["getLinks"],
    async () => load(api.getLinks()),
  );

  const add = (): void =>
    openDialog({
      title: "add link",
      fields: [
        { name: "path", label: "mktp.co/" },
        { name: "target", label: "opens", value: "https://" },
        {
          name: "serverSide",
          label: "redirect on the server",
          type: "checkbox",
          value: "true",
        },
      ],
      submit: "add",
      onSubmit: async ({ path = "", target = "", serverSide }) =>
        run(
          api.addLink({
            body: { path, target, serverSide: serverSide === "true" },
          }),
          RELOAD,
        ),
    });

  const remove = (path: string): void =>
    openDialog({
      title: "delete link",
      text: `mktp.co/${path} will stop working.`,
      submit: "delete",
      danger: true,
      onSubmit: async () => run(api.deleteLink({ params: { path } }), RELOAD),
    });

  return (
    <Page
      title="links"
      fa={{ icon: "fa-link" }}
      actions={<Button fa={{ icon: "fa-plus" }} text="add" onClick={add} />}
    >
      <AsyncContent queries={{ links }}>
        {({ linksData }) => (
          <DataTable
            rows={linksData()}
            empty="No links."
            columns={[
              {
                name: "link",
                cell: (link) => (
                  <Button
                    variant="text"
                    class="p-0 whitespace-nowrap"
                    href={`https://mktp.co/${link.path}`}
                    text={`mktp.co/${link.path}`}
                  />
                ),
              },
              {
                name: "opens",
                class: "min-w-48 wrap-anywhere",
                cell: (link) => link.target,
              },
              { name: "clicks", cell: (link) => link.totalClicks ?? 0 },
              {
                name: "last click",
                cell: (link) => (
                  <Show when={link.lastClick} fallback="never">
                    {(time) => <Time value={time()} age />}
                  </Show>
                ),
              },
              {
                name: "",
                cell: (link) => (
                  <Button
                    variant="text"
                    fa={{ icon: "fa-trash", fixedWidth: true }}
                    balloon={{ text: "delete", position: "left" }}
                    onClick={() => remove(link.path)}
                  />
                ),
              },
            ]}
          />
        )}
      </AsyncContent>
    </Page>
  );
}
