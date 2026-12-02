// The word filter (store review S8 g, Apple 1.2): a review's words and a store's reply are refused
// (422 TEXT_NOT_ALLOWED) when they hold an insult. Whole words only, after evening out Arabic
// spellings and stretched letters, so "زبادي" is not caught for holding a short insult. Reports and
// the admin's hide catch what slips through. [Derived] A short list of common insults; extend as needed.

/** Single words; matched as whole words after normalize(). */
const WORDS = [
  'عرص',
  'معرص',
  'خول',
  'شرموط',
  'شرموطه',
  'متناك',
  'متناكه',
  'منيوك',
  'منيك',
  'كسم',
  'كسمك',
  'زب',
  'طيز',
  'وسخه',
  'fuck',
  'fucking',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'dick',
];

/** Phrases of two words or more; matched as consecutive whole words. */
const PHRASES = [
  ['كس', 'امك'],
  ['ابن', 'الكلب'],
  ['ابن', 'المتناكه'],
  ['يلعن', 'ابوك'],
  ['يلعن', 'امك'],
];

/** Arabic letters evened out (alef forms, taa marbuta, alef maqsura), marks dropped, letters not stretched. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/(.)\1+/gu, '$1');
}

const NORMAL_WORDS = new Set(WORDS.map(normalize));
const NORMAL_PHRASES = PHRASES.map((p) => p.map(normalize));

/** Whether the text holds a banned word or phrase. */
export function hasBannedWords(text: string): boolean {
  const words = normalize(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  if (words.some((w) => NORMAL_WORDS.has(w))) return true;
  return NORMAL_PHRASES.some((phrase) => words.some((_, i) => phrase.every((p, k) => words[i + k] === p)));
}
