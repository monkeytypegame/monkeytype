import { For, Index, JSXElement, Setter, Show } from "solid-js";

import type { CustomTextIncomingData } from "./CustomTextModal";

import { hideModal } from "../../states/modals";
import {
  showErrorNotification,
  showSuccessNotification,
} from "../../states/notifications";
import { showSimpleModal } from "../../states/simple-modal";
import {
  deleteCustomText,
  getCustomText,
  getCustomTextIsPipeDelimiter,
  getCustomTextLongProgress,
  getCustomTextNames,
  setCustomTextLongProgress,
  setCustomTextSettings,
} from "../../test/engine/custom-text";
import { download } from "../../utils/misc";
import { AnimatedModal } from "../common/AnimatedModal";
import { Button } from "../common/Button";
import { Separator } from "../common/Separator";

function getSavedText(name: string, long: boolean): string {
  let text = getCustomText(name, long);
  if (long) {
    text = text.slice(getCustomTextLongProgress(name));
  }
  return text.join(getCustomTextIsPipeDelimiter(name, long) ? "|" : " ");
}

export function SavedTextsModal(props: {
  setChainedData: Setter<CustomTextIncomingData>;
}): JSXElement {
  const names = () => getCustomTextNames(false);
  const longNames = () => getCustomTextNames(true);

  const handleNameClick = (name: string, long: boolean) => {
    const text = getSavedText(name, long);
    props.setChainedData({
      text,
      name,
      long,
      pipeDelimiter: getCustomTextIsPipeDelimiter(name, long),
    });
    hideModal("SavedTexts");
  };

  const handleDelete = (name: string, long: boolean) => {
    showSimpleModal({
      title: "Delete custom text",
      text: `Are you sure you want to delete custom text ${name}?`,
      buttonText: "delete",
      execFn: async () => {
        deleteCustomText(name, long);
        return {
          status: "success",
          message: "Custom text deleted",
        };
      },
    });
  };

  const handleResetProgress = (name: string) => {
    showSimpleModal({
      title: "Reset progress for custom text",
      text: `Are you sure you want to reset your progress for custom text ${name}?`,
      buttonText: "reset",
      execFn: async () => {
        setCustomTextLongProgress(name, 0);
        setCustomTextSettings({
          text: getCustomText(name, true),
          pipeDelimiter: getCustomTextIsPipeDelimiter(name, true),
          savedCustomText: { name, isLong: true },
        });
        return {
          status: "success",
          message: "Custom text progress reset",
        };
      },
    });
  };

  const handleDownload = (name: string, long: boolean) => {
    const text = getCustomText(name, long);

    try {
      const data = new Blob(
        [text.join(getCustomTextIsPipeDelimiter(name, long) ? "|" : " ")],
        { type: "text/plain" },
      );
      download({ filename: `${name}.txt`, data });
      showSuccessNotification("custom text downloaded");
    } catch (e) {
      showErrorNotification(`failed to download custom text: ${e}`);
    }
  };

  return (
    <AnimatedModal
      id="SavedTexts"
      title="Saved texts"
      modalClass="max-w-[500px]"
    >
      <div class="grid gap-2">
        <Show
          when={names().length > 0}
          fallback={<div class="text-sub">No saved custom texts found</div>}
        >
          <For each={names()}>
            {(name) => (
              <div class="flex items-center gap-2">
                <Button
                  variant="button"
                  text={name}
                  class="flex-1"
                  onClick={() => handleNameClick(name, false)}
                />
                <Button
                  variant="button"
                  balloon={{ text: "download" }}
                  fa={{ icon: "fa-file-download", fixedWidth: true }}
                  onClick={() => handleDownload(name, false)}
                />
                <Button
                  variant="button"
                  fa={{ icon: "fa-trash", fixedWidth: true }}
                  balloon={{ text: "delete" }}
                  onClick={() => handleDelete(name, false)}
                />
              </div>
            )}
          </For>
        </Show>
      </div>

      <div class="text-2xl text-sub">Saved long texts</div>

      <div class="grid gap-2">
        <Show
          when={longNames().length > 0}
          fallback={
            <div class="text-sub">No saved long custom texts found</div>
          }
        >
          <Index each={longNames()}>
            {(name) => {
              const hasProgress = () => getCustomTextLongProgress(name()) > 0;
              return (
                <div class="flex items-center gap-2">
                  <Button
                    variant="button"
                    text={name()}
                    class="flex-1"
                    onClick={() => handleNameClick(name(), true)}
                  />
                  <Button
                    variant="button"
                    text="reset"
                    disabled={!hasProgress()}
                    onClick={() => handleResetProgress(name())}
                  />
                  <Button
                    variant="button"
                    balloon={{ text: "download" }}
                    fa={{ icon: "fa-file-download", fixedWidth: true }}
                    onClick={() => handleDownload(name(), true)}
                  />
                  <Button
                    variant="button"
                    fa={{ icon: "fa-trash", fixedWidth: true }}
                    balloon={{ text: "delete" }}
                    onClick={() => handleDelete(name(), true)}
                  />
                </div>
              );
            }}
          </Index>
        </Show>
      </div>

      <Separator />

      <div class="text-em-xs text-error">
        Heads up! These texts are only stored locally. If you switch devices or
        clear your local browser data they will be lost.
      </div>
    </AnimatedModal>
  );
}
