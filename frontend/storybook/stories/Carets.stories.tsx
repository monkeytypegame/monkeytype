import {
  CaretStyleSchema,
  type TribeCarets,
} from "@monkeytype/schemas/configs";
import { For, JSXElement, Show } from "solid-js";

import preview from "#.storybook/preview";

import "../../src/styles/caret.scss";
import type { TribeCaret } from "../../src/ts/states/tribe";

import { CaretElement } from "../../src/ts/components/pages/test/CaretElement";
import { TribeCaretElement } from "../../src/ts/components/pages/test/TribeCaretElement";

const meta = preview.meta({
  title: "Test/Carets",
  component: TribeCaretElement,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
});

const linked: TribeCaret = {
  id: "linked",
  name: "monkeytyper",
  discordId: "102819690287489024",
  discordAvatar: "a_af6c0b8ad26fdd6bcb86ed7bb40ee6e5",
  error: false,
  mistakes: 0,
};

const players: { label: string; caret: TribeCaret }[] = [
  { label: "discord linked", caret: linked },
  {
    label: "guest",
    caret: { id: "guest", name: "Guest", error: false, mistakes: 0 },
  },
  {
    label: "avatar fails to load",
    caret: { ...linked, id: "broken", discordAvatar: "" },
  },
  { label: "error", caret: { ...linked, id: "error", error: true } },
  {
    label: "long name",
    caret: { ...linked, id: "long", name: "averyveryverylongname" },
  },
];

const labelModes: TribeCarets[] = [
  "on",
  "noNames",
  "avatars",
  "avatarsAndNames",
];

const TEXT_BEFORE = "the quick";

/**
 * A caret as Words places it: its top on the line's top, left after
 * TEXT_BEFORE (monospace, so its width is its length in ch). Without text,
 * alone on an empty line.
 */
function CaretOnLine(props: {
  caret: TribeCaret;
  labels: TribeCarets;
  withText: boolean;
}): JSXElement {
  return (
    <div
      class="relative font-mono text-sub"
      style={{
        "font-size": "2rem",
        "line-height": "1.2",
        "min-height": "1.2em",
        "min-width": "1ch",
        "white-space": "nowrap",
      }}
    >
      <Show when={props.withText}>{TEXT_BEFORE} brown fox</Show>
      <div
        class="absolute top-0"
        style={{ left: props.withText ? `${TEXT_BEFORE.length}ch` : "0" }}
      >
        <TribeCaretElement caret={props.caret} labels={props.labels} />
      </div>
    </div>
  );
}

function AllLabels(props: { withText: boolean }): JSXElement {
  return (
    <div
      style={{
        display: "grid",
        "grid-template-columns": "repeat(6, auto)",
        "align-items": "start",
        gap: "4rem 3rem",
      }}
    >
      <div />
      <For each={players}>
        {(player) => <div class="text-sub">{player.label}</div>}
      </For>
      <For each={labelModes}>
        {(labels) => (
          <>
            <div class="text-sub">{labels}</div>
            <For each={players}>
              {(player) => (
                <CaretOnLine
                  caret={player.caret}
                  labels={labels}
                  withText={props.withText}
                />
              )}
            </For>
          </>
        )}
      </For>
    </div>
  );
}

export const WithText = meta.story({
  render: () => <AllLabels withText={true} />,
});

export const WithoutText = meta.story({
  render: () => <AllLabels withText={false} />,
});

export const Playground = meta.story({
  args: { caret: linked, labels: "avatarsAndNames" },
  argTypes: {
    labels: { control: "select", options: labelModes },
  },
  render: (props) => (
    <CaretOnLine
      caret={props.caret ?? linked}
      labels={props.labels}
      withText={true}
    />
  ),
});

/** The caret and pace caret: the same element, in each caret style. */
export const CaretStyles = meta.story({
  render: () => (
    <div
      style={{
        display: "grid",
        "grid-template-columns": "repeat(2, auto)",
        "align-items": "center",
        gap: "1.5rem 3rem",
      }}
    >
      <For each={CaretStyleSchema.options}>
        {(caretStyle) => (
          <>
            <div class="text-sub">{caretStyle}</div>
            <div
              class="relative font-mono text-sub"
              style={{
                "font-size": "2rem",
                "line-height": "1.2",
                "white-space": "nowrap",
              }}
            >
              {TEXT_BEFORE} brown fox
              <div
                class="absolute top-0"
                style={{ left: `${TEXT_BEFORE.length}ch` }}
              >
                <CaretElement
                  element="caret"
                  ref={() => undefined}
                  caretStyle={caretStyle}
                  blink="none"
                />
              </div>
            </div>
          </>
        )}
      </For>
    </div>
  ),
});
