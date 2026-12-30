import { ApeKeyNameSchema } from "@monkeytype/schemas/ape-keys";
import { tryCatch } from "@monkeytype/util/trycatch";
import { createColumnHelper } from "@tanstack/solid-table";
import { format as dateFormat } from "date-fns";
import { createMemo, Show } from "solid-js";
import { z } from "zod";

import {
  ApeKeyEntry,
  insertApeKey,
  removeApeKey,
  renameApeKey,
  updateApeKeyEnabled,
  useApeKeyLiveQuery,
} from "../../../collections/ape-keys";
import { isApeKeysDenied } from "../../../states/account-settings";
import { showModal } from "../../../states/modals";
import { showSimpleModal } from "../../../states/simple-modal";
import { replaceSpacesWithUnderscores } from "../../../utils/strings";
import AsyncContent from "../../common/AsyncContent";
import { Balloon } from "../../common/Balloon";
import { Button } from "../../common/Button";
import { Fa } from "../../common/Fa";
import {
  DataTable,
  DataTableColumnDef,
  DataTableFeatures,
} from "../../common/table/DataTable";
import { Section } from "./utils";

export function ApeKeysTab() {
  const columns = createMemo(() => getColumns());
  const apeKeyQuery = useApeKeyLiveQuery();
  return (
    <>
      <Section
        title="ape keys"
        fa={{ icon: "fa-key" }}
        description=<>
          Generate Ape Keys to access certain API endpoints (
          <Button
            text="documentation"
            href="https://api.monkeytype.com/docs"
            variant="text"
          />
          ).
        </>
        button={{
          text: "generate new key",
          onClick: addNewKey,
        }}
        disabled={isApeKeysDenied() === true}
        disabledDescription=<>
          <Fa icon="fa-times" /> You have lost access to Ape Keys. Please
          contact support if you believe this is a mistake.
        </>
      />
      <Show when={isApeKeysDenied() !== true}>
        <AsyncContent collections={{ apeKeyQuery }}>
          {({ apeKeyQueryData }) => (
            <>
              <Show when={apeKeyQueryData().some((it) => it.blocked)}>
                <div>
                  <Fa icon="fa-ban" class="text-error" /> Keys with this icon
                  are blocked, because they may have been exposed in a security
                  incident. They no longer work. Generate a new key, use it in
                  your apps, then delete the blocked one.
                </div>
              </Show>
              <DataTable
                id="apeKeys"
                columns={columns()}
                data={apeKeyQueryData()}
                fallback={
                  <div class="text-center text-sub">
                    You don&lsquo;t have any ape keys yet.
                  </div>
                }
              />
            </>
          )}
        </AsyncContent>
      </Show>
    </>
  );
}

function getColumns(): DataTableColumnDef<ApeKeyEntry>[] {
  const defineColumn = createColumnHelper<DataTableFeatures, ApeKeyEntry>()
    .accessor;

  const columns = [
    defineColumn("_id", {
      header: "active",
      cell: (info) => (
        <Show
          when={!info.row.original.blocked}
          fallback={
            <Balloon inline text="blocked" class="p-[0.5em]">
              <Fa icon="fa-ban" fixedWidth class="text-error" />
            </Balloon>
          }
        >
          <Button
            variant="text"
            fa={
              info.row.original.enabled
                ? { fixedWidth: true, icon: "fa-check-square" }
                : { variant: "regular", fixedWidth: true, icon: "fa-square" }
            }
            onClick={() =>
              void updateApeKeyEnabled({
                apeKeyId: info.getValue(),
                enabled: !info.row.original.enabled,
              })
            }
          />
        </Show>
      ),
    }),
    defineColumn("name", {
      header: "name",
    }),
    defineColumn("createdOn", {
      header: "created on",
      cell: (info) => dateFormat(info.getValue(), "dd MMM yyyy HH:mm"),
    }),
    defineColumn("modifiedOn", {
      header: "modified on",
      cell: (info) => dateFormat(info.getValue(), "dd MMM yyyy HH:mm"),
    }),
    defineColumn("lastUsedOn", {
      header: "last used on",
      cell: (info) =>
        info.getValue() === -1
          ? "-"
          : dateFormat(info.getValue(), "dd MMM yyyy HH:mm"),
    }),
    defineColumn("_id", {
      header: "",
      cell: (info) => (
        <div class="flex justify-end gap-2">
          <Button
            fa={{ fixedWidth: true, icon: "fa-pen" }}
            balloon={{ text: "rename" }}
            onClick={() => showRenameModal(info.getValue())}
          />
          <Button
            fa={{ fixedWidth: true, icon: "fa-trash-alt" }}
            balloon={{ text: "delete" }}
            onClick={() => {
              showSimpleModal({
                title: "Delete Ape key",
                text: "Are you sure?",
                buttonText: "delete",
                execFn: async () => {
                  const { error } = await tryCatch(
                    removeApeKey({ apeKeyId: info.getValue() }),
                  );
                  if (error !== null) {
                    return { status: "error", message: error.message };
                  }
                  return { status: "success", message: "Key deleted" };
                },
              });
            }}
          />
        </div>
      ),
    }),
  ];

  //mark each column non sortable
  return columns.map((it) => ({ ...it, enableSorting: false }));
}

function addNewKey(): void {
  showSimpleModal({
    title: "Generate new Ape key",
    buttonText: "generate",
    schema: z.object({ name: ApeKeyNameSchema }),
    inputs: {
      name: {
        type: "text",
        placeholder: "Name",
        preprocess: replaceSpacesWithUnderscores,
      },
    },

    execFn: async ({ name }) => {
      const { error } = await tryCatch(insertApeKey({ name }));

      if (error !== null) {
        return { status: "error", message: error.message };
      }

      return {
        status: "success",
        message: "Key generated",
        afterHide: (): void => {
          showModal("ViewApeKey");
        },
      };
    },
  });
}

function showRenameModal(apeKeyId: string): void {
  showSimpleModal({
    title: "Edit Ape key",
    buttonText: "edit",
    schema: z.object({ name: ApeKeyNameSchema }),
    inputs: {
      name: {
        type: "text",
        placeholder: "name",
        preprocess: replaceSpacesWithUnderscores,
      },
    },

    execFn: async ({ name }) => {
      const { error } = await tryCatch(renameApeKey({ apeKeyId, name }));

      if (error !== null) {
        return { status: "error", message: error.message };
      }

      return {
        status: "success",
        message: "Key updated",
      };
    },
  });
}
