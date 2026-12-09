import { render } from "@solidjs/testing-library";

import {
  localWordsTest,
  localWordsTypist,
} from "../../src/ts/components/pages/test/local-words";
import { Words } from "../../src/ts/components/pages/test/Words";

/** Renders the local test's Words, returns its words element. */
export function renderWords(): HTMLElement {
  const { container } = render(() => (
    <Words test={localWordsTest} typist={localWordsTypist} />
  ));
  return container.querySelector('[data-ui-element="words"]') as HTMLElement;
}
