import { CustomThemeNameSchema } from "@monkeytype/schemas/users";
import { For, JSXElement, Show, untrack } from "solid-js";
import { debounce } from "throttle-debounce";
import { z } from "zod";

import { isAuthenticated } from "../../../../auth/state";
import { configMetadata } from "../../../../config/metadata";
import { setConfig } from "../../../../config/setters";
import { getConfig } from "../../../../config/store";
import {
  ColorName,
  ThemesList,
  ThemeWithName,
} from "../../../../constants/themes";
import { createEffectOn } from "../../../../hooks/effects";
import {
  addCustomTheme,
  CustomTheme,
  deleteCustomTheme,
  editCustomTheme,
  getCustomThemes,
} from "../../../../queries/custom-themes";
import {
  showErrorNotification,
  showNoticeNotification,
  showSuccessNotification,
} from "../../../../states/notifications";
import { showSimpleModal } from "../../../../states/simple-modal";
import {
  getTheme,
  setCustomThemeDraft,
  updateCustomThemeDraftColor,
} from "../../../../theme/state";
import { buildCustomThemeLink } from "../../../../url-actions/actions/custom-theme";
import { cn } from "../../../../utils/cn";
import {
  convertCustomColorsToTheme,
  convertThemeToCustomColors,
  hexToHSL,
} from "../../../../utils/colors";
import {
  normalizeName,
  replaceUnderscoresWithSpaces,
} from "../../../../utils/strings";
import { AnimeSwitch } from "../../../common/anime";
import { AnimeMatch } from "../../../common/anime/AnimeMatch";
import { Button } from "../../../common/Button";
import { Fa } from "../../../common/Fa";
import { Separator } from "../../../common/Separator";
import { ThemeBubbles } from "../../../common/ThemeBubbles";
import { SearchableSetting } from "../SearchableSetting";

export const sortedThemes: ThemeWithName[] = [...ThemesList].sort((a, b) => {
  const b1 = hexToHSL(a.bg);
  const b2 = hexToHSL(b.bg);
  return b2.lgt - b1.lgt;
});

