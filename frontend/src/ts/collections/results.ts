import {
  Result,
  ResultMinified,
  XpBreakdown,
} from "@monkeytype/schemas/results";
import { FunboxName } from "@monkeytype/schemas/configs";
import { Language } from "@monkeytype/schemas/languages";
import { Difficulty, Mode, Mode2 } from "@monkeytype/schemas/shared";
import { ResultFilters } from "@monkeytype/schemas/users";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import {
  avg,
  BTreeIndex,
  count,
  createCollection,
  createOptimisticAction,
  eq,
  gte,
  inArray,
  length,
  max,
  not,
  or,
  Query,
  queryOnce,
  sum,
  useLiveQuery,
} from "@tanstack/solid-db";
import { queryOptions } from "@tanstack/solid-query";
import { Accessor, createMemo, createRoot, createSignal } from "solid-js";
import Ape from "../ape";
import { createEffectOn } from "../hooks/effects";
import { queryClient } from "../queries";
import { baseKey } from "../queries/utils/keys";
import { isAuthenticated } from "../auth/state";
import {
  areTagsLoaded,
  getActiveTags,
  getTags,
  reconcileLocalTagPB,
  saveLocalTagPB,
} from "../queries/tags";
import {
  blockingDownloadOptions,
  isDownloaded,
  waitForDownload,
} from "./utils/blocking-download";
import { getConfig } from "../config/store";
import { getMode2 } from "../utils/misc";
import { keepForever } from "./utils/misc";
import { getCurrentQuote } from "../states/test";
import { addXp, getUserData, recordResult, setStreak } from "../queries/user";
import { incrementTestActivity } from "../states/test-activity";
import { removeLanguageSize } from "../utils/strings";

export type NormalizedLocalResult<M extends Mode> = Omit<
  Result<M>,
  | "bailedOut"
  | "blindMode"
  | "lazyMode"
  | "difficulty"
  | "funbox"
  | "language"
  | "numbers"
  | "punctuation"
  | "quoteLength"
  | "restartCount"
  | "incompleteTestSeconds"
  | "afkDuration"
  | "tags"
> & {
  bailedOut: boolean;
  blindMode: boolean;
  lazyMode: boolean;
  difficulty: Difficulty;
  funbox: FunboxName[];
  language: Language;
  numbers: boolean;
  punctuation: boolean;
  quoteLength: number;
  restartCount: number;
  incompleteTestSeconds: number;
  afkDuration: number;
  tags: string[];
  //calculated values
  words: number;
  timeTyping: number;
  dayTimestamp: number;
};

// set from the first results fetch and on each save
const [getLastResult, setLastResult] = createSignal<
  NormalizedLocalResult<Mode> | undefined
>(undefined);
/** The user's latest saved result. */
export { getLastResult };

export type ResultsQueryState = {
  difficulty: NormalizedLocalResult<Mode>["difficulty"][];
  pb: NormalizedLocalResult<Mode>["isPb"][];
  mode: NormalizedLocalResult<Mode>["mode"][];
  words: ("10" | "25" | "50" | "100" | "custom")[];
  time: ("15" | "30" | "60" | "120" | "custom")[];
  punctuation: NormalizedLocalResult<Mode>["punctuation"][];
  numbers: NormalizedLocalResult<Mode>["numbers"][];
  timestamp: NormalizedLocalResult<Mode>["timestamp"];
  quoteLength: NormalizedLocalResult<Mode>["quoteLength"][];
  tags: NormalizedLocalResult<Mode>["tags"];
  funbox: NormalizedLocalResult<Mode>["funbox"];
  language: NormalizedLocalResult<Mode>["language"][];
};

const queryKeys = {
  root: () => [...baseKey("results", { isUserSpecific: true })],
  fullResult: (_id: string) => [...queryKeys.root(), _id],
};

export type ResultStats = {
  words: number;
  restarted: number;
  completed: number;
  maxWpm: number;
  avgWpm: number;
  maxRaw: number;
  avgRaw: number;
  maxAcc: number;
  avgAcc: number;
  maxConsistency: number;
  avgConsistency: number;
  timeTyping: number;
  dayTimestamp?: number;
};

