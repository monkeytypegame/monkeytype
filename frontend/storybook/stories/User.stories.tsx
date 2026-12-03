import { createSignal, onCleanup } from "solid-js";

import preview from "#.storybook/preview";

import { User } from "../../src/ts/components/common/User";

const meta = preview.meta({
  title: "Common/User",
  component: User,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
});

// oxlint-disable-next-line no-unused-vars
function SpinnerCycleUser(props: {
  data: Record<string, unknown>;
}): ReturnType<typeof User> {
  const [showSpinner, setShowSpinner] = createSignal(false);
  const interval = setInterval(() => {
    setShowSpinner((prev) => !prev);
  }, 2000);
  onCleanup(() => clearInterval(interval));
  //@ts-expect-error - just for testing, ignore type issues
  return <User user={{ ...props.data }} showSpinner={showSpinner()} />;
}

export const Default = meta.story({
  render: () => {
    const data = {
      uid: "user123",
      name: "monkeytyper",
      isPremium: true,
      banned: true,
    };
    return (
      <div class="grid grid-cols-[auto_1fr] place-items-start gap-4 [--themable-button-text:var(--sub-color)]">
        <div class="text-sub">With avatar:</div>
        <User user={{ ...data }} />
        <div class="text-sub">No avatar:</div>
        <User user={{ ...data }} showAvatar={false} />
        <div class="text-sub">Avatar fallback:</div>
        <User user={data} />
        <div class="text-sub">Avatar fallback with color:</div>
        <User user={data} avatarFallback="user-circle" avatarColor="sub" />
        <div class="text-sub">Flag color:</div>
        <User user={{ ...data }} flagsColor="sub" />
        <div class="text-sub">Hide name on small screen:</div>
        <User user={{ ...data }} hideNameOnSmallScreens={true} />
        <div class="text-sub">Level:</div>
        <User user={{ ...data }} level={10} />
        <div class="text-sub">Level no flags:</div>
        <User
          user={{ ...data, isPremium: undefined, banned: undefined }}
          level={10}
        />
        <div class="text-sub">Show spinner (cycling):</div>
        <SpinnerCycleUser data={data} />
      </div>
    );
  },
});

export const WithBadge = meta.story({
  render: () => (
    <User
      user={{
        uid: "user123",
        name: "monkeytyper",
        badgeId: 1,
      }}
    />
  ),
});

export const Premium = meta.story({
  render: () => (
    <User
      user={{
        uid: "user123",
        name: "monkeytyper",
        badgeId: 6,
        isPremium: true,
      }}
    />
  ),
});

export const Banned = meta.story({
  render: () => (
    <User
      user={{
        uid: "user123",
        name: "monkeytyper",
        banned: true,
      }}
    />
  ),
});

export const NoAvatar = meta.story({
  render: () => (
    <User
      user={{
        uid: "user123",
        name: "monkeytyper",
        badgeId: 13,
        isPremium: true,
      }}
      showAvatar={false}
    />
  ),
});

export const FullyLoaded = meta.story({
  render: () => (
    <User
      user={{
        uid: "user123",
        name: "monkeytyper",
        badgeId: 1,
        isPremium: true,
      }}
    />
  ),
});
