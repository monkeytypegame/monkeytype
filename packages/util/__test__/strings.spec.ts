import { describe, expect, it } from "vitest";
import { isSpace, kebabToCamelCase, sanitizeString } from "../src/strings";

describe("strings", () => {
  describe("kebabToCamelCase", () => {
    it("should convert kebab case to camel case", () => {
      expect(kebabToCamelCase("hello-world")).toEqual("helloWorld");
      expect(kebabToCamelCase("helloWorld")).toEqual("helloWorld");
      expect(
        kebabToCamelCase("one-two-three-four-five-six-seven-eight-nine-ten"),
      ).toEqual("oneTwoThreeFourFiveSixSevenEightNineTen");
    });
  });

  describe("sanitizeString", () => {
    const testCases = [
      {
        input: "h̶̼͔̭͈̏́̀́͋͜ͅe̵̺̞̦̫̫͔̋́̅̅̃̀͝͝ļ̶̬̯͚͇̺͍̞̫̟͖͋̓͛̆̒̓͜ĺ̴̗̘͇̬̆͂͌̈͊͝͝ỡ̴̡̦̩̠̞̐̃͆̚͠͝",
        expected: "hello",
      },
      {
        input: "hello",
        expected: "hello",
      },
      {
        input: "hel   lo",
        expected: "hel  lo",
      },
      {
        input: "   hel   lo   ",
        expected: "hel  lo",
      },
      {
        input: "",
        expected: "",
      },
      {
        input: "   \n\n\n",
        expected: "",
      },
      {
        input: undefined,
        expected: undefined,
      },
      {
        input: "hello\r\n\r\nworld",
        expected: "hello\r\n\r\nworld",
      },
      {
        input: "hello\n\nworld",
        expected: "hello\n\nworld",
      },
      {
        input: "test   \r\n   test",
        expected: "test  \r\n  test",
      },
    ];

    it.each(testCases)(
      "sanitizeString with input '$input' expects '$expected'",
      ({ input, expected }) => {
        expect(sanitizeString(input)).toEqual(expected);
      },
    );
  });

  describe("isSpace", () => {
    it.each([
      // Should return true for directly typable spaces
      [" ", 0x0020, "regular space", true],
      ["\u2002", 0x2002, "en space", true],
      ["\u2003", 0x2003, "em space", true],
      ["\u2009", 0x2009, "thin space", true],
      ["　", 0x3000, "ideographic space", true],
      ["\u00A0", 0x00a0, "non-breaking space", true],
      ["\u2007", 0x2007, "figure space", true],
      ["\u2008", 0x2008, "punctuation space", true],
      ["\u200A", 0x200a, "hair space", true],
      ["​", 0x200b, "zero-width space", true],

      // Should return false for other characters
      ["\t", 0x0009, "tab", false],
      ["a", 0x0061, "letter a", false],
      ["A", 0x0041, "letter A", false],
      ["1", 0x0031, "digit 1", false],
      ["!", 0x0021, "exclamation mark", false],
      ["\n", 0x000a, "newline", false],
      ["\r", 0x000d, "carriage return", false],

      // Edge cases
      ["", null, "empty string", false],
      ["  ", null, "two spaces", false],
      ["ab", null, "two letters", false],
    ])(
      "should return %s for %s (U+%s - %s)",
      (
        char: string,
        expectedCodePoint: number | null,
        description: string,
        expected: boolean,
      ) => {
        if (expectedCodePoint !== null && char.length === 1) {
          expect(char.codePointAt(0)).toBe(expectedCodePoint);
        }
        expect(isSpace(char)).toBe(expected);
      },
    );
  });
});
