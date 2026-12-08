import { Config, ConfigKey } from "@monkeytype/schemas/configs";
import { Validation } from "../types/validation";
import { FaObject } from "../types/font-awesome";

// this file is needed becauase otherwise it would produce a circular dependency

export type CommandExecOptions<T> = {
  input?: T;
};

export type Command = {
  id: string;
  display: string;
  /** display of the parent command, only set for commands built into the single list */
  singleListParentDisplay?: string;
  singleListDisplayNoIcon?: string;
  subgroup?: CommandsSubgroup;
  found?: boolean;
  fa?: FaObject;
  sticky?: boolean;
  alias?: string;
  input?: boolean;
  visible?: boolean;
  minimumSearchQuery?: string;
  opensModal?: boolean;
  defaultValue?: () => string;
  configKey?: keyof Config;
  configValue?: Config[keyof Config];
  configValueMode?: "include";
  exec?: (options: CommandExecOptions<string>) => void;
  hover?: () => void;
  available?: () => boolean | Promise<boolean>;
  active?: () => boolean;
  shouldFocusTestUI?: boolean;
  customData?: Record<string, string | boolean>;
};

export type CommandWithValidation<T> = (T extends string
  ? Command
  : Omit<Command, "exec"> & {
      inputValueConvert: (val: string) => T;
      exec?: (options: CommandExecOptions<T>) => void;
    }) & {
  /**
   * Validate the input value and indicate the validation result
   * If the schema is defined it is always checked first.
   * Only if the schema validaton is passed or missing the `isValid` method is called.
   */
  validation: Validation<T>;
};

export type CommandsSubgroup = {
  title: string;
  configKey?: keyof Config;
  list: Command[];
  beforeList?: () => void;
};

export type CommandlineSubgroupKey = ConfigKey | CommandlineListKey;
export type CommandlineListKey =
  | "mode"
  | "time"
  | "words"
  | "quoteLength"
  | "punctuation"
  | "numbers"
  | "themes"
  | "loadChallenge"
  | "minBurst"
  | "funbox"
  | "tags"
  | "ads";

export function withValidation<T>(command: CommandWithValidation<T>): Command {
  return command as unknown as Command;
}
