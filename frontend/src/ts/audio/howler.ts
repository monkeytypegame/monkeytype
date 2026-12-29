import type { Howl } from "howler";
import { soundsHash } from "virtual:sounds-hash";
import { getConfig } from "../config/store";

let howlerModulePromise: Promise<typeof import("howler")> | null = null;
/**
 * Howler, at the player's volume from the start: it applies to every sound.
 * Later changes come through setVolume.
 */
export async function getHowlerModule(): Promise<typeof import("howler")> {
  howlerModulePromise ??= import("howler").then((module) => {
    module.Howler.volume(getConfig.soundVolume);
    return module;
  });
  return howlerModulePromise;
}

const howlers: Record<string, Promise<Howl>> = {};

export async function getHowl(src: string): Promise<Howl> {
  howlers[src] ??= (async () => {
    const { Howl } = await getHowlerModule();
    // browsers cache sounds: a changed one needs a new address
    return new Howl({
      src: soundsHash === "" ? src : `${src}?v=${soundsHash}`,
    });
  })();

  return howlers[src];
}

export function playFromStart(howl: Howl): void {
  howl.stop();
  howl.seek(0);
  howl.play();
}

export async function setVolume(val: number): Promise<void> {
  try {
    const { Howler } = await getHowlerModule();
    Howler.volume(val);
  } catch (e) {
    //
  }
}

/**
 * Stops the test's sounds. Tribe's play on: a test restarts when a race starts
 * and when the user leaves the room.
 */
export async function clearTestSounds(): Promise<void> {
  const testSounds = Object.entries(howlers)
    .filter(([src]) => !src.startsWith("/sound/tribe-sounds/"))
    .map(async ([, howl]) => (await howl).stop());
  await Promise.all(testSounds);
}
