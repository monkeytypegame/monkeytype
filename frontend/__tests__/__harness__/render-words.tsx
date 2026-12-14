import { render } from "@solidjs/testing-library";

import { TestPageWords } from "../../src/ts/components/pages/test/TestPageWords";

/** Renders the test page's Words, returns its #words element. */
export function renderWords(): HTMLElement {
  const { container } = render(() => <TestPageWords />);
  return container.querySelector("#words") as HTMLElement;
}