export function Theme(): JSXElement {
  const Presets = () => (
    <div class="grid gap-4">
      <Show when={getConfig.favThemes.length > 0}>
        <div class="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-2">
          <For
            each={sortedThemes.filter((t) =>
              getConfig.favThemes.includes(t.name),
            )}
          >
            {(theme) => <ThemeButton theme={theme} />}
          </For>
        </div>
      </Show>
      <Show when={getConfig.favThemes.length > 0}>
        <Separator />
      </Show>
      <div class="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-2">
        <For
          each={sortedThemes.filter(
            (t) => !getConfig.favThemes.includes(t.name),
          )}
        >
          {(theme) => <ThemeButton theme={theme} />}
        </For>
      </div>
    </div>
  );

  const Customs = () => (
    <div class="grid gap-4">
      <Show when={isAuthenticated()}>
        <div class="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-2">
          <For each={getCustomThemes()}>
            {(theme) => <CustomThemeButton theme={theme} />}
          </For>
        </div>
      </Show>
      <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Picker color="bg" />
        <Picker color="main" />
        <Picker color="sub" />
        <Picker color="text" />
        <Picker color="caret" />
        <Picker color="subAlt" />
        <Picker color="error" />
        <Picker color="errorExtra" />
        <div class="col-span-1 text-sub md:col-span-2">
          when colorful mode is enabled:
        </div>
        <Picker color="colorfulError" />
        <Picker color="colorfulErrorExtra" />
      </div>
      <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Button
          text="load from preset"
          onClick={() => {
            const presetTheme = ThemesList.find(
              (t) => t.name === getConfig.theme,
            );
            if (presetTheme) {
              setCustomThemeDraft(presetTheme);
            } else {
              showErrorNotification(
                "Current preset theme not found. How is this possible?",
              );
            }
          }}
        />
        <Button
          text="share"
          onClick={() => {
            showSimpleModal({
              title: "Share custom theme",
              schema: z.object({ includeBackground: z.boolean().optional() }),
              inputs: {
                includeBackground: {
                  label: "Include background link, size and filters",
                  type: "checkbox",
                },
              },
              buttonText: "copy link to clipboard",
              buttonAlwaysEnabled: true,
              execFn: async ({ includeBackground }) => {
                const link = buildCustomThemeLink({
                  colors: convertThemeToCustomColors(getTheme()),
                  background: includeBackground
                    ? {
                        image: getConfig.customBackground,
                        size: getConfig.customBackgroundSize,
                        filter: [...getConfig.customBackgroundFilter],
                      }
                    : undefined,
                });

                try {
                  await navigator.clipboard.writeText(link);
                  showSuccessNotification("URL Copied to clipboard");
                } catch (e) {
                  showNoticeNotification(
                    "Looks like we couldn't copy the link straight to your clipboard. Please copy it manually.",
                    {
                      durationMs: 5000,
                    },
                  );

                  setTimeout(() => {
                    showSimpleModal({
                      title: "Custom theme URL",
                      class: "max-w-2xl",
                      schema: z.object({ url: z.string() }),
                      inputs: {
                        url: {
                          type: "textarea",
                          placeholder: "URL",
                          initVal: link,
                          clickToSelect: true,
                          readOnly: true,
                          class: "h-50",
                        },
                      },
                      execFn: async () => {
                        return {
                          status: "success",
                          showNotification: false,
                        };
                      },
                    });
                  }, 250);
                  // this is flaky, no chaining for simple modals
                }

                return {
                  status: "success",
                  showNotification: false,
                };
              },
            });
          }}
        />
        <Show when={isAuthenticated()}>
          <Button
            text="save as new"
            onClick={() => {
              if (getCustomThemes().length >= 20) {
                showNoticeNotification("Custom themes limit reached");
                return;
              }

              void addCustomTheme({
                name: "custom",
                colors: convertThemeToCustomColors(getTheme()),
              }).then(({ error }) => {
                if (error !== null) {
                  showErrorNotification("Failed to save custom theme", {
                    error,
                  });
                  return;
                }
                showSuccessNotification("Custom theme saved");
              });
            }}
          />
        </Show>
        <Show when={!isAuthenticated()}>
          <Button
            text="save"
            onClick={() => {
              setConfig(
                "customThemeColors",
                convertThemeToCustomColors(getTheme()),
              );
              showSuccessNotification("Custom theme colors saved");
            }}
          />
        </Show>
      </div>
    </div>
  );

  createEffectOn(
    () => getConfig.customTheme,
    (custom) => {
      // the editor opens on the saved colors
      if (custom) setCustomThemeDraft(null);
    },
  );

  return (
    <SearchableSetting
      key="theme"
      title={configMetadata.theme.displayString ?? "theme"}
      fa={configMetadata.theme.fa}
      description={configMetadata.theme.description}
      inputs={
        <div class="grid w-full grid-cols-2 gap-2">
          <Button
            onClick={() => setConfig("customTheme", false)}
            active={!getConfig.customTheme}
            text="preset"
          />
          <Button
            onClick={() => setConfig("customTheme", true)}
            active={getConfig.customTheme}
            text="custom"
          />
        </div>
      }
      fullWidthInputs={
        // <AnimeConditional
        //   exitBeforeEnter
        //   if={!getConfig.customTheme}
        //   then={<Presets />}
        //   else={<Customs />}
        // />
        // <AnimePresence exitBeforeEnter>

        //   </AnimePresence>
        <AnimeSwitch
          exitBeforeEnter
          animeProps={{
            initial: {
              opacity: 0,
              duration: 125,
            },
            animate: {
              opacity: 1,
              duration: 125,
            },
            exit: {
              opacity: 0,
              duration: 125,
            },
          }}
        >
          <AnimeMatch when={!getConfig.customTheme}>
            <Presets />
          </AnimeMatch>
          <AnimeMatch when={getConfig.customTheme}>
            <Customs />
          </AnimeMatch>
        </AnimeSwitch>
      }
    />
  );
}