/**
 * get aggregated statistics for the current result selection
 * @param queryState
 * @param options
 * @returns
 */
// oxlint-disable-next-line typescript/explicit-function-return-type
export function useResultStatsLiveQuery(
  queryState: Accessor<ResultsQueryState | undefined>,
  options?: { lastTen?: true } | { groupByDay?: true },
) {
  return useLiveQuery((q) => {
    if (!isAuthenticated()) return undefined;
    const state = queryState();
    if (state === undefined) return undefined;

    const isLastTen =
      options !== undefined && "lastTen" in options && options.lastTen;
    const isGroupByDay =
      options !== undefined && "groupByDay" in options && options.groupByDay;

    let query = isLastTen
      ? //for lastTen we need a sub-query to apply the sort+limit first and then run the aggregations
        q.from({
          r: q
            .from({ r: buildResultsQuery(state) })
            .orderBy(({ r }) => r.timestamp, "desc")
            .limit(10),
        })
      : q.from({ r: buildResultsQuery(state) });

    if (isGroupByDay) {
      query = query.groupBy(({ r }) => r.dayTimestamp);
    }

    return query.select(({ r }) => ({
      dayTimestamp: isGroupByDay ? r.dayTimestamp : undefined,
      words: sum(r.words),
      completed: count(r._id),
      restarted: sum(r.restartCount),
      timeTyping: sum(r.timeTyping),
      maxWpm: max(r.wpm),
      avgWpm: avg(r.wpm),
      maxRaw: max(r.rawWpm),
      avgRaw: avg(r.rawWpm),
      maxAcc: max(r.acc),
      avgAcc: avg(r.acc),
      maxConsistency: max(r.consistency),
      avgConsistency: avg(r.consistency),
    }));
  });
}

// oxlint-disable-next-line typescript/explicit-function-return-type
export async function getResultsQueryOnce(options: {
  queryState: Accessor<ResultsQueryState | undefined>;
  sorting: Accessor<{
    field: keyof NormalizedLocalResult<Mode>;
    direction: "asc" | "desc";
  }>;
}) {
  const state = options.queryState();
  if (!state) return undefined;

  const sorting = options.sorting();

  return queryOnce((q) =>
    q
      .from({ r: buildResultsQuery(state) })
      .orderBy(({ r }) => r[sorting.field], sorting.direction),
  );
}

/**
 * get list of NormalizedLocalResult for the current result selection
 * @param queryState
 * @returns
 */
// oxlint-disable-next-line typescript/explicit-function-return-type
export function useResultsLiveQuery(options: {
  queryState: Accessor<ResultsQueryState | undefined>;
  sorting: Accessor<{
    field: keyof NormalizedLocalResult<Mode>;
    direction: "asc" | "desc";
  }>;
  limit: Accessor<number>;
}) {
  return useLiveQuery((q) => {
    if (!isAuthenticated()) return undefined;
    const state = options.queryState();
    const sorting = options.sorting();
    const limit = options.limit();
    if (state === undefined) return undefined;

    return q
      .from({ r: buildResultsQuery(state) })
      .orderBy(({ r }) => r[sorting.field], sorting.direction)
      .limit(limit);
  });
}

function normalizeResult(
  result: ResultMinified | NormalizedLocalResult<Mode>,
  knownTagIds?: Set<string>,
): NormalizedLocalResult<Mode> {
  const resultDate = new Date(result.timestamp);
  resultDate.setSeconds(0);
  resultDate.setMinutes(0);
  resultDate.setHours(0);
  resultDate.setMilliseconds(0);

  //results strip default values, add them back
  result.bailedOut ??= false;
  result.blindMode ??= false;
  result.lazyMode ??= false;
  result.difficulty ??= "normal";
  result.funbox ??= [];
  result.language ??= "english";
  result.numbers ??= false;
  result.punctuation ??= false;
  result.quoteLength ??= -1;
  result.restartCount ??= 0;
  result.incompleteTestSeconds ??= 0;
  result.afkDuration ??= 0;

  result.tags ??= [];
  if (knownTagIds !== undefined) {
    result.tags = result.tags.filter((tagId) => knownTagIds.has(tagId));
  }
  result.isPb ??= false;
  return {
    ...result,
    timeTyping: calcTimeTyping(result),
    words: Math.round((result.wpm / 60) * result.testDuration),
    dayTimestamp: resultDate.getTime(),
  } as NormalizedLocalResult<Mode>;
}

