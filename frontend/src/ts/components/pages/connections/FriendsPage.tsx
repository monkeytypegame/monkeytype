import { FriendsList } from "./FriendsList";
import { PendingRequests } from "./PendingRequests";

export function FriendsPage() {
  return (
    <div class="flex min-w-0 flex-col gap-8">
      <PendingRequests />
      <FriendsList />
    </div>
  );
}
