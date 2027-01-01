import { AddPsaRequest } from "@monkeytype/contracts/admin";

import { api } from "../lib/api";
import { run } from "../lib/query";
import { openDialog } from "./Dialog";

export const PSA_LEVELS = { "-1": "error", "0": "notice", "1": "success" };

/** Asks for the details of a new psa and adds it. */
export function openPsaDialog(
  initial: Partial<AddPsaRequest> & { message: string } = { message: "" },
): void {
  openDialog({
    title: "add psa",
    text: "Everybody on the site sees it.",
    fields: [
      {
        name: "message",
        label: "message",
        type: "textarea",
        value: initial.message,
      },
      {
        name: "level",
        label: "looks like",
        type: "select",
        options: Object.entries(PSA_LEVELS).map(([value, text]) => ({
          value,
          text,
        })),
        value: `${initial.level ?? 0}`,
      },
      {
        name: "sticky",
        label: "can't be dismissed",
        type: "checkbox",
        value: `${initial.sticky ?? false}`,
      },
    ],
    submit: "add",
    onSubmit: async ({ message = "", level, sticky }) =>
      run(
        api.addPsa({
          body: {
            message,
            level: Number(level) as AddPsaRequest["level"],
            sticky: sticky === "true",
          },
        }),
        [["psas"]],
      ),
  });
}