const resultsCollection = createCollection({
  ...queryCollectionOptions({
    ...keepForever,
    ...blockingDownloadOptions,
    staleTime: Infinity,
    queryKey: queryKeys.root(),
    enabled: isAuthenticated,
    queryFn: async () => {
      // drops deleted tags from the results; skipped until the tags are
      // loaded, rather than dropping every tag
      const knownTagIds = areTagsLoaded()
        ? new Set(getTags().map((it) => it._id))
        : undefined;
      //const options = parseLoadSubsetOptions(ctx.meta?.loadSubsetOptions);

      const response = await Ape.results.get({
        //query: { limit: options.limit },
      });

      if (response.status !== 200) {
        throw new Error(`Error fetching results:${response.body.message}`);
      }

      const results = response.body.data.map((result) =>
        normalizeResult(result, knownTagIds),
      );

      if (getLastResult() === undefined && results.length > 0) {
        const lastResult = results.reduce((acc, cur) =>
          acc === undefined || acc.timestamp < cur.timestamp ? cur : acc,
        );
        setLastResult(lastResult);
      }
      return results;
    },
    queryClient,
    getKey: (it) => it._id,
  }),
  ...keepForever,
});

resultsCollection.createIndex((row) => row.timestamp, {
  indexType: BTreeIndex,
});

type ActionType = {
  updateTags: {
    resultId: string;
    currentTagIds: string[];
    newTagIds: string[];
    //TODO: remove when result page  is migrated to solidjs
    afterUpdate?: (params: { tagPbs: string[] }) => void;
  };
  updateTagsBatch: {
    resultIds: string[];
    addTagIds: string[];
    removeTagIds: string[];
  };
  insertLocalResult: {
    result: NormalizedLocalResult<Mode>;
  };
  deleteLocalTag: {
    tagId: string;
  };
};

