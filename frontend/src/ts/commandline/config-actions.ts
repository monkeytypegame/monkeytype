import * as ConfigSchemas from "@monkeytype/schemas/configs";
import * as TestLogic from "../test/test-logic";
import { setFontPreview } from "../states/font";

// side effects of config commands, kept out of config metadata because the
// modules they call import the config setters (a circular import otherwise).
// the test restarts: a change already restarts through the test settings
// effect (test-logic); these also restart when the value is unchanged, as
// picking the current option always did. When the value changed, the
// effect's restart is already running and this request is dropped.

export type CommandlineConfigActions<K extends keyof ConfigSchemas.Config> = {
  subgroup?: {
    afterExec?: (value: ConfigSchemas.Config[K]) => void;
    hover?: (value: ConfigSchemas.Config[K]) => void;
  };
  input?: {
    afterExec?: () => void;
    hover?: () => void;
  };
};

type CommandlineConfigActionsObject = {
  [K in keyof ConfigSchemas.Config]?: CommandlineConfigActions<K>;
};

const restart = (): void => {
  void TestLogic.restartTest();
};

export const commandlineConfigActions: CommandlineConfigActionsObject = {
  //test
  punctuation: {
    subgroup: { afterExec: restart },
  },
  numbers: {
    subgroup: { afterExec: restart },
  },
  words: {
    subgroup: { afterExec: restart },
    input: { afterExec: restart },
  },
  time: {
    subgroup: { afterExec: restart },
    input: { afterExec: restart },
  },
  mode: {
    subgroup: { afterExec: restart },
  },
  quoteLength: {
    subgroup: { afterExec: restart },
  },
  britishEnglish: {
    subgroup: { afterExec: restart },
  },
  //input
  lazyMode: {
    subgroup: { afterExec: restart },
  },
  layout: {
    subgroup: { afterExec: restart },
  },
  //caret
  paceCaret: {
    subgroup: { afterExec: restart },
    input: { afterExec: restart },
  },
  //appearance
  fontFamily: {
    subgroup: {
      hover: (name) => setFontPreview(name),
    },
  },
  keymapLayout: {
    subgroup: { afterExec: restart },
  },
};
