import { describe, it, expect } from "vitest";
import * as Strings from "../../src/ts/utils/strings";

describe("string utils", () => {
  describe("highlightMatches", () => {
    const shouldHighlight = [
      {
        description: "word at the beginning",
        text: "Start here.",
        matches: ["Start"],
        expected: '<span class="highlight">Start</span> here.',
      },
      {
        description: "word at the end",
        text: "reach the end",
        matches: ["end"],
        expected: 'reach the <span class="highlight">end</span>',
      },
      {
        description: "mutliple matches",
        text: "one two three",
        matches: ["one", "three"],
        expected:
          '<span class="highlight">one</span> two <span class="highlight">three</span>',
      },
      {
        description: "repeated matches",
        text: "one two two",
        matches: ["two"],
        expected:
          'one <span class="highlight">two</span> <span class="highlight">two</span>',
      },
      {
        description: "longest possible  match",
        text: "abc ab",
        matches: ["ab", "abc"],
        expected:
          '<span class="highlight">abc</span> <span class="highlight">ab</span>',
      },
      {
        description: "if wrapped in parenthesis",
        text: "(test)",
        matches: ["test"],
        expected: '(<span class="highlight">test</span>)',
      },
      {
        description: "if wrapped in commas",
        text: ",test,",
        matches: ["test"],
        expected: ',<span class="highlight">test</span>,',
      },
      {
        description: "if wrapped in underscores",
        text: "_test_",
        matches: ["test"],
        expected: '_<span class="highlight">test</span>_',
      },
      {
        description: "words in russian",
        text: "Привет, мир!",
        matches: ["Привет", "мир"],
        expected:
          '<span class="highlight">Привет</span>, <span class="highlight">мир</span>!',
      },
      {
        description: "words with chinese punctuation",
        text: "你好，世界！",
        matches: ["你好", "世界"],
        expected:
          '<span class="highlight">你好</span>，<span class="highlight">世界</span>！',
      },
      {
        description: "words with arabic punctuation",
        text: "؟مرحبا، بكم؛",
        matches: ["مرحبا", "بكم"],
        expected:
          '؟<span class="highlight">مرحبا</span>، <span class="highlight">بكم</span>؛',
      },
      {
        description: "standalone numbers",
        text: "My number is 1234.",
        matches: ["1234"],
        expected: 'My number is <span class="highlight">1234</span>.',
      },
    ];
    const shouldNotHighlight = [
      {
        description: "a match within a longer word",
        text: "together",
        matches: ["get"],
      },
      {
        description: "a match with leading letters",
        text: "welcome",
        matches: ["come"],
      },
      {
        description: "a match with trailing letters",
        text: "comets",
        matches: ["come"],
      },
      {
        description: "japanese matches within longer words",
        text: "こんにちは世界",
        matches: ["こんにちは"],
      },
      {
        description: "numbers within words",
        text: "abc1234def",
        matches: ["1234"],
      },
    ];
    const returnOriginal = [
      {
        description: "if matches is an empty array",
        text: "Nothing to match.",
        matches: [],
      },
      {
        description: "if matches has an empty string only",
        text: "Nothing to match.",
        matches: [""],
      },
      {
        description: "if no matches found in text",
        text: "Hello world.",
        matches: ["absent"],
      },
      {
        description: "if text is empty",
        text: "",
        matches: ["anything"],
      },
    ];
    it.each(shouldHighlight)(
      "should highlight $description",
      ({ text, matches, expected }) => {
        expect(Strings.highlightMatches(text, matches)).toBe(expected);
      },
    );
    it.each(shouldNotHighlight)(
      "should not highlight $description",
      ({ text, matches }) => {
        expect(Strings.highlightMatches(text, matches)).toBe(text);
      },
    );
    it.each(returnOriginal)(
      "should return original text $description",
      ({ text, matches }) => {
        expect(Strings.highlightMatches(text, matches)).toBe(text);
      },
    );
  });

  describe("splitIntoCharacters", () => {
    it("splits regular characters", () => {
      expect(Strings.splitIntoCharacters("abc")).toEqual(["a", "b", "c"]);
    });
    it("splits characters outside of the bmp", () => {
      expect(Strings.splitIntoCharacters("t𐑩e")).toEqual(["t", "𐑩", "e"]);
    });
  });
  describe("cleanTypographySymbols", () => {
    it.each([
      ["„Hallo“", '"Hallo"'],
      ["ἀπ᾽", "ἀπ'"],
      ["„one“ „two“ ᾽᾽", '"one" "two" \'\''],
      ["plain text, 123!", "plain text, 123!"],
    ])("converts %s to %s", (input, expected) => {
      expect(Strings.cleanTypographySymbols(input)).toBe(expected);
    });
  });

  describe("replaceControlCharacters", () => {
    it.each([
      // Basic tab conversions
      ["\\t", "\t", "single tab"],
      ["\\t\\t\\t", "\t\t\t", "multiple tabs"],
      ["hello\\tworld", "hello\tworld", "tab between words"],
      ["\\tstart", "\tstart", "tab at start"],
      ["end\\t", "end\t", "tab at end"],

      // Basic newline conversions
      ["\\n", " \n", "single newline with space prefix"],
      ["hello\\nworld", "hello \nworld", "newline between words with space"],
      ["\\nstart", " \nstart", "newline at start with space"],
      ["end\\n", "end \n", "newline at end with space"],

      // Complex newline handling (after first two regexes)
      ["a\\n", "a \n", "single char followed by newline gets space prefix"],
      ["hello\\n", "hello \n", "word followed by newline gets space prefix"],

      // Double-escaped sequences (should become single-escaped)
      ["\\\\t", "\\t", "double-escaped tab becomes single-escaped"],
      [
        "\\\\n",
        "\\ \n",
        "double-escaped newline becomes backslash + space + newline",
      ],
      ["\\\\t\\\\n", "\\t\\ \n", "multiple double-escaped sequences"],

      // Mixed scenarios
      [
        "\\t\\n\\\\t",
        "\t \n\\t",
        "mix of tab, newline, and double-escaped tab",
      ],
      [
        "hello\\tworld\\ntest\\\\t",
        "hello\tworld \ntest\\t",
        "complex mixed scenario",
      ],

      // Edge cases
      ["", "", "empty string"],
      ["no escapes", "no escapes", "string with no escape sequences"],
      ["\\", "\\", "single backslash"],
      ["\\x", "\\x", "backslash with non-control character"],

      // Escaped backslashes that don't precede control chars
      ["\\\\", "\\\\", "double backslash not followed by control char"],
      ["\\\\x", "\\\\x", "double backslash followed by non-control char"],
    ])(
      "should convert %s to %s (%s)",
      (input: string, expected: string, _description: string) => {
        expect(Strings.replaceControlCharacters(input)).toBe(expected);
      },
    );
  });

  describe("getWordDirection", () => {
    it.each([
      ["ltr", "hello", "Latin"],
      ["ltr", "world123", "Latin with numbers"],
      ["ltr", "test!", "Latin with punctuation"],
      ["ltr", "Здравствуй", "Cyrillic"],
      ["ltr", "Καλημέρα", "Greek"],
      ["ltr", "こんにちは", "Hiragana"],
      ["ltr", "你好", "Chinese"],
      ["ltr", "안녕하세요", "Korean"],
      ["ltr", "𝕳𝖊𝖑𝖑𝖔", "mathematical letters"],
      ["rtl", "مرحبا", "Arabic"],
      ["rtl", "שלום", "Hebrew"],
      ["rtl", "فارسی", "Persian"],
      ["rtl", "ܫܠܡܐ", "Syriac"],
      ["rtl", "ߒߞߏ", "N'Ko"],
      ["ltr", "hello مرحبا", "LTR first"],
      ["ltr", "test سلام!", "LTR first, with punctuation"],
      ["ltr", "hello؟", "Latin with Arabic punctuation"],
      ["rtl", "مرحبا hello", "RTL first"],
      ["rtl", "مرحبا123", "Arabic with numbers"],
      ["rtl", "123 שלום", "numbers before Hebrew"],
      ["rtl", "؟مرحبا؟", "Arabic inside Arabic punctuation"],
      ["rtl", "؟", "Arabic question mark, strong in Unicode"],
    ] as const)(
      "is %s for '%s' (%s)",
      (expected: Strings.Direction, word: string, _description: string) => {
        // the fallback only applies without a strong character or numeral
        expect(Strings.getWordDirection(word, "ltr")).toBe(expected);
        expect(Strings.getWordDirection(word, "rtl")).toBe(expected);
      },
    );

    it.each([
      ["0123456789", "digits"],
      ["٠١٢٣٤٥٦٧٨٩", "Arabic-Indic digits"],
      ["۱۲۳", "Persian digits"],
      ["١٢٣!", "digits with punctuation"],
    ])("numerals read left to right: '%s' (%s)", (word) => {
      expect(Strings.getWordDirection(word, "rtl")).toBe("ltr");
    });

    it.each([
      ["", "empty"],
      ["!!!", "punctuation"],
      ["،", "Arabic comma"],
      ["   ", "whitespace"],
      ["🌍🌎🌏", "emoji"],
      ["\n", "a newline"],
    ])("uses the fallback for '%s' (%s)", (word) => {
      expect(Strings.getWordDirection(word, "ltr")).toBe("ltr");
      expect(Strings.getWordDirection(word, "rtl")).toBe("rtl");
    });

    it("falls back to the given direction for no word, ltr by default", () => {
      expect(Strings.getWordDirection(undefined, "rtl")).toBe("rtl");
      expect(Strings.getWordDirection()).toBe("ltr");
    });
  });

  describe("reverseDirection", () => {
    it("swaps the direction", () => {
      expect(Strings.reverseDirection("ltr")).toBe("rtl");
      expect(Strings.reverseDirection("rtl")).toBe("ltr");
    });
  });

  describe("areCharactersVisuallyEqual", () => {
    it("should return true for identical characters", () => {
      expect(Strings.areCharactersVisuallyEqual("a", "a")).toBe(true);
      expect(Strings.areCharactersVisuallyEqual("!", "!")).toBe(true);
    });

    it("should return false for different characters", () => {
      expect(Strings.areCharactersVisuallyEqual("a", "b")).toBe(false);
      expect(Strings.areCharactersVisuallyEqual("!", "?")).toBe(false);
    });

    it("should return true for equivalent apostrophe variants", () => {
      expect(Strings.areCharactersVisuallyEqual("'", "'")).toBe(true);
      expect(Strings.areCharactersVisuallyEqual("'", "'")).toBe(true);
      expect(Strings.areCharactersVisuallyEqual("'", "ʼ")).toBe(true);
    });

    it("should return true for equivalent quote variants", () => {
      expect(Strings.areCharactersVisuallyEqual('"', '"')).toBe(true);
      expect(Strings.areCharactersVisuallyEqual('"', '"')).toBe(true);
      expect(Strings.areCharactersVisuallyEqual('"', "„")).toBe(true);
    });

    it("should return true for equivalent dash variants", () => {
      expect(Strings.areCharactersVisuallyEqual("-", "–")).toBe(true);
      expect(Strings.areCharactersVisuallyEqual("-", "—")).toBe(true);
      expect(Strings.areCharactersVisuallyEqual("–", "—")).toBe(true);
    });

    it("should return true for equivalent comma variants", () => {
      expect(Strings.areCharactersVisuallyEqual(",", "‚")).toBe(true);
    });

    it("should return false for characters from different equivalence groups", () => {
      expect(Strings.areCharactersVisuallyEqual("'", '"')).toBe(false);
      expect(Strings.areCharactersVisuallyEqual("-", "'")).toBe(false);
      expect(Strings.areCharactersVisuallyEqual(",", '"')).toBe(false);
    });

    it("should treat any Unicode space as equivalent to a regular space", () => {
      // IME-produced spaces must match the U+0020 stored as the word separator
      expect(Strings.areCharactersVisuallyEqual("　", " ")).toBe(true); // ideographic
      expect(Strings.areCharactersVisuallyEqual(" ", " ")).toBe(true); // nbsp
      expect(Strings.areCharactersVisuallyEqual(" ", " ")).toBe(true); // en space
      expect(Strings.areCharactersVisuallyEqual(" ", "a")).toBe(false);
      expect(Strings.areCharactersVisuallyEqual(" ", "\n")).toBe(false);
    });

    describe("should check russian specific equivalences", () => {
      it.each([
        {
          desc: "е and ё are equivalent",
          char1: "е",
          char2: "ё",
          expected: true,
        },
        {
          desc: "e and ё are equivalent",
          char1: "e",
          char2: "ё",
          expected: true,
        },
        {
          desc: "е and e are equivalent",
          char1: "е",
          char2: "e",
          expected: true,
        },
        {
          desc: "Е and Ё are equivalent",
          char1: "Е",
          char2: "Ё",
          expected: true,
        },
        {
          desc: "E and Ё are equivalent",
          char1: "E",
          char2: "Ё",
          expected: true,
        },
        {
          desc: "latin ë and ё are equivalent",
          char1: "ë",
          char2: "ё",
          expected: true,
        },
        {
          desc: "latin Ë and Ё are equivalent",
          char1: "Ë",
          char2: "Ё",
          expected: true,
        },
        {
          desc: "lowercase and uppercase are not equivalent",
          char1: "е",
          char2: "Ё",
          expected: false,
        },
        {
          desc: "non-equivalent characters return false",
          char1: "а",
          char2: "б",
          expected: false,
        },
        {
          desc: "non-equivalent characters return false (2)",
          char1: "a",
          char2: "б",
          expected: false,
        },
      ])("$desc", ({ char1, char2, expected }) => {
        expect(
          Strings.areCharactersVisuallyEqual(char1, char2, "russian"),
        ).toBe(expected);
      });
    });
  });
});