const actions = {
  updateTags: createOptimisticAction<ActionType["updateTags"]>({
    onMutate: ({ resultId, newTagIds }) => {
      resultsCollection.update(resultId, (result) => {
        result.tags = newTagIds;
      });
    },
    mutationFn: async ({ resultId, currentTagIds, newTagIds, afterUpdate }) => {
      const response = await Ape.results.updateTags({
        body: { resultId, tagIds: newTagIds },
      });
      if (response.status !== 200) {
        throw new Error(
          `Failed to update result tag: ${response.body.message}`,
        );
      }
      const results = getResults();
      const result = results.find((it) => it._id === resultId);

      if (result === undefined) {
        throw new Error(`Cannot find result with id ${resultId}`);
      }

      const tagsToUpdate = [
        ...currentTagIds.filter((tag) => !newTagIds.includes(tag)),
        ...newTagIds.filter((tag) => !currentTagIds.includes(tag)),
      ];
      tagsToUpdate.forEach((tag) => {
        reconcileLocalTagPB(
          tag,
          result.mode,
          result.mode2,
          result.punctuation,
          result.numbers,
          result.language,
          result.difficulty,
          result.lazyMode,
          results,
        );
      });

      await resultsCollection.utils.writeUpdate({
        _id: resultId,
        tags: newTagIds,
      });

      afterUpdate?.({ tagPbs: response.body.data.tagPbs });
    },
  }),
  updateTagsBatch: createOptimisticAction<ActionType["updateTagsBatch"]>({
    onMutate: ({ resultIds, addTagIds, removeTagIds }) => {
      for (const resultId of resultIds) {
        resultsCollection.update(resultId, (result) => {
          result.tags = applyTagChanges(result.tags, addTagIds, removeTagIds);
        });
      }
    },
    mutationFn: async ({ resultIds, addTagIds, removeTagIds }) => {
      const response = await Ape.results.updateTagsBatch({
        body: { resultIds, addTagIds, removeTagIds },
      });
      if (response.status !== 200) {
        throw new Error(
          `Failed to update result tags: ${response.body.message}`,
        );
      }

      const results = getResults();
      const ids = new Set(resultIds);
      const updated = results.filter((it) => ids.has(it._id));

      // reconcile each changed tag once per distinct pb category
      const categories = new Map<string, NormalizedLocalResult<Mode>>();
      for (const result of updated) {
        categories.set(
          [
            result.mode,
            result.mode2,
            result.punctuation,
            result.numbers,
            result.language,
            result.difficulty,
            result.lazyMode,
          ].join("|"),
          result,
        );
      }
      for (const tag of [...addTagIds, ...removeTagIds]) {
        for (const result of categories.values()) {
          reconcileLocalTagPB(
            tag,
            result.mode,
            result.mode2,
            result.punctuation,
            result.numbers,
            result.language,
            result.difficulty,
            result.lazyMode,
            results,
          );
        }
      }

      for (const result of updated) {
        await resultsCollection.utils.writeUpdate({
          _id: result._id,
          tags: applyTagChanges(result.tags, addTagIds, removeTagIds),
        });
      }
    },
  }),
  insertLocalResult: createOptimisticAction<ActionType["insertLocalResult"]>({
    onMutate: ({ result }) => {
      void resultsCollection.utils.writeInsert(normalizeResult(result));
    },
    mutationFn: async () => {
      //we don't sync the changes back to the backend here, it is done already
      return;
    },
  }),
  deleteLocalTag: createOptimisticAction<ActionType["deleteLocalTag"]>({
    onMutate: ({ tagId }) => {
      for (const result of [...resultsCollection.values()].filter((it) =>
        it.tags.includes(tagId),
      )) {
        void resultsCollection.utils.writeUpdate({
          ...result,
          tags: result.tags.filter((it) => it !== tagId),
        });
      }
    },
    mutationFn: async () => {
      //we do not sync the changes back to the backend
      return;
    },
  }),
};
// --- Public API ---
export async function updateTags(
  params: ActionType["updateTags"],
): Promise<void> {
  if (!resultsCollection.isReady()) {
    // if its not ready yet, send the api request to update the tags
    const response = await Ape.results.updateTags({
      body: { resultId: params.resultId, tagIds: params.newTagIds },
    });

    if (response.status !== 200) {
      throw new Error(`Failed to update result tag: ${response.body.message}`);
    }

    const result = getLastResult();

    if (result === undefined) {
      throw new Error(`Cannot find result with id ${params.resultId}`);
    }

    if (result._id !== params.resultId) {
      throw new Error(
        `Last result id ${result._id} does not match updated result id ${params.resultId}. Call the devs and tell them to fix their ugly code`,
      );
    }

    response.body.data.tagPbs.forEach((tag) => {
      saveLocalTagPB(
        tag,
        result.mode,
        result.mode2,
        result.punctuation,
        result.numbers,
        result.language,
        result.difficulty,
        result.lazyMode,
        result.wpm,
        result.acc,
        result.rawWpm,
        result.consistency,
      );
    });

    params.afterUpdate?.({ tagPbs: response.body.data.tagPbs });
    return;
  }

  const transaction = actions.updateTags(params);
  await transaction.when("settled");
}

/**
 * Adds and removes tags on several results at once, keeping their other tags.
 * Only for the account page: the results collection must be loaded.
 */
export async function updateTagsBatch(
  params: ActionType["updateTagsBatch"],
): Promise<void> {
  if (!resultsCollection.isReady()) {
    throw new Error("Results are not loaded yet");
  }
  const transaction = actions.updateTagsBatch(params);
  await transaction.when("settled");
}

