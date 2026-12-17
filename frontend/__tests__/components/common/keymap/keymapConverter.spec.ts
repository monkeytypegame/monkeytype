import { describe, expect, it } from "vitest";
import { convertLayoutToKeymap } from "../../../../src/ts/components/common/keymap/keymapConverter";

import qwertyLayout from "../../../../static/layouts/qwerty.json";
import qwertzLayout from "../../../../static/layouts/qwertz.json";
import beaklZiLayout from "../../../../static/layouts/BEAKL_Zi.json";
import prstenLayout from "../../../../static/layouts/PRSTEN.json";

import { LayoutObject } from "@monkeytype/schemas/layouts";
import {
  Alt,
  BackspaceShort,
  Ctrl,
  EnterShort,
  Hyper,
  HyperShort,
  Meta,
  Shift,
} from "../../../../src/ts/components/common/keymap/keymapLayouts";

function expectLegend(...legends: string[]): { legends: string[] } {
  if (legends.length === 1) {
    return { legends: [...legends, ...legends, ...legends, ...legends] };
  }
  if (legends.length === 2) {
    return { legends: [...legends, "", ""] };
  }

  return { legends };
}

// the layout tests below check legends and geometry; codes have their own test
function convertWithoutCodes(
  ...args: Parameters<typeof convertLayoutToKeymap>
): ReturnType<typeof convertLayoutToKeymap> {
  return convertLayoutToKeymap(...args).map((row) =>
    row.map(({ code: _code, ...key }) => key),
  );
}