function CustomThemeButton(props: { theme: CustomTheme }): JSXElement {
  const themeColors = () => convertCustomColorsToTheme(props.theme.colors);
  const displayName = () => replaceUnderscoresWithSpaces(props.theme.name);

  return (
    <div
      style={{
        "--bg": themeColors().bg,
        "--main": themeColors().main,
        "--sub": themeColors().sub,
        "--text": themeColors().text,
      }}
      class={cn(
        "group/theme relative grid grid-cols-[auto_1fr_auto] items-center justify-between rounded p-0 ring-4 ring-transparent",
        "bg-(--bg) text-(--main)",
        "hover:ring-(--main) has-focus-visible:ring-(--main)",
        "transition-[opacity,color,background,box-shadow] duration-125",
      )}
      data-theme-id={props.theme._id}
    >
      <button
        type="button"
        aria-label={`Select custom theme ${displayName()}`}
        class="absolute inset-0 cursor-pointer rounded focus-visible:outline-none"
        onClick={() => {
          setConfig("customThemeColors", [...props.theme.colors]);
        }}
      ></button>
      <Button
        variant="text"
        fa={{
          icon: "fa-pen",
          fixedWidth: true,
        }}
        class={cn(
          "relative z-1 mx-1 p-2",
          "[--themable-button-hover-text:var(--main)] [--themable-button-text:var(--sub)]",
          "opacity-0 group-focus-within/theme:opacity-100 group-hover/theme:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100",
        )}
        onClick={() => {
          showSimpleModal({
            title: "Update custom theme",
            schema: z.object({
              name: CustomThemeNameSchema,
              updateColors: z.boolean(),
            }),
            inputs: {
              name: {
                type: "text",
                initVal: replaceUnderscoresWithSpaces(props.theme.name),
                preprocess: normalizeName,
              },
              updateColors: {
                type: "checkbox",
                initVal: false,
                label: "Update custom theme to current colors",
              },
            },
            buttonText: "update",
            execFn: async ({ name, updateColors }) => {
              if (name === undefined) {
                return {
                  status: "error",
                  message: "Name is required",
                };
              }
              void editCustomTheme({
                themeId: props.theme._id,
                name,
                colors: updateColors
                  ? convertThemeToCustomColors(untrack(() => getTheme()))
                  : [...untrack(() => props.theme.colors)],
              }).then(({ error }) => {
                if (error !== null) {
                  showErrorNotification("Failed to update custom theme", {
                    error,
                  });
                  return;
                }
                showSuccessNotification("Updated");
              });

              return {
                status: "success",
                showNotification: false,
              };
            },
          });
        }}
      />
      <div class="pointer-events-none relative z-1 text-center">
        {displayName()}
      </div>
      <Button
        variant="text"
        fa={{
          icon: "fa-trash",
          fixedWidth: true,
        }}
        class={cn(
          "relative z-1 mx-1 p-2",
          "[--themable-button-hover-text:var(--main)] [--themable-button-text:var(--sub)]",
          "opacity-0 group-focus-within/theme:opacity-100 group-hover/theme:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100",
        )}
        onClick={() => {
          showSimpleModal({
            title: "Delete custom theme",
            text: `Are you sure you want to delete the custom theme "${replaceUnderscoresWithSpaces(props.theme.name)}"? This action cannot be undone.`,
            buttonText: "delete",
            execFn: async () => {
              const { error } = await deleteCustomTheme({
                themeId: props.theme._id,
              });
              if (error !== null) {
                return {
                  status: "error",
                  message: "Failed to delete custom theme",
                  notificationOptions: { error },
                };
              }
              return {
                status: "success",
                message: "Custom theme deleted",
              };
            },
          });
        }}
      />
    </div>
  );
}

// rendered ~200 times on the settings page - kept to as few elements and
// reactive bindings as possible
function ThemeButton(props: { theme: ThemeWithName }): JSXElement {
  const isActive = () => getConfig.theme === props.theme.name;
  const isFav = () => getConfig.favThemes.includes(props.theme.name);
  const displayName = () => replaceUnderscoresWithSpaces(props.theme.name);

  return (
    <div
      style={{
        "--bg": props.theme.bg,
        "--main": props.theme.main,
        "--sub": props.theme.sub,
        "--text": props.theme.text,
      }}
      class={cn(
        "group/theme relative grid grid-cols-[1fr_auto_1fr] items-center justify-between rounded p-1 ring-4 ring-transparent",
        "bg-(--bg) text-(--main)",
        "hover:ring-(--main) has-focus-visible:ring-(--main)",
        "transition-[opacity,color,background,box-shadow] duration-125",
        isActive() && "ring-4 ring-(--main)",
      )}
    >
      <button
        type="button"
        aria-label={`Select theme ${displayName()}`}
        aria-pressed={isActive()}
        class="absolute inset-0 cursor-pointer rounded focus-visible:outline-none"
        onClick={() => {
          if (isActive()) return;
          setConfig("theme", props.theme.name);
        }}
      ></button>
      <button
        type="button"
        aria-label={
          isFav()
            ? `Remove ${displayName()} from favorite themes`
            : `Favorite ${displayName()} theme`
        }
        aria-pressed={isFav()}
        class={cn(
          "relative z-1 grid cursor-pointer place-self-start rounded-full bg-(--bg) p-1 opacity-0 transition-[opacity,color] duration-125 group-focus-within/theme:opacity-100 group-hover/theme:opacity-100 hover:text-(--text) focus-visible:opacity-100 focus-visible:outline-none [@media(hover:none)]:opacity-100",
          isFav() && "opacity-100",
        )}
        onClick={() => {
          if (isFav()) {
            setConfig(
              "favThemes",
              getConfig.favThemes.filter((t) => t !== props.theme.name),
            );
          } else {
            setConfig("favThemes", [...getConfig.favThemes, props.theme.name]);
          }
        }}
      >
        <Fa icon="fa-star" variant={isFav() ? "solid" : "regular"} fixedWidth />
      </button>
      <div class="pointer-events-none relative z-1">{displayName()}</div>
      <ThemeBubbles
        inset={false}
        colors={props.theme}
        class={cn(
          "pointer-events-none relative z-1 mr-1 place-self-end self-center opacity-0 transition-opacity duration-125 group-hover/theme:opacity-100",
          isActive() && "opacity-100",
        )}
      />
    </div>
  );
}