function applyTagChanges(
  tags: string[],
  addTagIds: string[],
  removeTagIds: string[],
): string[] {
  const kept = tags.filter((tag) => !removeTagIds.includes(tag));
  return [...kept, ...addTagIds.filter((tag) => !kept.includes(tag))];
}

export async function insertLocalResult(
  params: ActionType["insertLocalResult"],
): Promise<void> {
  if (!resultsCollection.isReady()) {
    //not loaded yet, don't need to insert
    return;
  }
  const transaction = actions.insertLocalResult(params);
  await transaction.when("settled");
}

export type SaveLocalResultData = {
  xp?: number;
  xpBreakdown?: XpBreakdown;
  streak?: number;
  result?: NormalizedLocalResult<Mode>;
  isPb?: boolean;
};

/** Saves a finished test locally: the results list, last result and user. */
export function saveLocalResult(data: SaveLocalResultData): void {
  if (getUserData() === undefined) return;

  if (data.result !== undefined) {
    void insertLocalResult({ result: data.result });
    setLastResult(data.result);
    recordResult(data.result, { isPb: data.isPb ?? false });
    incrementTestActivity(data.result.timestamp);
  }

  if (data.streak !== undefined) setStreak(data.streak);
  if (data.xp !== undefined) addXp(data.xp, data.xpBreakdown);
}

export async function deleteLocalTag(
  params: ActionType["deleteLocalTag"],
): Promise<void> {
  if (!resultsCollection.isReady()) {
    //not loaded yet, don't need to update
    return;
  }
  const transaction = actions.deleteLocalTag(params);
  await transaction.when("settled");
}

// oxlint-disable-next-line typescript/explicit-function-return-type
export function buildResultsQuery(state: ResultsQueryState) {
  const applyMode2Filter = <T extends "time" | "words">(
    key: T,
    filter: ResultsQueryState[T],
    nonCustomValues: string[],
  ): void => {
    if (filter.length === 5) return;
    const isCustom = filter.includes("custom");
    const selected = filter.filter((it) => it !== "custom");
    query = query.where(({ r }) =>
      or(
        //results not matching the mode pass
        not(eq(r.mode, key)),

        //mode2 is matching one of the  selected mode2
        inArray(r.mode2, selected),
        //or if custom selected are not matching any non-custom value
        isCustom ? not(inArray(r.mode2, nonCustomValues)) : false,
      ),
    );
  };

  let query = new Query()
    .from({ r: resultsCollection })
    .where(({ r }) => gte(r.timestamp, state.timestamp))
    .where(({ r }) => inArray(r.difficulty, state.difficulty))
    .where(({ r }) => inArray(r.isPb, state.pb))
    .where(({ r }) => inArray(r.mode, state.mode))
    .where(({ r }) => inArray(r.punctuation, state.punctuation))
    .where(({ r }) => inArray(r.numbers, state.numbers))
    .where(({ r }) => inArray(r.quoteLength, state.quoteLength))
    .where(({ r }) => inArray(r.language, state.language))
    .where(({ r }) =>
      or(
        false,
        false,
        ...state.tags.map((tag) =>
          tag === "none" ? eq(length(r.tags), 0) : inArray(tag, r.tags),
        ),
      ),
    )
    .where(({ r }) =>
      or(
        false,
        false,
        ...state.funbox.map((fb) =>
          (fb as string) === "none"
            ? eq(length(r.funbox), 0)
            : inArray(fb, r.funbox),
        ),
      ),
    );
  applyMode2Filter("time", state.time, ["15", "30", "60", "120"]);
  applyMode2Filter("words", state.words, ["10", "25", "50", "100"]);

  return query;
}

export function createResultsQueryState(
  filters: ResultFilters,
): ResultsQueryState {
  return {
    difficulty: valueFilter(filters.difficulty),
    pb: boolFilter(filters.pb),
    mode: valueFilter(filters.mode),
    words: valueFilter(filters.words),
    time: valueFilter(filters.time),
    punctuation: boolFilter(filters.punctuation),
    numbers: boolFilter(filters.numbers),
    timestamp: timestampFilter(filters.date),
    quoteLength: [
      ...valueFilter(filters.quoteLength, {
        short: 0,
        medium: 1,
        long: 2,
        thicc: 3,
      }),
      -1, // fallback value for results without quoteLength, set in the collection
    ],
    tags: valueFilter(filters.tags),
    funbox: valueFilter(filters.funbox),
    language: valueFilter(filters.language),
  };
}

