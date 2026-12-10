// Aurral's rule for matching a search to a name (its server's searchText.ts),
// so a list filtered on the phone finds what the server's search would.

const UNDECOMPOSED_LETTERS: Record<string, string> = {
  ø: "o",
  Ø: "O",
  æ: "ae",
  Æ: "AE",
  œ: "oe",
  Œ: "OE",
  đ: "d",
  Đ: "D",
  ð: "d",
  Ð: "D",
  ł: "l",
  Ł: "L",
  þ: "th",
  Þ: "TH",
  ß: "ss",
  ẞ: "SS",
};

// Only Latin letters lose their marks. Other scripts, such as Devanagari's
// vowel signs, need them to spell the word.
function foldDiacritics(value: string) {
  return value
    .normalize("NFD")
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .normalize("NFC")
    .replace(
      /[øØæÆœŒđĐðÐłŁþÞßẞ]/g,
      (letter) => UNDECOMPOSED_LETTERS[letter] ?? letter,
    );
}

function searchWords(value: string) {
  return foldDiacritics(value.normalize("NFKD"))
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .split(/[^\p{L}\p{N}\p{M}]+/u)
    .filter(Boolean);
}

function withoutArticle(words: string[]) {
  return (words[0] === "the" && words.length > 1 ? words.slice(1) : words).join(
    "",
  );
}

export type SearchQuery = {
  key: string;
  bare: string;
  words: string[];
  terms: string[];
};

/** Null when the search has no letters or digits. */
export function parseSearchQuery(value: string): SearchQuery | null {
  const words = searchWords(value);
  if (!words.length) return null;
  return {
    key: words.join(""),
    bare: withoutArticle(words),
    words,
    terms: [...new Set(words)],
  };
}

export const MATCH = { none: 0, words: 1, prefix: 2, exact: 3 } as const;
export type MatchQuality = (typeof MATCH)[keyof typeof MATCH];

export function matchQuality(query: SearchQuery, text: string): MatchQuality {
  const words = searchWords(text);
  if (!words.length) return MATCH.none;
  const key = words.join("");
  const bare = withoutArticle(words);
  if (
    key === query.key ||
    bare === query.bare ||
    key === query.bare ||
    bare === query.key
  ) {
    return MATCH.exact;
  }
  if (key.startsWith(query.key) || bare.startsWith(query.key)) {
    return MATCH.prefix;
  }
  if (query.terms.every((term) => key.includes(term))) return MATCH.words;
  const coversQuery = key.length * 5 >= query.key.length * 2;
  if (coversQuery && words.every((word) => query.words.includes(word))) {
    return MATCH.words;
  }
  return MATCH.none;
}
