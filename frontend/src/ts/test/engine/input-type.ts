import { z } from "zod";

export const InsertInputTypeSchema = z.enum([
  "insertText",
  "insertCompositionText",
  "insertFromComposition", // safari firing a deprecated input type - thanks apple!
  "insertLineBreak",
]);
export type InsertInputType = z.infer<typeof InsertInputTypeSchema>;

export const DeleteInputTypeSchema = z.enum([
  "deleteWordBackward",
  "deleteContentBackward",
]);
export type DeleteInputType = z.infer<typeof DeleteInputTypeSchema>;

type SupportedInputType = InsertInputType | DeleteInputType;
const SUPPORTED_INPUT_TYPES: Set<SupportedInputType> = new Set([
  "insertText",
  "insertCompositionText",
  "insertFromComposition",
  "insertLineBreak",
  "deleteWordBackward",
  "deleteContentBackward",
]);

export function isSupportedInputType(
  inputType: string,
): inputType is SupportedInputType {
  return SUPPORTED_INPUT_TYPES.has(inputType as SupportedInputType);
}