function valueFilter<T extends string, U = T>(
  val: Partial<Record<T, boolean>>,
  mapping?: Record<T, U>,
): U[] {
  return Object.entries(val)
    .filter(([_, v]) => v === true)
    .map(([k]) => k as T)
    .map((it) => (mapping ? mapping[it] : (it as unknown as U)));
}

function boolFilter(
  val: Record<"on" | "off", boolean> | Record<"yes" | "no", boolean>,
): boolean[] {
  return Object.entries(val)
    .filter(([_, v]) => v)
    .map(([k]) => k === "on" || k === "yes");
}

function timestampFilter(val: ResultFilters["date"]): number {
  const seconds =
    valueFilter(val, {
      all: 0,
      last_day: 24 * 60 * 60,
      last_week: 7 * 24 * 60 * 60,
      last_month: 30 * 24 * 60 * 60,
      last_3months: 90 * 24 * 60 * 60,
    })[0] ?? 0;

  if (seconds === 0) return 0;
  return Math.floor(Date.now() - seconds * 1000);
}

function calcTimeTyping(result: ResultMinified): number {
  let tt = 0;
  if (
    result.testDuration === undefined &&
    result.mode2 !== "custom" &&
    result.mode2 !== "zen"
  ) {
    //test finished before testDuration field was introduced - estimate
    if (result.mode === "time") {
      tt = parseInt(result.mode2);
    } else if (result.mode === "words") {
      tt = (parseInt(result.mode2) / result.wpm) * 60;
    }
  } else {
    tt = parseFloat(result.testDuration as unknown as string); //legacy results could have a string here
  }
  if (result.incompleteTestSeconds !== undefined) {
    tt += result.incompleteTestSeconds;
  } else if (result.restartCount !== undefined && result.restartCount > 0) {
    tt += (tt / 4) * result.restartCount;
  }
  return tt;
}

// oxlint-disable-next-line typescript/explicit-function-return-type
export const getSingleResultQueryOptions = (_id: string) =>
  queryOptions({
    queryKey: queryKeys.fullResult(_id),
    queryFn: async () => {
      const response = await Ape.results.getById({ params: { resultId: _id } });

      if (response.status !== 200) {
        throw new Error(`Failed to load result: ${response.body.message}`);
      }
      return response.body.data;
    },
    staleTime: Infinity,
  });

export type CurrentSettingsFilter = {
  mode: Mode;
  mode2: Mode2<Mode>;
  punctuation: boolean;
  numbers: boolean;
  language: string;
  difficulty: Difficulty;
  lazyMode: boolean;
};

// oxlint-disable-next-line typescript/explicit-function-return-type
export function useUserAverage10LiveQuery(options: {
  isEnabled: Accessor<boolean>;
}) {
  const settingsFilter = createMemo(() => {
    const language =
      getConfig.mode === "quote"
        ? removeLanguageSize(getConfig.language)
        : getConfig.language;

    return {
      ...getConfig,
      mode2: getMode2(getConfig, getCurrentQuote()),
      language,
    };
  });

  const average = useLiveQuery((q) => {
    //disable query
    if (!isAuthenticated()) return undefined;
    if (!options.isEnabled()) return undefined;

    return q
      .from({
        //we use sub-query to filter first and then aggregate
        last10: buildSettingsResultsQuery(settingsFilter(), {
          tagIds: getActiveTags().map((it) => it._id),
        })
          .orderBy(({ r }) => r.timestamp, "desc")
          .limit(10),
      })
      .select(({ last10 }) => ({ wpm: avg(last10.wpm), acc: avg(last10.acc) }))
      .findOne();
  });

  //a single-result live query represents its empty state as an empty array
  return createMemo(() => {
    const row = average();
    if (row === undefined || Array.isArray(row)) return undefined;
    return row;
  });
}

