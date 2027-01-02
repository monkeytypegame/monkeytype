import { QueryClient, useQuery, UseQueryResult } from "@tanstack/solid-query";

import {
  showErrorNotification,
  showSuccessNotification,
} from "@frontend/states/notifications";
import { unwrap } from "./api";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false, staleTime: 10_000 },
  },
});

/** A query of one endpoint. The key starts with the endpoint's name. */
export function useLoad<T>(
  key: () => unknown[],
  queryFn: () => Promise<T>,
  enabled: () => boolean = () => true,
): UseQueryResult<T> {
  return useQuery(() => ({ queryKey: key(), queryFn, enabled: enabled() }));
}

/**
 * Sends a change, says how it went and reloads what it affects.
 * @returns whether it worked
 */
export async function run<T extends { status: number; body: unknown }>(
  request: Promise<T>,
  reload: unknown[][] = [],
): Promise<boolean> {
  try {
    const body = (await unwrap(request)) as { message: string };
    showSuccessNotification(body.message);
    return true;
  } catch (error) {
    showErrorNotification(
      error instanceof Error ? error.message : "Request failed",
      { durationMs: 8000 },
    );
    return false;
  } finally {
    // also if it failed, because it can fail halfway
    await Promise.all(
      reload.map(async (queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
  }
}
