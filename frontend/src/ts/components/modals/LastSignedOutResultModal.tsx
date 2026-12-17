import { CompletedEvent } from "@monkeytype/schemas/results";
import { Mode } from "@monkeytype/schemas/shared";
import objectHash from "object-hash";
import { createRoot, JSX } from "solid-js";

import type { NormalizedLocalResult } from "../../collections/results";

import Ape from "../../ape";
import { getUserId } from "../../auth/state";
import {
  saveLocalResult,
  SaveLocalResultData,
} from "../../collections/results";
import { getConfig } from "../../config/store";
import { createEffectOn } from "../../hooks/effects";
import { getUserDataLoadState } from "../../session-data";
import { hideModal, showModal } from "../../states/modals";
import {
  showErrorNotification,
  showNoticeNotification,
  showSuccessNotification,
} from "../../states/notifications";
import { getLastSignedOutData, setLastSignedOutData } from "../../states/test";
import { cn } from "../../utils/cn";
import {
  formatAccuracy,
  formatPercentage,
  formatTypingSpeed,
} from "../../utils/format";
import { AnimatedModal } from "../common/AnimatedModal";
import { Button } from "../common/Button";
import { Separator } from "../common/Separator";

const modalId = "LastSignedOutResult";

export function LastSignedOutResultModal() {
  const result = (): CompletedEvent | null =>
    getLastSignedOutData()?.result ?? null;

  const handleDiscard = () => {
    showNoticeNotification("Last test result discarded");
    hideModal(modalId);
    setTimeout(() => {
      setLastSignedOutData(null);
    }, 125);
  };

  const handleSave = () => {
    void syncLastSignedOutResult();
  };

  return (
    <AnimatedModal
      id={modalId}
      title="Last signed out result"
      modalClass="max-w-2xl"
    >
      <p class="">Would you like to save it?</p>
      <Separator />

      <div class="grid grid-cols-2 gap-2">
        <Value
          class="text-2xl"
          label={getConfig.typingSpeedUnit}
          value={formatTypingSpeed(result()?.wpm ?? 0)}
        />
        <Value
          class="text-2xl"
          label="accuracy"
          value={formatAccuracy(result()?.acc ?? 0)}
        />
        <Value label="raw" value={formatTypingSpeed(result()?.rawWpm ?? 0)} />
        <Value
          label="consistency"
          value={formatPercentage(result()?.consistency ?? 0)}
        />
        <Value
          class="col-span-2"
          label="characters"
          value={result()?.charStats.join("/") ?? "-"}
        />
        <Value
          label="test type"
          class="col-span-2"
          value={formatTestType(result())}
        />
      </div>
      {/*
      need two sets of buttons here because on wide screens tab focuses save first
      but on small screens tab focuses discard first
      */}
      <div class="grid grid-cols-1 gap-2 sm:hidden">
        <Button text="save" onClick={handleSave} />
        <Button text="discard" onClick={handleDiscard} />
      </div>
      <div class="hidden grid-cols-2 gap-2 sm:grid">
        <Button text="discard" onClick={handleDiscard} />
        <Button text="save" onClick={handleSave} />
      </div>
    </AnimatedModal>
  );
}

function Value(props: {
  label: string;
  value: string | (string | JSX.Element)[];
  class?: string;
}) {
  return (
    <div class={cn("flex flex-col text-sm", props.class)}>
      <span class="text-em-xs text-sub">{props.label}</span>
      <span>{props.value}</span>
    </div>
  );
}

function formatTestType(r: CompletedEvent | null): (string | JSX.Element)[] {
  if (r === null) return ["-"];
  const tt: (string | JSX.Element)[] = [`${r.mode} ${r.mode2}`];

  tt.push(<br />, `${r.language}`);

  if (r.numbers) tt.push(<br />, "numbers");
  if (r.punctuation) tt.push(<br />, "punctuation");
  if (r.blindMode) tt.push(<br />, "blind");
  if (r.lazyMode) tt.push(<br />, "lazy");
  if (r.funbox.length > 0) {
    const funboxLabel = r.funbox.map((it) => it.replace(/_/g, " ")).join(",");
    tt.push(<br />, funboxLabel);
  }
  if (r.difficulty !== "normal") tt.push(<br />, `${r.difficulty}`);
  if (r.tags.length > 0) tt.push(<br />, `${r.tags.length} tags`);
  return tt;
}

async function syncLastSignedOutResult(): Promise<void> {
  const uid = getUserId();
  const lastData = getLastSignedOutData();
  if (uid === null) {
    showNoticeNotification(
      "Failed to save last test result: user not authenticated",
    );
    hideModal(modalId);
    return;
  }
  if (lastData === null) {
    showNoticeNotification("Failed to save last test result: no last result");
    hideModal(modalId);
    return;
  }

  const updatedResult = updateUidAndHash(uid, lastData.result);
  const eventLog = await lastData.compressedEventLog;
  const response = await Ape.results.add({
    body:
      eventLog === undefined
        ? { result: updatedResult }
        : { result: updatedResult, eventLog },
  });

  if (response.status !== 200) {
    showErrorNotification(`Failed to save last result`, {
      response,
    });
    hideModal(modalId);
    return;
  }

  //TODO - this type cast was not needed before because we were using JSON cloning
  // but now with the stronger types it shows that we are forcing completed event
  // into a NormalizedLocalResult - might not cause issues but worth investigating
  const result = structuredClone(
    updatedResult,
  ) as unknown as NormalizedLocalResult<Mode>;

  const dataToSave: SaveLocalResultData = {
    xp: response.body.data.xp,
    streak: response.body.data.streak,
    result,
    isPb: response.body.data.isPb,
  };

  result._id = response.body.data.insertedId;
  if (response.body.data.isPb) {
    result.isPb = true;
  }
  saveLocalResult(dataToSave);
  setLastSignedOutData(null);
  showSuccessNotification(
    `Last test result saved ${response.body.data.isPb ? `(new pb!)` : ""}`,
  );
  hideModal(modalId);
}

export function updateUidAndHash(
  uid: string,
  notSignedInLastResult: CompletedEvent,
): CompletedEvent {
  notSignedInLastResult.uid = uid;
  //@ts-expect-error really need to delete this
  delete notSignedInLastResult.hash;
  notSignedInLastResult.hash = objectHash(notSignedInLastResult);
  return notSignedInLastResult;
}

// once the signed in user's data loaded: offer to save the signed out result
createRoot(() =>
  createEffectOn(
    () => getUserDataLoadState().status,
    (status) => {
      if (status === "loaded" && getLastSignedOutData() !== null) {
        showModal(modalId);
      }
    },
  ),
);
