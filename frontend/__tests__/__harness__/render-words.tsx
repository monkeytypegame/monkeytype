import { render } from "@solidjs/testing-library";

import { TestPageWords } from "../../src/ts/components/pages/test/TestPageWords";

/** Renders the test page's Words in its wrapper, returns its #words element. */
export function renderWords(): HTMLElement {
  let wordsWrapper: HTMLDivElement | undefined;
  const { container } = render(() => (
    <div ref={(el) => (wordsWrapper = el)}>
      <TestPageWords wordsWrapperRef={() => wordsWrapper} />
    </div>
  ));
  return container.querySelector("#words") as HTMLElement;
}
