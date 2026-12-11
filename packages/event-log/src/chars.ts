export type CharCounts = {
  allCorrect: number;
  correctWord: number;
  incorrect: number;
  extra: number;
  missed: number;
};

export function countChars(
  inputWord: string,
  targetWord: string,
  creditPartial: boolean,
  committed: boolean,
): CharCounts {
  let allCorrect = 0;
  let correctWord = 0;
  let incorrect = 0;
  let extra = 0;
  let missed = 0;

  const wordCorrect = inputWord === targetWord;
  const wordPartiallyCorrect = targetWord.startsWith(inputWord);

  for (let i = 0; i < Math.max(inputWord.length, targetWord.length); i++) {
    const inputChar = inputWord[i];
    const targetChar = targetWord[i];

    if (inputChar === targetChar) {
      // matching space on a wrong word: incorrect if it committed the word
      // (legacy parity), extra if it was a literal space (stopOnError=word)
      if (targetChar === " " && !wordCorrect) {
        if (committed && i === inputWord.length - 1) {
          incorrect += 1;
        } else {
          extra += 1;
        }
      } else {
        allCorrect += 1;
      }
      if (wordCorrect || (creditPartial && wordPartiallyCorrect)) {
        correctWord += 1;
      }
    } else if (inputChar === undefined) {
      //missed char
      if (!creditPartial) {
        missed += 1;
      }
    } else if (
      targetChar === undefined ||
      (targetChar === " " && inputChar !== " " && !inputWord.includes(" "))
    ) {
      //extra char (past target, or typed in place of word-ending space)
      extra += 1;
    } else {
      //incorrect char
      incorrect += 1;
    }
  }

  return {
    allCorrect,
    correctWord,
    incorrect,
    extra,
    missed,
  };
}
