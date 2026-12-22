export function kebabToCamelCase(kebab: string): string {
  return kebab.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase());
}

export function sanitizeString(str: string | undefined): string | undefined {
  if (str === undefined || str === "") {
    return str;
  }

  return str
    .replace(/[\u0300-\u036F]/g, "")
    .trim()
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[^\S\r\n]{3,}/g, "  ");
}

// hoisted to module scope so isSpace doesn't allocate a Set on every call
// (it runs per keystroke via areCharactersVisuallyEqual)
const SPACE_CODE_POINTS = new Set([
  0x0020, // Regular space (spacebar)
  0x2002, // En space (Option+Space on Mac)
  0x2003, // Em space (Option+Shift+Space on Mac)
  0x2009, // Thin space (various input methods)
  0x3000, // Ideographic space (CJK input methods)
  0x00a0, // Non-breaking space (Alt+0160 on Windows, Option+Space on Mac)
  0x1680, // Ogham space mark (rare, but included for completeness)
  0x202f, // Narrow no-break space (various input methods)
  0xfeff, // Zero width no-break space (various input methods)
  0x2007, // Figure space (various input methods)
  0x2008, // Punctuation space (various input methods)
  0x2004, // Three-per-em space (various input methods)
  0x200a, // Hair space (various input methods)
  0x200b, // Zero width space (various input methods)
]);

/**
 * Checks if a character is a directly typable space character on a standard keyboard.
 * These are space characters that can be typed without special input methods or copy-pasting.
 * @param char The character to check.
 * @returns True if the character is a directly typable space, false otherwise.
 */
export function isSpace(char: string): boolean {
  if (char.length !== 1) return false;

  const codePoint = char.codePointAt(0);
  if (codePoint === undefined) return false;

  return SPACE_CODE_POINTS.has(codePoint);
}
