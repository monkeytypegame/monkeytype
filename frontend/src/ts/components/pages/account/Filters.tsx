import { QuoteLength } from "@monkeytype/schemas/configs";
import { PresetNameSchema } from "@monkeytype/schemas/presets";
import {
  ResultFilters,
  ResultFiltersGroupItem,
  ResultFiltersKeys,
} from "@monkeytype/schemas/users";
import { createMemo, createSignal, For, JSXElement, Show } from "solid-js";
import { SetStoreFunction, unwrap } from "solid-js/store";
import { z } from "zod";

import {
  deleteResultFilterPreset,
  insertResultFilterPreset,
  useResultFilterPresetsLiveQuery,
} from "../../../collections/result-filter-presets";
import { getConfig } from "../../../config/store";
import defaultResultFilters from "../../../constants/default-result-filters";
import { getTags, isTagActive, type Tag } from "../../../queries/tags";
import { showSimpleModal } from "../../../states/simple-modal";
import { FaSolidIcon } from "../../../types/font-awesome";
import { cn } from "../../../utils/cn";
import { createErrorMessage } from "../../../utils/error";
import {
  getLanguageDisplayString,
  normalizeName,
  replaceUnderscoresWithSpaces,
} from "../../../utils/strings";
import { AnimeShow } from "../../common/anime";
import AsyncContent from "../../common/AsyncContent";
import { Button } from "../../common/Button";
import { H3 } from "../../common/Headers";
import { Separator } from "../../common/Separator";
import SlimSelect from "../../common/SlimSelect";
import { verifyResultFiltersStructure } from "./utils";

