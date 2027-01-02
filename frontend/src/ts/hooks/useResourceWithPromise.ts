import {
  Accessor,
  createEffect,
  createResource,
  createRoot,
  Resource,
} from "solid-js";

export function useResourceWithPromise<TSource, TData>(
  source: Accessor<TSource>,
  loader: (source: TSource) => Promise<TData>,
): [Resource<TData>, () => Promise<TData | undefined>] {
  const [resource] = createResource(source, loader);

  const waitForReady = async (): Promise<TData | undefined> =>
    new Promise((resolve, reject) => {
      createRoot((dispose) => {
        createEffect(() => {
          // A newer request can supersede an in-flight load. Keep waiting
          // until Solid settles the current resource.
          if (resource.state === "ready") {
            const value = resource();
            dispose();
            resolve(value);
          } else if (resource.state === "errored") {
            dispose();
            reject(new Error("failed to fetch resource"));
          }
        });
      });
    });

  return [resource, waitForReady];
}
