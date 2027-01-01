import { JSXElement } from "solid-js";

export function Json(props: { value: unknown }): JSXElement {
  return (
    <pre class="max-h-[70vh] overflow-auto rounded bg-sub-alt p-4 text-xs wrap-anywhere whitespace-pre-wrap">
      {typeof props.value === "string"
        ? props.value
        : JSON.stringify(props.value, null, 2)}
    </pre>
  );
}