export function Filters(props: {
  filters: ResultFilters;
  onChangeFilters: SetStoreFunction<ResultFilters>;
}): JSXElement {
  const FilterPresets = (props: {
    presets: ResultFilters[];
    onChangeFilters: SetStoreFunction<ResultFilters>;
  }): JSXElement => {
    return (
      <Show when={props.presets.length > 0}>
        <div>
          <H3 fa={{ icon: "fa-sliders-h" }} text="filter presets" />
          <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            <For each={props.presets}>
              {(preset) => (
                <div class="flex w-full flex-row gap-2">
                  <Button
                    class="w-full"
                    text={replaceUnderscoresWithSpaces(preset.name)}
                    onClick={() =>
                      props.onChangeFilters(
                        verifyResultFiltersStructure(unwrap(preset)),
                      )
                    }
                  />
                  <Button
                    fa={{ icon: "fa-trash", fixedWidth: true }}
                    onClick={() =>
                      showSimpleModal({
                        title: "Delete Filter Preset",
                        buttonText: "delete",
                        text: `Are you sure you want to delete preset ${preset.name}?`,

                        execFn: async () => {
                          try {
                            await deleteResultFilterPreset({
                              presetId: preset._id,
                            });
                            return {
                              status: "success",
                              message: `Filter preset removed`,
                            };
                          } catch (e) {
                            const message = createErrorMessage(
                              e,
                              "Error deleting filter preset",
                            );
                            return { status: "error", message };
                          }
                        },
                      })
                    }
                  />
                </div>
              )}
            </For>
          </div>
        </div>
      </Show>
    );
  };

  const Dropdown = <T extends ResultFiltersKeys>(options: {
    icon: FaSolidIcon;
    text: string;
    group: T;
    format?: (value: keyof ResultFilters[T]) => string;
    class?: string;
  }): JSXElement => {
    // Isolate this group's data to prevent unnecessary updates
    const groupData = createMemo(() => props.filters[options.group]);

    const dropdownOptions = createMemo(() =>
      Object.keys(groupData()).map((k) => ({
        value: k,
        text: options.format?.(k as keyof ResultFilters[T]) ?? k,
      })),
    );

    const dropdownSelected = createMemo(() =>
      Object.entries(groupData())
        .filter(([, v]) => v)
        .map(([k]) => k),
    );

    return (
      <div class={cn(`w-full`, options.class)}>
        <H3 fa={{ icon: options.icon, fixedWidth: true }} text={options.text} />
        <SlimSelect
          multiple
          settings={{
            showSearch: true,
            placeholderText: `select a ${options.group}`,
            allowDeselect: true,
            closeOnSelect: false,
            maxValuesShown: 4,
            addAllOption: true,
            scrollToTop: true,
          }}
          onChange={(selectedValues) => {
            setFilter(
              options.group,
              Object.fromEntries(
                Object.entries(props.filters[options.group]).map(([k]) => [
                  k,
                  selectedValues.includes(k),
                ]),
              ),
            );
          }}
          options={dropdownOptions()}
          selected={dropdownSelected()}
        />
      </div>
    );
  };

  const ButtonGroup = <T extends ResultFiltersKeys>(options: {
    icon?: FaSolidIcon;
    text?: string;
    group: T;
    format?: (value: keyof ResultFilters[T]) => string;
    classOverride?: string;
    singleSelect?: true;
  }): JSXElement => {
    const items = (): { id: keyof ResultFilters[T]; text: string }[] =>
      Object.keys(props.filters[options.group]).map((id) => ({
        id,
        text:
          options.format?.(id as keyof ResultFilters[T]) ??
          new String(id).toString(),
      })) as { id: keyof ResultFilters[T]; text: string }[];

    return (
      <div>
        <Show when={options.icon !== undefined && options.text !== undefined}>
          <H3
            fa={{ icon: options.icon as FaSolidIcon, fixedWidth: true }}
            text={options.text as string}
          />
        </Show>
        <div
          class={
            options.classOverride ??
            "flex justify-evenly gap-2 [&>button]:w-full [&>button]:last:col-span-2"
          }
        >
          <For each={items()}>
            {(item) => (
              <Button
                text={item.text ?? (item.id as string)}
                active={props.filters[options.group][item.id] === true}
                onClick={(e) => {
                  if (e.shiftKey || options.singleSelect) {
                    const newValue = Object.fromEntries(
                      Object.entries(props.filters[options.group]).map(
                        ([key]) => [key, key === item.id],
                      ),
                    );
                    setFilter(options.group, newValue);
                  } else {
                    setFilter(options.group, {
                      ...(props.filters[options.group] as Record<
                        string,
                        boolean
                      >),
                      // oxlint-disable-next-line typescript/strict-boolean-expressions
                      [item.id]: !props.filters[options.group][item.id],
                    });
                  }
                }}
              />
            )}
          </For>
        </div>
      </div>
    );
  };

  const [isShowAdvanced, setShowAdvanced] = createSignal(false);

  const setFilter = (
    key: ResultFiltersKeys,
    value: Record<string, boolean>,
  ) => {
    props.onChangeFilters(key, value);
  };

  const presetsQuery = useResultFilterPresetsLiveQuery();

  return (
    <div class="flex flex-col gap-8">
      <AsyncContent collections={{ presetsQuery }}>
        {({ presetsQueryData }) => (
          <FilterPresets
            presets={presetsQueryData()}
            onChangeFilters={props.onChangeFilters}
          />
        )}
      </AsyncContent>
      <div>
        <H3 fa={{ icon: "fa-filter" }} text="filters" />
        <div class="mb-4 grid gap-4 sm:grid-cols-2 lg:flex lg:justify-evenly [&>button]:w-full">
          <Button
            text="all"
            onClick={() =>
              props.onChangeFilters(fromDefaultSettings(getTags()))
            }
          />
          <Button
            text="current settings"
            onClick={() =>
              props.onChangeFilters(fromCurrentSettings(getTags()))
            }
          />
          <Button
            text="advanced"
            active={isShowAdvanced()}
            onClick={() => setShowAdvanced((old) => !old)}
          />
          <Button
            text="save as preset"
            onClick={() =>
              showSimpleModal({
                title: "New Filter Preset",
                buttonText: "add",
                schema: z.object({ name: PresetNameSchema }),
                inputs: {
                  name: {
                    placeholder: "Preset Name",
                    type: "text",
                    preprocess: normalizeName,
                  },
                },

                execFn: async ({ name }) => {
                  const filters = { ...unwrap(props.filters), _id: "tmp" };

                  try {
                    await insertResultFilterPreset({
                      name: normalizeName(name),
                      filters,
                    });
                    return {
                      status: "success",
                      message: "Filter preset created",
                    };
                  } catch (e) {
                    const message = createErrorMessage(
                      e,
                      "Error creating filter preset",
                    );
                    return { status: "error", message };
                  }
                },
              })
            }
          />
        </div>
        <Separator class="mb-4 block lg:hidden" />
        <ButtonGroup
          singleSelect
          classOverride="grid gap-4 sm:grid-cols-2 lg:flex lg:justify-evenly [&>button]:w-full [&>button]:last:col-span-2"
          group="date"
          format={(val) => {
            if (val === "all") return "all time";
            if (val === "last_3months") return "last 3 months";
            return replaceUnderscoresWithSpaces(val);
          }}
        />

        <AnimeShow when={isShowAdvanced()} slide>
          <H3 fa={{ icon: "fa-tools" }} text="advanced filters" class="mt-8" />

          <Button
            text="clear filters"
            onClick={() => props.onChangeFilters(noFilters())}
            class="mb-4 w-full"
          />
          <div class="gap-4 md:grid md:grid-cols-2">
            <ButtonGroup text="difficulty" icon="fa-star" group="difficulty" />
            <ButtonGroup text="personal best" icon="fa-crown" group="pb" />
            <ButtonGroup text="mode" icon="fa-bars" group="mode" />
            <ButtonGroup
              text="quote length"
              icon="fa-quote-right"
              group="quoteLength"
            />
            <ButtonGroup text="words" icon="fa-font" group="words" />
            <ButtonGroup text="time" icon="fa-clock" group="time" />
            <ButtonGroup text="punctuation" icon="fa-at" group="punctuation" />
            <ButtonGroup text="numbers" icon="fa-hashtag" group="numbers" />
            <ButtonGroup text="tribe" icon="fa-satellite" group="tribe" />

            <Show when={getTags().length > 0}>
              <Dropdown
                icon="fa-tag"
                text="tags"
                group="tags"
                format={(tag) =>
                  tag === "none"
                    ? "no tag"
                    : (getTags().find((it) => it._id === tag)?.name ?? tag)
                }
              />
            </Show>
            <Dropdown
              icon="fa-gamepad"
              text="funbox"
              group="funbox"
              class={cn("", {
                "col-span-2": getTags().length === 0,
              })}
              format={(val) =>
                val === "none" ? "no funbox" : replaceUnderscoresWithSpaces(val)
              }
            />
            <Dropdown
              icon="fa-globe-americas"
              text="language"
              group="language"
              class="col-span-2"
              format={getLanguageDisplayString}
            />
          </div>
        </AnimeShow>
      </div>
    </div>
  );
}

