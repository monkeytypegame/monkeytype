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
