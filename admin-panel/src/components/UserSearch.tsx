import type { AdminUserSummary } from "@monkeytype/contracts/admin";

import { showNoticeNotification } from "@frontend/states/notifications";
import { cn } from "@frontend/utils/cn";
import { useNavigate, useRouter } from "@tanstack/solid-router";
import { createSignal, JSXElement } from "solid-js";

import { api, load } from "../lib/api";
import { can } from "../lib/me";
import { queryClient } from "../lib/query";

// nothing else can have an @, and emails need a higher level
const isEmail = (value: string): boolean => value.includes("@");

// stays when coming back from a user. Not in the url, because of emails
const [getSearch, setSearch] = createSignal<string | null>(null);
export { getSearch };

export function clearSearch(): void {
  setSearch(null);
}

export const searchKey = (value = getSearch()): unknown[] => [
  "findUsers",
  value,
];

const findUsers = async (
  value: string,
  partial: boolean,
): Promise<AdminUserSummary[]> =>
  isEmail(value)
    ? load(api.findUsersByEmail({ body: { value, partial } }))
    : load(api.findUsers({ query: { value, partial } }));

const findExact = async (value: string): Promise<AdminUserSummary[]> =>
  queryClient.query({
    queryKey: [...searchKey(value), "exact"],
    queryFn: async () => findUsers(value, false),
    // so the list doesn't ask again right after the search did
    staleTime: 10_000,
  });

/** Exact matches, or if there are none, the API looks for a part of a name. */
export async function loadUsers(): Promise<{
  users: AdminUserSummary[];
  isExact: boolean;
}> {
  const value = getSearch() ?? "";
  const exact = await findExact(value);
  return exact.length > 0
    ? { users: exact, isExact: true }
    : { users: await findUsers(value, true), isExact: false };
}

/** Opens the user if it's an exact match, or the list of who was found. */
export function UserSearch(props: { large?: boolean }): JSXElement {
  const navigate = useNavigate();
  const router = useRouter();

  const onSubmit = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault();
    const data = new FormData(event.currentTarget as HTMLFormElement);
    const value = (data.get("search") as string).trim();
    if (value === "") return;
    if (isEmail(value) && !can("findUsersByEmail")) {
      showNoticeNotification("Your level can't search by email");
      return;
    }
    // searching for the same again looks again
    void queryClient.invalidateQueries({ queryKey: searchKey(value) });
    setSearch(value);

    // shows that it's searching, and the error if it fails
    await navigate({ to: "/users" });
    const visit = router.state.location.state.__TSR_key;
    const exact = await findExact(value).catch(() => []);
    const [user] = exact;
    // unless they searched for something else or left in the meantime
    const isWaiting =
      getSearch() === value &&
      router.state.location.pathname === "/users" &&
      router.state.location.state.__TSR_key === visit;
    if (isWaiting && user !== undefined && exact.length === 1) {
      void navigate({ to: "/users/$uid", params: { uid: user.uid } });
    }
  };

  return (
    <form onSubmit={(event) => void onSubmit(event)}>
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
        class={cn(
          "w-full [&::-webkit-search-cancel-button]:appearance-none",
          props.large && "px-3 py-5 sm:p-5 sm:text-xl",
        )}
        autocomplete="off"
        data-bwignore=""
        data-1p-ignore=""
        data-lpignore="true"
        data-form-type="other"
        value={getSearch() ?? ""}
      />
    </form>
  );
}