function noFilters(): ResultFilters {
  const filters = structuredClone(defaultResultFilters);
  Object.entries(filters)
    .filter(([key, value]) => key !== "date" && typeof value === "object")
    .map(([_, value]) => value as Record<string, boolean>)
    .forEach((group) =>
      Object.keys(group).forEach((it) => (group[it] = false)),
    );

  return filters;
}

function fromCurrentSettings(tags: readonly Tag[]): ResultFilters {
  const filters = noFilters();

  filters.pb.no = true;
  filters.pb.yes = true;
  filters.tribe.no = true;
  filters.tribe.yes = true;

  filters.difficulty[getConfig.difficulty] = true;
  filters.mode[getConfig.mode] = true;
  if (getConfig.mode === "time") {
    if ([15, 30, 60, 120].includes(getConfig.time)) {
      const configTime = `${getConfig.time}` as keyof typeof filters.time;
      filters.time[configTime] = true;
    } else {
      filters.time.custom = true;
    }
  } else if (getConfig.mode === "words") {
    if ([10, 25, 50, 100, 200].includes(getConfig.words)) {
      const configWords = `${getConfig.words}` as keyof typeof filters.words;
      filters.words[configWords] = true;
    } else {
      filters.words.custom = true;
    }
  } else if (getConfig.mode === "quote") {
    const filterName: ResultFiltersGroupItem<"quoteLength">[] = [
      "short",
      "medium",
      "long",
      "thicc",
    ];
    filterName.forEach((ql, index) => {
      if (getConfig.quoteLength.includes(index as QuoteLength)) {
        filters.quoteLength[ql] = true;
      } else {
        filters.quoteLength[ql] = false;
      }
    });
  }
  if (getConfig.punctuation) {
    filters.punctuation.on = true;
  } else {
    filters.punctuation.off = true;
  }
  if (getConfig.numbers) {
    filters.numbers.on = true;
  } else {
    filters.numbers.off = true;
  }
  if (getConfig.mode === "quote" && /english.*/.test(getConfig.language)) {
    filters.language["english"] = true;
  } else {
    filters.language[getConfig.language] = true;
  }

  if (getConfig.funbox.length === 0) {
    filters.funbox["none"] = true;
  } else {
    for (const f of getConfig.funbox) {
      filters.funbox[f] = true;
    }
  }

  filters.tags["none"] = true;

  tags.forEach((tag) => {
    if (isTagActive(tag._id)) {
      filters.tags["none"] = false;
      filters.tags[tag._id] = true;
    }
  });

  filters.date.all = true;

  return filters;
}

function fromDefaultSettings(tags: readonly Tag[]): ResultFilters {
  const tagFilters: Record<string, boolean> = {};
  tagFilters["none"] = true;
  tags.forEach((tag) => {
    tagFilters[tag._id] = true;
  });
  return {
    ...defaultResultFilters,
    tags: tagFilters,
  };
}
