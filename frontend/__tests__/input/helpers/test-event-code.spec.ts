import { describe, it, expect } from "vitest";

import {
  getTestEventCode,
  keysToTrack,
} from "../../../src/ts/input/helpers/test-event-code";

function kbd(code: string, key?: string): KeyboardEvent {
  return { code, key: key ?? "" } as KeyboardEvent;
}

describe("getTestEventCode", () => {
  it("returns the event code as-is for normal keys", () => {
    expect(getTestEventCode(kbd("KeyA"))).toBe("KeyA");
    expect(getTestEventCode(kbd("Space"))).toBe("Space");
    expect(getTestEventCode(kbd("Digit1"))).toBe("Digit1");
  });

  it("returns NoCode when code is empty string", () => {
    expect(getTestEventCode(kbd(""))).toBe("NoCode");
  });

  it("returns NoCode when key is Unidentified even with a valid code", () => {
    expect(getTestEventCode(kbd("Semicolon", "Unidentified"))).toBe("NoCode");
  });

  it("returns NoCode when key is Unidentified", () => {
    expect(getTestEventCode(kbd("KeyA", "Unidentified"))).toBe("NoCode");
  });

  it("keeps NumpadEnter and arrow keys", () => {
    expect(getTestEventCode(kbd("NumpadEnter"))).toBe("NumpadEnter");
    expect(getTestEventCode(kbd("ArrowUp"))).toBe("ArrowUp");
  });
});

describe("keysToTrack", () => {
  it("tracks typing keys, not editing keys", () => {
    expect(keysToTrack.has("KeyA")).toBe(true);
    expect(keysToTrack.has("NoCode")).toBe(true);
    expect(keysToTrack.has("Backspace")).toBe(false);
  });
});
