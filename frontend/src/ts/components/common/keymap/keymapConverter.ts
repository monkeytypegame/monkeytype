import { KeymapStyle } from "@monkeytype/schemas/configs";
import { KeyLegends, LayoutObject } from "@monkeytype/schemas/layouts";

import { LAYOUT_KEY_CODES } from "../../../utils/layout-key-codes";
import {
  Backspace,
  BackspaceShort,
  Enter,
  EnterShort,
  KeyboardDefinition,
  KeyDefinition,
  KeymapLayout,
  keymapLayouts,
} from "./keymapLayouts";

type ConvertOptions = {
  keymapStyle: KeymapStyle;
  showAllKeys: boolean;
};

export function convertLayoutToKeymap(
  layout: LayoutObject,
  options: ConvertOptions,
): KeyboardDefinition {
  const keymapLayout = keymapLayouts[options.keymapStyle]?.[layout.type];

  if (keymapLayout === undefined) {
    throw new Error(
      `not supported style ${options.keymapStyle} and layout type ${layout.type}`,
    );
  }

  return convert({
    legends: layout.keys,
    codes: LAYOUT_KEY_CODES[layout.type],
    keymap: keymapLayout,
    convertOptions: options,
  });
}

function convert(options: {
  legends: LayoutObject["keys"];
  codes: (typeof LAYOUT_KEY_CODES)[LayoutObject["type"]];
  keymap: KeymapLayout;
  convertOptions: ConvertOptions;
}): KeyboardDefinition {
  const isShowAllKeys = options.convertOptions.showAllKeys ?? false;

  return options.keymap.map((keys, rowIndex) => {
    const converted = keys
      .map((keyDef) => {
        const layoutLegend =
          keyDef.layoutPosition?.row &&
          options.legends[keyDef.layoutPosition.row]?.[
            keyDef.layoutPosition.col
          ];

        const legends = keyDef.isLayoutIndicator
          ? buildLegends(" ")
          : buildLegends(keyDef.legend ?? layoutLegend);

        if (keyDef.isExtraKey && !isShowAllKeys) {
          return undefined;
        }

        const code =
          keyDef.code ??
          (keyDef.layoutPosition?.row
            ? options.codes[keyDef.layoutPosition.row][
                keyDef.layoutPosition.col
              ]
            : keyDef.isLayoutIndicator === true
              ? "Space"
              : FIXED_LEGEND_CODES[String(keyDef.legend)]);

        const final = {
          ...keyDef,
          ...(isShowAllKeys ? keyDef.extraKeysOverride : {}),
        };

        return {
          legends,
          ...(code !== undefined ? { code } : {}),
          ...(final.height !== undefined ? { height: final.height } : {}),
          ...(final.width !== undefined ? { width: final.width } : {}),
          ...(final.x !== undefined ? { x: final.x } : {}),
          ...(final.y !== undefined ? { y: final.y } : {}),
          ...(final.rotation !== undefined ? { rotation: final.rotation } : {}),
          ...(final.isLayoutIndicator === true
            ? { isLayoutIndicator: true }
            : {}),
          ...(final.isHoming === true ? { isHoming: true } : {}),
          ...(final.align !== undefined ? { align: final.align } : {}),
        } satisfies KeyDefinition;
      })
      //filter skipped keys
      .filter((it) => it !== undefined);

    if (rowIndex === 4 && options.legends.row5.length > 1) {
      return applyMultiKeyRow5(converted, options.legends.row5);
    }

    return converted;
  });
}

function isSpaceKeyDef(key: KeyDefinition): boolean {
  return key.isLayoutIndicator === true || key.code === "Space";
}

function toRow5Key(
  legends: KeyLegends,
  base: Omit<KeyDefinition, "legends" | "code" | "isLayoutIndicator">,
): KeyDefinition {
  const isSpace = legends[0] === " ";
  return {
    ...base,
    legends: isSpace ? buildLegends(" ") : buildLegends(legends),
    ...(isSpace ? { code: "Space", isLayoutIndicator: true } : {}),
  };
}

/**
 * Maps multi-key `row5` layouts (e.g. `[["i", "I"], [" "]]` or `[[" "], ["e", "E"]]`)
 * onto the bottom row's space/thumb slots while preserving overall row geometry.
 */
function applyMultiKeyRow5(
  keys: KeyDefinition[],
  row5: KeyLegends[],
): KeyDefinition[] {
  const spaceSlotIndices = keys.reduce<number[]>((acc, key, idx) => {
    if (isSpaceKeyDef(key)) acc.push(idx);
    return acc;
  }, []);

  // Split/alice styles already define two thumb slots; populate them directly.
  if (spaceSlotIndices.length >= row5.length) {
    return keys.map((key, idx) => {
      const slotOrder = spaceSlotIndices.indexOf(idx);
      if (slotOrder === -1) return key;
      const row5Legends = row5[slotOrder];
      if (row5Legends === undefined) return key;
      const { legends: _l, code: _c, isLayoutIndicator: _i, ...geom } = key;
      return toRow5Key(row5Legends, geom);
    });
  }

  // Single-spacebar styles (staggered, matrix): split the single spacebar slot
  // into the thumb key + spacebar while keeping total row width and leading x-offset.
  const spaceIdx = spaceSlotIndices[0];
  if (spaceIdx === undefined || row5.length !== 2) return keys;

  const slot = keys[spaceIdx];
  const first = row5[0];
  const second = row5[1];
  if (slot === undefined || first === undefined || second === undefined) {
    return keys;
  }

  const totalWidth = slot.width ?? 1;
  const thumbWidth = totalWidth >= 6.25 ? 1.25 : 1;
  const spaceWidth = Math.max(1, totalWidth - thumbWidth);
  const {
    legends: _l,
    code: _c,
    isLayoutIndicator: _i,
    width: _w,
    x: slotX,
    ...restGeom
  } = slot;

  const firstWidth = first[0] === " " ? spaceWidth : thumbWidth;
  const secondWidth = second[0] === " " ? spaceWidth : thumbWidth;

  const expanded: KeyDefinition[] = [
    toRow5Key(first, {
      ...restGeom,
      width: firstWidth,
      ...(slotX !== undefined ? { x: slotX } : {}),
    }),
    toRow5Key(second, {
      ...restGeom,
      width: secondWidth,
    }),
  ];

  return [...keys.slice(0, spaceIdx), ...expanded, ...keys.slice(spaceIdx + 1)];
}

/** codes of the keys drawn with a fixed legend */
const FIXED_LEGEND_CODES: Record<string, string | undefined> = {
  " ": "Space",
  Tab: "Tab",
  [Enter]: "Enter",
  [EnterShort]: "Enter",
  [Backspace]: "Backspace",
  [BackspaceShort]: "Backspace",
  Caps: "CapsLock",
  Esc: "Escape",
  PgUp: "PageUp",
  PgDn: "PageDown",
};

const emptyLegends = ["", "", "", ""];
function buildLegends(legends: string | KeyLegends | undefined): KeyLegends {
  if (legends === undefined) return emptyLegends;
  if (typeof legends === "string") {
    return new Array<string>(4).fill(legends);
  }

  switch (legends.length) {
    case 1:
      return [legends[0] as string, legends[0] as string, "", ""];
    case 2:
      return [...legends, "", ""];
    case 3:
      return [...legends, ""];
    default:
      return legends;
  }
}
