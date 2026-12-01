export type InsertInputType =
  | "insertText"
  | "insertCompositionText"
  | "insertFromComposition" // safari firing a deprecated input type - thanks apple!
  | "insertLineBreak";
export type DeleteInputType = "deleteWordBackward" | "deleteContentBackward";
