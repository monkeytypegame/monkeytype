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

  return options.keymap.map((keys) =>
    keys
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
      .filter((it) => it !== undefined),
  );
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