describe("keymap converter", () => {
  describe("key codes", () => {
    it("gives each key its physical code (ansi)", () => {
      const rows = convertLayoutToKeymap(qwertyLayout as LayoutObject, {
        keymapStyle: "staggered",
        showAllKeys: true,
      });
      const codes = rows.map((row) => row.map((key) => key.code));
      expect(codes[0]?.slice(0, 3)).toEqual(["Backquote", "Digit1", "Digit2"]);
      expect(codes[0]?.at(-1)).toEqual("Backspace");
      expect(codes[1]?.slice(0, 3)).toEqual(["Tab", "KeyQ", "KeyW"]);
      expect(codes[1]?.at(-1)).toEqual("Backslash");
      expect(codes[2]?.slice(1, 3)).toEqual(["KeyA", "KeyS"]);
      expect(codes[2]?.at(-1)).toEqual("Enter");
      expect(codes[3]?.slice(1, 3)).toEqual(["KeyZ", "KeyX"]);
      expect(codes[4]).toContain("Space");
    });

    it("follows the iso rows", () => {
      const rows = convertLayoutToKeymap(qwertzLayout as LayoutObject, {
        keymapStyle: "staggered",
        showAllKeys: false,
      });
      const codes = rows.map((row) => row.map((key) => key.code));
      expect(codes[2]?.at(-1)).toEqual("Backslash");
      expect(codes[3]?.slice(0, 2)).toEqual(["IntlBackslash", "KeyZ"]);
    });

    it("maps by position, not legend", () => {
      const [, row2] = convertLayoutToKeymap(qwertzLayout as LayoutObject, {
        keymapStyle: "staggered",
        showAllKeys: false,
      });
      // qwertz has z where qwerty has y
      const keyY = row2?.find((key) => key.code === "KeyY");
      expect(keyY?.legends[0]).toEqual("z");
    });

    it("gives modifier keys their side's code", () => {
      const rows = convertLayoutToKeymap(qwertyLayout as LayoutObject, {
        keymapStyle: "staggered",
        showAllKeys: true,
      });
      const codes = rows.map((row) => row.map((key) => key.code));
      expect(codes[2]?.[0]).toEqual("CapsLock");
      expect(codes[3]?.[0]).toEqual("ShiftLeft");
      expect(codes[3]?.at(-1)).toEqual("ShiftRight");
      expect(codes[4]).toEqual([
        "ControlLeft",
        "MetaLeft",
        "AltLeft",
        "Space",
        "AltRight",
        "MetaRight",
        "ContextMenu",
        "ControlRight",
      ]);
    });
  });

  describe("convertLayoutToKeymap", () => {
    describe("staggered", () => {
      it("converts qwerty staggered", () => {
        const [row1, row2, row3, row4, row5] = convertWithoutCodes(
          qwertyLayout as LayoutObject,
          {
            keymapStyle: "staggered",
            showAllKeys: false,
          },
        );

        expect(row1, "row1").toEqual([
          { ...expectLegend("1", "!") },
          { ...expectLegend("2", "@") },
          { ...expectLegend("3", "#") },
          { ...expectLegend("4", "$") },
          { ...expectLegend("5", "%") },
          { ...expectLegend("6", "^") },
          { ...expectLegend("7", "&") },
          { ...expectLegend("8", "*") },
          { ...expectLegend("9", "(") },
          { ...expectLegend("0", ")") },
          { ...expectLegend("-", "_") },
          { ...expectLegend("=", "+") },
        ]);

        expect(row2, "row2").toEqual([
          { ...expectLegend("q", "Q"), x: 0.5 },
          { ...expectLegend("w", "W") },
          { ...expectLegend("e", "E") },
          { ...expectLegend("r", "R") },
          { ...expectLegend("t", "T") },
          { ...expectLegend("y", "Y") },
          { ...expectLegend("u", "U") },
          { ...expectLegend("i", "I") },
          { ...expectLegend("o", "O") },
          { ...expectLegend("p", "P") },
          { ...expectLegend("[", "{") },
          { ...expectLegend("]", "}") },
        ]);

        expect(row3, "row3").toEqual([
          { ...expectLegend("a", "A"), x: 1 },
          { ...expectLegend("s", "S") },
          { ...expectLegend("d", "D") },
          { ...expectLegend("f", "F"), isHoming: true },
          { ...expectLegend("g", "G") },
          { ...expectLegend("h", "H") },
          { ...expectLegend("j", "J"), isHoming: true },
          { ...expectLegend("k", "K") },
          { ...expectLegend("l", "L") },
          { ...expectLegend(";", ":") },
          { ...expectLegend("'", '"') },
        ]);

        expect(row4, "row4").toEqual([
          { ...expectLegend("z", "Z"), x: 1.5 },
          { ...expectLegend("x", "X") },
          { ...expectLegend("c", "C") },
          { ...expectLegend("v", "V") },
          { ...expectLegend("b", "B") },
          { ...expectLegend("n", "N") },
          { ...expectLegend("m", "M") },
          { ...expectLegend(",", "<") },
          { ...expectLegend(".", ">") },
          { ...expectLegend("/", "?") },
        ]);

        expect(row5, "row5").toEqual([
          {
            ...expectLegend(" "),
            width: 6,
            x: 3.5,
            isLayoutIndicator: true,
          },
        ]);
      });

      it("converts qwerty staggered all keys", () => {
        const [row1, row2, row3, row4, row5] = convertWithoutCodes(
          qwertyLayout as LayoutObject,
          {
            keymapStyle: "staggered",
            showAllKeys: true,
          },
        );

        // Test only keys added when showAllKeys is true (not covered by basic staggered test)
        // Row1: BS added at end
        expect(row1?.[row1.length - 1], "row1 last").toEqual({
          ...expectLegend("Backspace"),
          width: 2,
        });

        // Row2: Tab added at start
        expect(row2?.[0], "row2 first").toEqual({
          ...expectLegend("Tab"),
          width: 1.5,
        });

        // Row3: Caps added at start, Enter added at end
        expect(row3?.[0], "row3 first").toEqual({
          ...expectLegend("Caps"),
          width: 1.75,
        });
        expect(row3?.[row3?.length - 1], "row3 last").toEqual({
          ...expectLegend("Enter"),
          width: 2.25,
        });

        // Row4: Shift added at start and end
        expect(row4?.[0], "row4 first").toEqual({
          ...expectLegend(Shift),
          width: 2.25,
        });
        expect(row4?.[row4.length - 1], "row4 last").toEqual({
          ...expectLegend(Shift),
          width: 2.75,
        });

        // Row5: Ctrl, Monke, Alt at start; Alt, Monke, Meta, Ctrl at end
        expect(row5, "row5").toEqual([
          {
            ...expectLegend(Ctrl),
            width: 1.25,
          },
          {
            ...expectLegend(Meta),
            width: 1.25,
          },
          {
            ...expectLegend(Alt),
            width: 1.25,
          },
          {
            isLayoutIndicator: true,
            ...expectLegend(" "),
            width: 6.25,
            x: 0,
          },
          {
            ...expectLegend(Alt),
            width: 1.25,
          },
          {
            ...expectLegend(Meta),
            width: 1.25,
          },
          {
            ...expectLegend(Hyper),
            width: 1.25,
          },
          {
            ...expectLegend(Ctrl),
            width: 1.25,
          },
        ]);

        // Also verify total counts are as expected with extra keys
        expect(row1?.length, "row1 length").toBe(14);
        expect(row2?.length, "row2 length").toBe(14);
        expect(row3?.length, "row3 length").toBe(13);
        expect(row4?.length, "row4 length").toBe(12);
      });

      it("converts qwertz staggered", () => {
        const [row1, row2, row3, row4, row5] = convertWithoutCodes(
          qwertzLayout as LayoutObject,
          {
            keymapStyle: "staggered",
            showAllKeys: false,
          },
        );

        expect(row1, "row1").toEqual([
          { ...expectLegend("1", "!") },
          { ...expectLegend("2", `"`) },
          { ...expectLegend("3", "§") },
          { ...expectLegend("4", "$") },
          { ...expectLegend("5", "%") },
          { ...expectLegend("6", "&") },
          { ...expectLegend("7", "/") },
          { ...expectLegend("8", "(") },
          { ...expectLegend("9", ")") },
          { ...expectLegend("0", "=") },
          { ...expectLegend("ß", "?") },
          { ...expectLegend("´", "`") },
        ]);

        expect(row2, "row2").toEqual([
          { ...expectLegend("q", "Q"), x: 0.5 },
          { ...expectLegend("w", "W") },
          { ...expectLegend("e", "E") },
          { ...expectLegend("r", "R") },
          { ...expectLegend("t", "T") },
          { ...expectLegend("z", "Z") },
          { ...expectLegend("u", "U") },
          { ...expectLegend("i", "I") },
          { ...expectLegend("o", "O") },
          { ...expectLegend("p", "P") },
          { ...expectLegend("ü", "Ü") },
          { ...expectLegend("+", "*") },
        ]);

        expect(row3, "row3").toEqual([
          { ...expectLegend("a", "A"), x: 1 },
          { ...expectLegend("s", "S") },
          { ...expectLegend("d", "D") },
          { ...expectLegend("f", "F"), isHoming: true },
          { ...expectLegend("g", "G") },
          { ...expectLegend("h", "H") },
          { ...expectLegend("j", "J"), isHoming: true },
          { ...expectLegend("k", "K") },
          { ...expectLegend("l", "L") },
          { ...expectLegend("ö", "Ö") },
          { ...expectLegend("ä", "Ä") },
          { ...expectLegend("#", "'") },
        ]);

        expect(row4, "row4").toEqual([
          { ...expectLegend("<", ">"), x: 0.25 },
          { ...expectLegend("y", "Y") },
          { ...expectLegend("x", "X") },
          { ...expectLegend("c", "C") },
          { ...expectLegend("v", "V") },
          { ...expectLegend("b", "B") },
          { ...expectLegend("n", "N") },
          { ...expectLegend("m", "M") },
          { ...expectLegend(",", ";") },
          { ...expectLegend(".", ":") },
          { ...expectLegend("-", "_") },
        ]);

        expect(row5, "row5").toEqual([
          {
            ...expectLegend(" "),
            width: 6,
            x: 3.5,
            isLayoutIndicator: true,
          },
        ]);
      });

      it("converts qwertz staggered all keys", () => {
        const [row1, row2, row3, row4, row5] = convertWithoutCodes(
          qwertzLayout as LayoutObject,
          {
            keymapStyle: "staggered",
            showAllKeys: true,
          },
        );

        // Test only keys added when showAllKeys is true (not covered by basic staggered test)

        // Row1: BS added at end
        expect(row1?.[row1.length - 1], "row1 last").toEqual({
          ...expectLegend("Backspace"),
          width: 2,
        });

        // Row2: Tab added at start, Enter (with height) added at end
        expect(row2?.[0], "row2 first").toEqual({
          ...expectLegend("Tab"),
          width: 1.5,
        });
        expect(row2?.[row2.length - 1], "row2 last").toEqual({
          ...expectLegend("Enter"),
          height: 2,
          width: 1.5,
          align: "top",
        });

        // Row3: Caps added at start
        expect(row3?.[0], "row3 first").toEqual({
          ...expectLegend("Caps"),
          width: 1.75,
        });

        // Row4: Shift added at start and end
        expect(row4?.[0], "row4 first").toEqual({
          ...expectLegend(Shift),
          width: 1.25,
        });
        expect(row4?.[row4.length - 1], "row4 last").toEqual({
          ...expectLegend(Shift),
          width: 2.75,
        });

        // Row5: Ctrl, Monke, Alt at start; Alt, Monke, Meta, Ctrl at end
        expect(row5, "row5").toEqual([
          {
            ...expectLegend(Ctrl),
            width: 1.25,
          },
          {
            ...expectLegend(Meta),
            width: 1.25,
          },
          {
            ...expectLegend(Alt),
            width: 1.25,
          },
          {
            isLayoutIndicator: true,
            ...expectLegend(" "),
            width: 6.25,
            x: 0,
          },
          {
            ...expectLegend(Alt),
            width: 1.25,
          },
          {
            ...expectLegend(Meta),
            width: 1.25,
          },
          {
            ...expectLegend(Hyper),
            width: 1.25,
          },
          {
            ...expectLegend(Ctrl),
            width: 1.25,
          },
        ]);

        // Also verify total counts are as expected with extra keys
        expect(row1?.length, "row1 length").toBe(14);
        expect(row2?.length, "row2 length").toBe(14);
        expect(row3?.length, "row3 length").toBe(13);
        expect(row4?.length, "row4 length").toBe(13);
      });
    });

    describe("split", () => {
      it("converts qwerty split", () => {
        const [row1, row2, row3, row4, row5] = convertWithoutCodes(
          qwertyLayout as LayoutObject,
          {
            keymapStyle: "split",
            showAllKeys: false,
          },
        );

        // Test split-specific differences from staggered (not covered by basic test)
        // Split adds x=1 gap after column 7 for rows 1-4, and row5 has 2 keys with gap

        // Row 1: col7 (index 6) = '7' gets gap x=1
        expect(row1?.[6], "row1 key 7").toEqual({
          ...expectLegend("7", "&"),
          x: 1,
        });

        // Row 2: col6 (index 5) = 'y' gets gap x=1
        expect(row2?.[5], "row2 key y").toEqual({
          ...expectLegend("y", "Y"),
          x: 1,
        });

        // Row 3: col6 (index 5) = 'h' gets gap x=1
        expect(row3?.[5], "row3 key h").toEqual({
          ...expectLegend("h", "H"),
          x: 1,
        });

        // Row 4: col6 (index 5) = 'n' gets gap x=1
        expect(row4?.[5], "row4 key n").toEqual({
          ...expectLegend("n", "N"),
          x: 1,
        });

        // Row 5: split has two keys with gap in middle
        expect(row5?.length, "row5 length").toBe(2);
        expect(row5?.[0], "row5 left").toEqual({
          ...expectLegend(" "),
          width: 3,
          x: 3.5,
          isLayoutIndicator: true,
        });
        expect(row5?.[1], "row5 right").toEqual({
          ...expectLegend(" "),
          width: 3,
          x: 1,
        });
      });

      it("converts qwerty split all keys", () => {
        const [_row1, _row2, _row3, _row4, row5] = convertWithoutCodes(
          qwertyLayout as LayoutObject,
          {
            keymapStyle: "split",
            showAllKeys: true,
          },
        );
        expect(row5?.[3], "row5 left shift").toEqual({
          ...expectLegend(" "),
          width: 3,
          x: 0,
          isLayoutIndicator: true,
        });
        expect(row5?.[4], "row5 right shift").toEqual({
          ...expectLegend(" "),
          width: 3,
          x: 1.25,
        });
      });

      it("converts qwertz split", () => {
        const [row1, row2, row3, row4, row5] = convertWithoutCodes(
          qwertzLayout as LayoutObject,
          {
            keymapStyle: "split",
            showAllKeys: false,
          },
        );

        // Test split-specific differences from staggered (not covered by basic test)

        // Row 1: col7 (index 6) = '7' gets gap x=1
        expect(row1?.[6], "row1 key 7").toEqual({
          ...expectLegend("7", "/"),
          x: 1,
        });

        // Row 2: col6 (index 5) = 'z' gets gap x=1
        expect(row2?.[5], "row2 key z").toEqual({
          ...expectLegend("z", "Z"),
          x: 1,
        });

        // Row 3: col6 (index 5) = 'h' gets gap x=1
        expect(row3?.[5], "row3 key h").toEqual({
          ...expectLegend("h", "H"),
          x: 1,
        });

        // Row 4: col5 (index 6) = 'b' gets gap x=1
        expect(row4?.[6], "row4 key n").toEqual({
          ...expectLegend("n", "N"),
          x: 1,
        });

        // Row 5: split has two keys with gap in middle
        expect(row5?.length, "row5 length").toBe(2);
        expect(row5?.[0], "row5 left").toEqual({
          ...expectLegend(" "),
          width: 3,
          x: 3.5,
          isLayoutIndicator: true,
        });
        expect(row5?.[1], "row5 right").toEqual({
          ...expectLegend(" "),
          width: 3,
          x: 1,
        });
      });

      it("converts qwertz split all keys", () => {
        const [_row1, _row2, _row3, _row4, row5] = convertWithoutCodes(
          qwertzLayout as LayoutObject,
          {
            keymapStyle: "split",
            showAllKeys: true,
          },
        );
        expect(row5?.[3], "row5 left shift").toEqual({
          ...expectLegend(" "),
          width: 3,
          x: 0,
          isLayoutIndicator: true,
        });
        expect(row5?.[4], "row5 right shift").toEqual({
          ...expectLegend(" "),
          width: 3,
          x: 1.25,
        });
      });
    });

    describe("matrix", () => {
      it("converts qwerty matrix", () => {
        const [row1, row2, row3, row4, row5] = convertWithoutCodes(
          qwertyLayout as LayoutObject,
          {
            keymapStyle: "matrix",
            showAllKeys: false,
          },
        );

        expect(row1, "row1").toEqual([
          { ...expectLegend("1", "!") },
          { ...expectLegend("2", "@") },
          { ...expectLegend("3", "#") },
          { ...expectLegend("4", "$") },
          { ...expectLegend("5", "%") },
          { ...expectLegend("6", "^") },
          { ...expectLegend("7", "&") },
          { ...expectLegend("8", "*") },
          { ...expectLegend("9", "(") },
          { ...expectLegend("0", ")") },
        ]);

        expect(row2, "row2").toEqual([
          { ...expectLegend("q", "Q") },
          { ...expectLegend("w", "W") },
          { ...expectLegend("e", "E") },
          { ...expectLegend("r", "R") },
          { ...expectLegend("t", "T") },
          { ...expectLegend("y", "Y") },
          { ...expectLegend("u", "U") },
          { ...expectLegend("i", "I") },
          { ...expectLegend("o", "O") },
          { ...expectLegend("p", "P") },
        ]);

        expect(row3, "row3").toEqual([
          { ...expectLegend("a", "A") },
          { ...expectLegend("s", "S") },
          { ...expectLegend("d", "D") },
          { ...expectLegend("f", "F"), isHoming: true },
          { ...expectLegend("g", "G") },
          { ...expectLegend("h", "H") },
          { ...expectLegend("j", "J"), isHoming: true },
          { ...expectLegend("k", "K") },
          { ...expectLegend("l", "L") },
          { ...expectLegend(";", ":") },
        ]);

        expect(row4, "row4").toEqual([
          { ...expectLegend("z", "Z") },
          { ...expectLegend("x", "X") },
          { ...expectLegend("c", "C") },
          { ...expectLegend("v", "V") },
          { ...expectLegend("b", "B") },
          { ...expectLegend("n", "N") },
          { ...expectLegend("m", "M") },
          { ...expectLegend(",", "<") },
          { ...expectLegend(".", ">") },
          { ...expectLegend("/", "?") },
        ]);

        expect(row5, "row5").toEqual([
          {
            ...expectLegend(" "),
            width: 4,
            x: 3,
            isLayoutIndicator: true,
          },
        ]);
      });

      it("converts qwerty matrix all keys", () => {
        const [row1, row2, row3, row4, row5] = convertWithoutCodes(
          qwertyLayout as LayoutObject,
          {
            keymapStyle: "matrix",
            showAllKeys: true,
          },
        );

        // Test only keys added when showAllKeys is true (not covered by basic matrix test)
        //Row1: starting with `
        expect(row1?.[0], "row1 first").toEqual({
          ...expectLegend("`", "~"),
        });

        // Row1: BS added at end
        expect(row1?.[row1.length - 1], "row1 last").toEqual({
          ...expectLegend(BackspaceShort),
        });

        // Row2: Tab added at start
        expect(row2?.[0], "row2 first").toEqual({
          ...expectLegend("Tab"),
        });

        // Row2: Del added at end
        expect(row2?.[row2.length - 1], "row2 last").toEqual({
          ...expectLegend("[", "{"),
        });

        // Row3: Esc added at start
        expect(row3?.[0], "row3 first").toEqual({
          ...expectLegend("Esc"),
        });

        // Row3: ends with '
        expect(row3?.[row3.length - 1], "row3 last").toEqual({
          ...expectLegend("'", '"'),
        });

        // Row4: Shift added at start and end
        expect(row4?.[0], "row4 first").toEqual({
          ...expectLegend(Shift),
        });
        expect(row4?.[row4.length - 1], "row4 last").toEqual({
          ...expectLegend(EnterShort),
        });

        // Row5: Ctrl, Monke, Alt at start; Alt,  Meta, Ctrl at end
        expect(row5, "row5").toEqual([
          {
            ...expectLegend(Ctrl),
          },
          {
            ...expectLegend(Meta),
          },
          {
            ...expectLegend(Alt),
          },
          {
            isLayoutIndicator: true,
            ...expectLegend(" "),
            width: 6,
            x: 0,
          },
          {
            ...expectLegend(Alt),
          },
          {
            ...expectLegend(HyperShort),
          },
          {
            ...expectLegend(Ctrl),
          },
        ]);
        // Also verify total counts are as expected with extra keys
        expect(row1?.length, "row1 length").toBe(12);
        expect(row2?.length, "row2 length").toBe(12);
        expect(row3?.length, "row3 length").toBe(12);
        expect(row4?.length, "row4 length").toBe(12);
      });
    });

    describe("split matrix", () => {
      it("converts qwerty split  matrix", () => {
        const [row1, row2, row3, row4, row5] = convertWithoutCodes(
          qwertyLayout as LayoutObject,
          {
            keymapStyle: "split_matrix",
            showAllKeys: false,
          },
        );

        // Row 1: col6 (index 5) = '6' gets gap x=1
        expect(row1?.[5], "row1 key 7").toEqual({
          ...expectLegend("6", "^"),
          x: 1,
        });

        // Row 2: col6 (index 5) = 'y' gets gap x=1
        expect(row2?.[5], "row2 key y").toEqual({
          ...expectLegend("y", "Y"),
          x: 1,
        });

        // Row 3: col6 (index 5) = 'h' gets gap x=1
        expect(row3?.[5], "row3 key h").toEqual({
          ...expectLegend("h", "H"),
          x: 1,
        });

        // Row 4: col6 (index 5) = 'n' gets gap x=1
        expect(row4?.[5], "row4 key n").toEqual({
          ...expectLegend("n", "N"),
          x: 1,
        });

        // Row 5: split has two keys with gap in middle
        expect(row5?.length, "row5 length").toBe(2);
        expect(row5?.[0], "row5 left").toEqual({
          ...expectLegend(" "),
          width: 3,
          x: 2,
          isLayoutIndicator: true,
        });
        expect(row5?.[1], "row5 right").toEqual({
          ...expectLegend(" "),
          width: 3,
          x: 1,
        });
      });
    });

    describe("steno", () => {
      it("converts steno", () => {
        const [row1, row2, row3, row4, row5] = convertWithoutCodes(
          { type: "ansi" } as LayoutObject,
          {
            keymapStyle: "steno",
            showAllKeys: false,
          },
        );

        expect(row1, "row1").toEqual([]);
        expect(row2, "row2").toEqual([
          { ...expectLegend("s", "S"), height: 2 },
          { ...expectLegend("t", "T") },
          { ...expectLegend("p", "P") },
          { ...expectLegend("h", "H") },
          { ...expectLegend("*"), height: 2 },
          { ...expectLegend("f", "F") },
          { ...expectLegend("p", "P") },
          { ...expectLegend("l", "L") },
          { ...expectLegend("t", "T") },
          { ...expectLegend("d", "D") },
        ]);
        expect(row3, "row3").toEqual([
          { ...expectLegend("k", "K"), x: 1 },
          { ...expectLegend("w", "W") },
          { ...expectLegend("r", "R") },
          { ...expectLegend("r", "R"), x: 1 },
          { ...expectLegend("b", "B") },
          { ...expectLegend("g", "G") },
          { ...expectLegend("s", "S") },
          { ...expectLegend("z", "Z") },
        ]);
        expect(row4, "row4").toEqual([
          { ...expectLegend("a", "A"), x: 2.25 },
          { ...expectLegend("o", "O") },
          { ...expectLegend("e", "E"), x: 0.5 },
          { ...expectLegend("u", "U") },
        ]);
        expect(row5, "row5").toBeUndefined();
      });

      it("converts steno matrix", () => {
        const [row1, row2, row3, row4, row5] = convertWithoutCodes(
          { type: "ansi" } as LayoutObject,
          {
            keymapStyle: "steno_matrix",
            showAllKeys: false,
          },
        );

        expect(row1, "row1").toEqual([]);
        expect(row2, "row2").toEqual([
          { ...expectLegend("s", "S") },
          { ...expectLegend("t", "T") },
          { ...expectLegend("p", "P") },
          { ...expectLegend("h", "H") },
          { ...expectLegend("*") },
          { ...expectLegend("f", "F"), x: 1 },
          { ...expectLegend("p", "P") },
          { ...expectLegend("l", "L") },
          { ...expectLegend("t", "T") },
          { ...expectLegend("d", "D") },
        ]);
        expect(row3, "row3").toEqual([
          { ...expectLegend("s", "S") },
          { ...expectLegend("k", "K") },
          { ...expectLegend("w", "W") },
          { ...expectLegend("r", "R") },
          { ...expectLegend("*") },
          { ...expectLegend("r", "R"), x: 1 },
          { ...expectLegend("b", "B") },
          { ...expectLegend("g", "G") },
          { ...expectLegend("s", "S") },
          { ...expectLegend("z", "Z") },
        ]);
        expect(row4, "row4").toEqual([
          { ...expectLegend("a", "A"), x: 3 },
          { ...expectLegend("o", "O") },
          { ...expectLegend("e", "E"), x: 1 },
          { ...expectLegend("u", "U") },
        ]);
        expect(row5, "row5").toBeUndefined();
      });
    });

    describe("alice", () => {
      it("converts qwerty alice", () => {
        const [row1, row2, row3, row4, row5] = convertWithoutCodes(
          qwertyLayout as LayoutObject,
          {
            keymapStyle: "alice",
            showAllKeys: false,
          },
        );

        expect(row1, "row1").toEqual([
          { ...expectLegend("1", "!") },
          { ...expectLegend("2", "@"), y: -0.1 },
          { ...expectLegend("3", "#"), y: 0.1, rotation: 10 },
          { ...expectLegend("4", "$"), y: 0.3, rotation: 10 },
          { ...expectLegend("5", "%"), y: 0.5, rotation: 10 },
          { ...expectLegend("6", "^"), y: 0.7, rotation: 10 },
          { ...expectLegend("7", "&"), x: 0.15, y: 0.6, rotation: -10 },
          { ...expectLegend("8", "*"), y: 0.4, rotation: -10 },
          { ...expectLegend("9", "("), y: 0.2, rotation: -10 },
          { ...expectLegend("0", ")"), rotation: -10 },
          { ...expectLegend("-", "_"), y: -0.1 },
          { ...expectLegend("=", "+") },
        ]);

        expect(row2, "row2").toEqual([
          { ...expectLegend("q", "Q"), x: 0.15 },
          { ...expectLegend("w", "W"), rotation: 10 },
          { ...expectLegend("e", "E"), y: 0.2, rotation: 10 },
          { ...expectLegend("r", "R"), y: 0.4, rotation: 10 },
          { ...expectLegend("t", "T"), y: 0.6, rotation: 10 },
          { ...expectLegend("y", "Y"), x: 0.75, y: 0.7, rotation: -10 },
          { ...expectLegend("u", "U"), y: 0.5, rotation: -10 },
          { ...expectLegend("i", "I"), y: 0.3, rotation: -10 },
          { ...expectLegend("o", "O"), y: 0.1, rotation: -10 },
          { ...expectLegend("p", "P"), y: -0.1 },
          { ...expectLegend("[", "{") },
          { ...expectLegend("]", "}") },
        ]);

        expect(row3, "row3").toEqual([
          { ...expectLegend("a", "A"), x: 0.3 },
          { ...expectLegend("s", "S"), y: 0.1, rotation: 10 },
          { ...expectLegend("d", "D"), y: 0.3, rotation: 10 },
          { ...expectLegend("f", "F"), y: 0.5, rotation: 10, isHoming: true },
          { ...expectLegend("g", "G"), y: 0.7, rotation: 10 },
          { ...expectLegend("h", "H"), x: 1.15, y: 0.7, rotation: -10 },
          { ...expectLegend("j", "J"), y: 0.5, rotation: -10, isHoming: true },
          { ...expectLegend("k", "K"), y: 0.3, rotation: -10 },
          { ...expectLegend("l", "L"), y: 0.1, rotation: -10 },
          { ...expectLegend(";", ":") },
          { ...expectLegend("'", '"') },
        ]);

        expect(row4, "row4").toEqual([
          { ...expectLegend("z", "Z"), x: 0.45 },
          { ...expectLegend("x", "X"), y: 0.25, rotation: 10 },
          { ...expectLegend("c", "C"), y: 0.45, rotation: 10 },
          { ...expectLegend("v", "V"), y: 0.65, rotation: 10 },
          { ...expectLegend("b", "B"), y: 0.85, rotation: 10 },
          { ...expectLegend("b", "B"), x: 0.7, y: 0.8, rotation: -10 },
          { ...expectLegend("n", "N"), y: 0.6, rotation: -10 },
          { ...expectLegend("m", "M"), y: 0.4, rotation: -10 },
          { ...expectLegend(",", "<"), y: 0.2, rotation: -10 },
          { ...expectLegend(".", ">") },
          { ...expectLegend("/", "?") },
        ]);

        expect(row5, "row5").toEqual([
          {
            ...expectLegend(" "),
            width: 3,
            x: 2.3,
            y: 0.7,
            rotation: 10,
          },
          {
            ...expectLegend(" "),
            width: 3,
            x: 1,
            y: 0.7,
            rotation: -10,
            isLayoutIndicator: true,
          },
        ]);
      });

      it("converts qwerty alice all keys", () => {
        const [row1, row2, row3, row4, row5] = convertWithoutCodes(
          qwertyLayout as LayoutObject,
          {
            keymapStyle: "alice",
            showAllKeys: true,
          },
        );

        // Row1: Esc, ` added at start, BS added at end
        expect(row1?.[0], "row1 first").toEqual({
          ...expectLegend("Esc"),
          x: 0.4,
        });
        expect(row1?.[1], "row1 second").toEqual({
          ...expectLegend("`", "~"),
          x: 0.15,
        });
        expect(row1?.[row1.length - 1], "row1 last").toEqual({
          ...expectLegend("Backspace"),
          width: 2,
        });

        // Row2: PgUp added at start, \ added at end
        expect(row2?.[0], "row2 first").toEqual({
          ...expectLegend("PgUp"),
          x: 0.2,
        });
        expect(row2?.[row2.length - 1], "row2 last").toEqual({
          ...expectLegend("\\", "|"),
          width: 1.5,
        });

        // Row3: PgDn added at start, Enter added at end
        expect(row3?.[0], "row3 first").toEqual({
          ...expectLegend("PgDn"),
        });
        expect(row3?.[row3?.length - 1], "row3 last").toEqual({
          ...expectLegend("Enter"),
          width: 2.25,
        });

        // Row4: left Shift (with x:1), right Shift (width 1.75), fn added at end
        expect(row4?.[0], "row4 first").toEqual({
          ...expectLegend(Shift),
          width: 2.25,
          x: 1,
        });
        expect(row4?.[row4.length - 2], "row4 second to last").toEqual({
          ...expectLegend(Shift),
          width: 1.75,
        });
        expect(row4?.[row4.length - 1], "row4 last").toEqual({
          ...expectLegend("fn"),
        });

        // Row5: Ctrl, Alt, space, Meta, space, Alt, Ctrl (with rotations)
        expect(row5, "row5").toEqual([
          {
            ...expectLegend(Ctrl),
            width: 1.5,
            x: 1,
          },
          {
            ...expectLegend(Alt),
            width: 1.5,
            x: 1,
            y: 0.25,
            rotation: 10,
          },
          {
            ...expectLegend(" "),
            width: 2,
            x: 0,
            y: 0.6,
            rotation: 10,
          },
          {
            ...expectLegend(Meta),
            width: 1.5,
            y: 0.9,
            rotation: 10,
          },
          {
            ...expectLegend(" "),
            width: 2.75,
            x: 0.65,
            y: 0.7,
            rotation: -10,
            isLayoutIndicator: true,
          },
          {
            ...expectLegend(Alt),
            width: 1.5,
            y: 0.3,
            rotation: -10,
          },
          {
            ...expectLegend(Ctrl),
            width: 1.5,
            x: 2.25,
          },
        ]);

        // Also verify total counts are as expected with extra keys
        expect(row1?.length, "row1 length").toBe(15);
        expect(row2?.length, "row2 length").toBe(15);
        expect(row3?.length, "row3 length").toBe(14);
        expect(row4?.length, "row4 length").toBe(14);
      });

      it("converts qwertz alice", () => {
        const [row1, row2, row3, row4, row5] = convertWithoutCodes(
          qwertzLayout as LayoutObject,
          {
            keymapStyle: "alice",
            showAllKeys: false,
          },
        );

        expect(row1, "row1").toEqual([
          { ...expectLegend("1", "!") },
          { ...expectLegend("2", `"`), y: -0.1 },
          { ...expectLegend("3", "§"), y: 0.1, rotation: 10 },
          { ...expectLegend("4", "$"), y: 0.3, rotation: 10 },
          { ...expectLegend("5", "%"), y: 0.5, rotation: 10 },
          { ...expectLegend("6", "&"), y: 0.7, rotation: 10 },
          { ...expectLegend("7", "/"), x: 0.15, y: 0.6, rotation: -10 },
          { ...expectLegend("8", "("), y: 0.4, rotation: -10 },
          { ...expectLegend("9", ")"), y: 0.2, rotation: -10 },
          { ...expectLegend("0", "="), rotation: -10 },
          { ...expectLegend("ß", "?"), y: -0.1 },
          { ...expectLegend("´", "`") },
        ]);

        expect(row2, "row2").toEqual([
          { ...expectLegend("q", "Q"), x: 0.15 },
          { ...expectLegend("w", "W"), rotation: 10 },
          { ...expectLegend("e", "E"), y: 0.2, rotation: 10 },
          { ...expectLegend("r", "R"), y: 0.4, rotation: 10 },
          { ...expectLegend("t", "T"), y: 0.6, rotation: 10 },
          { ...expectLegend("z", "Z"), x: 0.75, y: 0.7, rotation: -10 },
          { ...expectLegend("u", "U"), y: 0.5, rotation: -10 },
          { ...expectLegend("i", "I"), y: 0.3, rotation: -10 },
          { ...expectLegend("o", "O"), y: 0.1, rotation: -10 },
          { ...expectLegend("p", "P"), y: -0.1 },
          { ...expectLegend("ü", "Ü") },
          { ...expectLegend("+", "*") },
        ]);

        expect(row3, "row3").toEqual([
          { ...expectLegend("a", "A"), x: 0.3 },
          { ...expectLegend("s", "S"), y: 0.1, rotation: 10 },
          { ...expectLegend("d", "D"), y: 0.3, rotation: 10 },
          { ...expectLegend("f", "F"), y: 0.5, rotation: 10, isHoming: true },
          { ...expectLegend("g", "G"), y: 0.7, rotation: 10 },
          { ...expectLegend("h", "H"), x: 1.15, y: 0.7, rotation: -10 },
          { ...expectLegend("j", "J"), y: 0.5, rotation: -10, isHoming: true },
          { ...expectLegend("k", "K"), y: 0.3, rotation: -10 },
          { ...expectLegend("l", "L"), y: 0.1, rotation: -10 },
          { ...expectLegend("ö", "Ö") },
          { ...expectLegend("ä", "Ä") },
          { ...expectLegend("#", "'") },
        ]);

        expect(row4, "row4").toEqual([
          { ...expectLegend("y", "Y"), x: 0.45 },
          { ...expectLegend("x", "X"), y: 0.25, rotation: 10 },
          { ...expectLegend("c", "C"), y: 0.45, rotation: 10 },
          { ...expectLegend("v", "V"), y: 0.65, rotation: 10 },
          { ...expectLegend("b", "B"), y: 0.85, rotation: 10 },
          { ...expectLegend("b", "B"), x: 0.7, y: 0.8, rotation: -10 },
          { ...expectLegend("n", "N"), y: 0.6, rotation: -10 },
          { ...expectLegend("m", "M"), y: 0.4, rotation: -10 },
          { ...expectLegend(",", ";"), y: 0.2, rotation: -10 },
          { ...expectLegend(".", ":") },
          { ...expectLegend("-", "_") },
        ]);

        expect(row5, "row5").toEqual([
          {
            ...expectLegend(" "),
            width: 3,
            x: 2.3,
            y: 0.7,
            rotation: 10,
          },
          {
            ...expectLegend(" "),
            width: 3,
            x: 1,
            y: 0.7,
            rotation: -10,
            isLayoutIndicator: true,
          },
        ]);
      });

      it("converts qwertz alice all keys", () => {
        const [row1, row2, row3, row4] = convertWithoutCodes(
          qwertzLayout as LayoutObject,
          {
            keymapStyle: "alice",
            showAllKeys: true,
          },
        );

        expect(row2?.[row2.length - 1], "row2 last").toEqual({
          ...expectLegend("Enter"),
          height: 2,
          width: 1.5,
          align: "top",
        });

        // Row4: Shift added at start and end
        expect(row4?.[0], "row4 first").toEqual({
          ...expectLegend(Shift),
          width: 1.25,
          x: 1,
        });

        expect(row4?.[row4.length - 2], "row4 second last").toEqual({
          ...expectLegend(Shift),
          width: 1.75,
        });

        //fn key
        expect(row4?.[row4.length - 1], "row4 second last").toEqual({
          ...expectLegend("fn"),
        });

        // Also verify total counts are as expected with extra keys
        expect(row1?.length, "row1 length").toBe(15);
        expect(row2?.length, "row2 length").toBe(15);
        expect(row3?.length, "row3 length").toBe(14);
        expect(row4?.length, "row4 length").toBe(15);
      });
    });

    describe("two-key row5 layouts", () => {
      it("renders thumb key before space in staggered minimal and full", () => {
        const [, , , , minimalRow5] = convertLayoutToKeymap(
          beaklZiLayout as LayoutObject,
          { keymapStyle: "staggered", showAllKeys: false },
        );
        expect(minimalRow5).toEqual([
          { ...expectLegend("i", "I"), width: 1, x: 3.5 },
          {
            ...expectLegend(" "),
            code: "Space",
            width: 5,
            isLayoutIndicator: true,
          },
        ]);

        const [, , , , fullRow5] = convertLayoutToKeymap(
          beaklZiLayout as LayoutObject,
          { keymapStyle: "staggered", showAllKeys: true },
        );
        expect(fullRow5?.[3]).toEqual({
          ...expectLegend("i", "I"),
          width: 1.25,
          x: 0,
        });
        expect(fullRow5?.[4]).toEqual({
          ...expectLegend(" "),
          code: "Space",
          width: 5,
          isLayoutIndicator: true,
        });
      });

      it("renders space before thumb key in staggered and split_matrix", () => {
        const [, , , , staggeredRow5] = convertLayoutToKeymap(
          prstenLayout as LayoutObject,
          { keymapStyle: "staggered", showAllKeys: false },
        );
        expect(staggeredRow5).toEqual([
          {
            ...expectLegend(" "),
            code: "Space",
            width: 5,
            x: 3.5,
            isLayoutIndicator: true,
          },
          { ...expectLegend("e", "E"), width: 1 },
        ]);

        const [, , , , splitMatrixRow5] = convertLayoutToKeymap(
          beaklZiLayout as LayoutObject,
          { keymapStyle: "split_matrix", showAllKeys: false },
        );
        expect(splitMatrixRow5).toEqual([
          { ...expectLegend("i", "I"), width: 3, x: 2 },
          {
            ...expectLegend(" "),
            code: "Space",
            width: 3,
            x: 1,
            isLayoutIndicator: true,
          },
        ]);
      });

      it("renders both row5 keys in matrix and alice", () => {
        const [, , , , matrixRow5] = convertLayoutToKeymap(
          beaklZiLayout as LayoutObject,
          { keymapStyle: "matrix", showAllKeys: false },
        );
        expect(matrixRow5).toEqual([
          { ...expectLegend("i", "I"), width: 1, x: 3 },
          {
            ...expectLegend(" "),
            code: "Space",
            width: 3,
            isLayoutIndicator: true,
          },
        ]);

        const [, , , , aliceRow5] = convertLayoutToKeymap(
          beaklZiLayout as LayoutObject,
          { keymapStyle: "alice", showAllKeys: false },
        );
        expect(aliceRow5).toEqual([
          {
            ...expectLegend("i", "I"),
            width: 3,
            x: 2.3,
            y: 0.7,
            rotation: 10,
          },
          {
            ...expectLegend(" "),
            code: "Space",
            width: 3,
            x: 1,
            y: 0.7,
            rotation: -10,
            isLayoutIndicator: true,
          },
        ]);
      });
    });
  });
});