export async function getUserAverage10Once(
  options: CurrentSettingsFilter,
): Promise<{ wpm: number; acc: number }> {
  //exit early if there is no user. Don't init the result collection
  if (!isAuthenticated()) return { wpm: 0, acc: 0 };
  const tagIds = getActiveTags().map((it) => it._id);

  const result = await queryOnce((q) =>
    q
      .from({
        //we use sub-query to filter first and then aggregate
        last10: buildSettingsResultsQuery(options, { tagIds })
          .orderBy(({ r }) => r.timestamp, "desc")
          .limit(10),
      })
      .select(({ last10 }) => ({ wpm: avg(last10.wpm), acc: avg(last10.acc) }))
      .findOne(),
  );

  return result ?? { wpm: 0, acc: 0 };
}

export async function getUserDailyBestOnce(
  options: CurrentSettingsFilter,
): Promise<{ wpm: number; acc: number }> {
  //exit early if there is no user. Don't init the result collection
  if (!isAuthenticated()) return { wpm: 0, acc: 0 };
  const tagIds = getActiveTags().map((it) => it._id);

  const result = await queryOnce(() =>
    buildSettingsResultsQuery(options, { tagIds })
      .where(({ r }) => gte(r.timestamp, Date.now() - 24 * 60 * 60 * 1000))
      .orderBy(({ r }) => r.wpm, "desc")
      .limit(1)
      .findOne(),
  );

  return result ?? { wpm: 0, acc: 0 };
}

// oxlint-disable-next-line typescript/explicit-function-return-type
function buildSettingsResultsQuery(
  filter: CurrentSettingsFilter,
  options?: { tagIds?: string[] },
) {
  const tagIds = options?.tagIds;

  let query = new Query()
    .from({ r: resultsCollection })
    .where(({ r }) => eq(r.mode, filter.mode))
    .where(({ r }) => eq(r.mode2, filter.mode2))
    .where(({ r }) => eq(r.punctuation, filter.punctuation))
    .where(({ r }) => eq(r.numbers, filter.numbers))
    .where(({ r }) => eq(r.language, filter.language))
    .where(({ r }) => eq(r.difficulty, filter.difficulty))
    .where(({ r }) => eq(r.lazyMode, filter.lazyMode));

  if (tagIds !== undefined) {
    query = query.where(({ r }) =>
      or(
        false,
        tagIds.length === 0,
        ...tagIds.map((it) => inArray(it, r.tags)),
      ),
    );
  }

  return query;
}

/** Whether the results downloaded (a failed download isn't ready). */
export function isResultsReady(): boolean {
  return isDownloaded(resultsCollection);
}

/** Waits for the results download, throws if it failed (retries a failed one). */
export async function waitForResultsReady(): Promise<void> {
  await waitForDownload(resultsCollection);
}

/**
 *
 */
createRoot(() =>
  createEffectOn(isAuthenticated, (hasUser) => {
    if (hasUser) {
      void resultsCollection.utils.refetch();
    } else {
      setLastResult(undefined);
    }
  }),
);

function getResults(): NormalizedLocalResult<Mode>[] {
  return [...resultsCollection.values()];
}

/**
 * Seconds typed in results since `since` (a timestamp): incomplete tests
 * included, afk time excluded.
 */
export async function getSecondsTypedSinceOnce(since: number): Promise<number> {
  if (!isAuthenticated()) return 0;
  const results = await queryOnce((q) =>
    q
      .from({ r: resultsCollection })
      .where(({ r }) => gte(r.timestamp, since))
      .select(({ r }) => ({
        testDuration: sum(r.testDuration),
        incompleteTestSeconds: sum(r.incompleteTestSeconds),
        afkDuration: sum(r.afkDuration),
      })),
  );
  // no results today: no row
  const totals = results[0];
  if (totals === undefined) return 0;
  return (
    totals.testDuration + totals.incompleteTestSeconds - totals.afkDuration
  );
}

export const __testing = {
  getResults,
};
