import {
  createComputed,
  createRoot,
  createSignal,
  getOwner,
  JSXElement,
  on,
  onCleanup,
} from "solid-js";

/**
 * Renders its children in their own reactive scope, which `freeze` stops: the
 * DOM stays as it was, nothing in it updates or reacts to input any more (eg.
 * content fading out while the state it shows moves on).
 */
export function Freezable(props: {
  /** tracked: the first change freezes */
  freeze: () => void;
  children: JSXElement;
}): JSXElement {
  const [isFrozen, setIsFrozen] = createSignal(false);
  // the parent's owner for context lookups; the parent's cleanup disposes it
  const [content, dispose] = createRoot(
    (dispose) => [props.children, dispose] as const,
    getOwner(),
  );
  // a computed runs before render effects: queued DOM updates from the same
  // change are skipped once their scope is disposed
  createComputed(
    on(
      () => props.freeze(),
      () => {
        dispose();
        setIsFrozen(true);
      },
      { defer: true },
    ),
  );
  onCleanup(dispose);

  return (
    // a plain block: in a grid it's the item, as its content was
    <div inert={isFrozen()}>{content}</div>
  );
}