function Picker(props: { color: ColorName }): JSXElement {
  let colorInputRef: HTMLInputElement | undefined = undefined;

  const text = () => {
    if (props.color === "bg") return "background";
    if (props.color === "main") return "main";
    if (props.color === "sub") return "sub";
    if (props.color === "subAlt") return "sub alt";
    if (props.color === "caret") return "caret";
    if (props.color === "text") return "text";
    if (props.color === "error") return "error";
    if (props.color === "errorExtra") return "extra error";
    if (props.color === "colorfulError") return "error";
    if (props.color === "colorfulErrorExtra") return "extra error";
    return "unknown";
  };

  const _classes = [
    "bg-(--picker-bg)",
    "bg-(--picker-main)",
    "bg-(--picker-caret)",
    "bg-(--picker-sub)",
    "bg-(--picker-subAlt)",
    "bg-(--picker-text)",
    "bg-(--picker-error)",
    "bg-(--picker-errorExtra)",
    "bg-(--picker-colorfulError)",
    "bg-(--picker-colorfulErrorExtra)",
  ];

  // oxlint-disable-next-line solid/reactivity
  const debouncedInput = debounce(125, (e: InputEvent) => {
    const target = e.target as HTMLInputElement;
    const color = target.value;
    const key = props.color;

    updateCustomThemeDraftColor(key, color);
  });

  const inputId = () => `customTheme_${props.color}`;

  return (
    <div
      class="grid w-full grid-cols-[1fr_1fr_min-content] items-center gap-2"
      style={{
        "--picker-bg": getTheme().bg,
        "--picker-main": getTheme().main,
        "--picker-caret": getTheme().caret,
        "--picker-sub": getTheme().sub,
        "--picker-subAlt": getTheme().subAlt,
        "--picker-text": getTheme().text,
        "--picker-error": getTheme().error,
        "--picker-errorExtra": getTheme().errorExtra,
        "--picker-colorfulError": getTheme().colorfulError,
        "--picker-colorfulErrorExtra": getTheme().colorfulErrorExtra,
      }}
    >
      <label for={inputId()}>{text()}</label>
      <input
        id={inputId()}
        class="w-full"
        type="text"
        autocomplete="off"
        value={getTheme()[props.color]}
        onChange={(e) => {
          const value = e.currentTarget.value;
          if (!/^#([0-9A-Fa-f]{3}){1,2}$/.test(value)) {
            // invalid hex color
            e.currentTarget.value = getTheme()[props.color];
            return;
          }
          updateCustomThemeDraftColor(props.color, value);
        }}
      />
      <div class="grid">
        <input
          ref={(el) => (colorInputRef = el)}
          type="color"
          tabIndex={-1}
          aria-hidden="true"
          value={getTheme()[props.color]}
          onInput={debouncedInput}
          class="pointer-events-none col-[1/1] row-[1/1] m-0 h-full w-0 p-0 opacity-0"
          // onChange={(e) => {
          //   const current = [...getConfig.customThemeColors];
          //   current[colorIndex()] = e.currentTarget.value;
          //   setConfig(
          //     "customThemeColors",
          //     current as typeof getConfig.customThemeColors,
          //   );
          // }}
        />
        <Button
          aria-label={`Pick ${text()} color`}
          class={cn(
            `col-[1/1] row-[1/1]`,
            `bg-(--picker-${props.color}) text-(--picker-bg)`,
            `hover:bg-(--picker-text)`,
            props.color === "bg" && "bg-(--picker-subAlt) text-(--picker-text)",
            props.color === "subAlt" && "text-(--picker-text)",
          )}
          fa={{
            icon: "fa-palette",
            fixedWidth: true,
          }}
          onClick={() => colorInputRef?.click()}
        />
      </div>
    </div>
  );
}
