import type { AdminUserSummary } from "@monkeytype/contracts/admin";

import { showNoticeNotification } from "@frontend/states/notifications";
import { useNavigate } from "@tanstack/solid-router";
import { createSignal, JSXElement } from "solid-js";

import { api, load } from "../lib/api";
import { can } from "../lib/me";
import { queryClient } from "../lib/query";
import { Button } from "./Button";

type Search = {
  value: string;
  partial: boolean;
};

// nothing else can have an @, and emails need a higher level
const isEmail = (value: string): boolean => value.includes("@");

// stays when coming back from a user. Not in the url, because of emails
const [getSearch, setSearch] = createSignal<Search | null>(null);
export { getSearch };

export const searchKey = (): unknown[] => ["findUsers", getSearch()];

export async function loadUsers(): Promise<AdminUserSummary[]> {
  const search = getSearch() as Search;
  return isEmail(search.value)
    ? await load(api.findUsersByEmail({ body: search }))
    : await load(api.findUsers({ query: search }));
}

/** Opens the user if it's an exact match, or the list of who was found. */
export function UserSearch(): JSXElement {
  const navigate = useNavigate();

  const onSubmit = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault();
    const data = new FormData(event.currentTarget as HTMLFormElement);
    const value = (data.get("search") as string).trim();
    if (value === "") return;
    if (isEmail(value) && !can("findUsersByEmail")) {
      showNoticeNotification("Your level can't search by email");
      return;
    }
    const partial = data.get("partial") !== null;
    setSearch({ value, partial });

    // the list shows the error if it fails
    const found = await queryClient
      .query({ queryKey: searchKey(), queryFn: loadUsers, staleTime: 0 })
      .catch(() => []);
    const [user] = found;
    if (!partial && user !== undefined && found.length === 1) {
      void navigate({ to: "/users/$uid", params: { uid: user.uid } });
    } else {
      void navigate({ to: "/users" });
    }
  };

  return (
    <form
      class="flex flex-wrap items-center gap-2"
      onSubmit={(event) => void onSubmit(event)}
    >
      <input
        ref={(element) => queueMicrotask(() => element.focus())}
        // browsers fill a field that mentions names and emails even with
        // autocomplete off, but not a search
        type="search"
        name="search"
        aria-label="search"
        placeholder={
          can("findUsersByEmail")
            ? "name, email, discord id or uid"
            : "name, discord id or uid"
        }
        class="min-w-0 flex-1 basis-48 [&::-webkit-search-cancel-button]:appearance-none"
        autocomplete="off"
        data-bwignore=""
        data-1p-ignore=""
        data-lpignore="true"
        data-form-type="other"
        value={getSearch()?.value ?? ""}
      />
      <label class="flex items-center gap-2 text-sub">
        <input
          type="checkbox"
          name="partial"
          // oxlint-disable-next-line react/checked-requires-onchange-or-readonly -- read on submit
          checked={getSearch()?.partial ?? false}
        />
        partial match
      </label>
      <Button type="submit" fa={{ icon: "fa-search" }} text="search" />
    </form>
  );
}
