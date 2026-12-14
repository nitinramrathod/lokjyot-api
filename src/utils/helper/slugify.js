const VOWELS = {
  '\u0905': 'a',  // अ
  '\u0906': 'aa', // आ
  '\u0907': 'i',  // इ
  '\u0908': 'ee', // ई
  '\u0909': 'u',  // उ
  '\u090A': 'oo', // ऊ
  '\u090B': 'ru', // ऋ
  '\u090F': 'e',  // ए
  '\u0910': 'ai', // ऐ
  '\u0913': 'o',  // ओ
  '\u0914': 'au', // औ
  '\u0911': 'o',  // ऑ
  '\u090D': 'e',  // अॅ
};

const CONSONANTS = {
  '\u0915': 'k',  // क
  '\u0916': 'kh', // ख
  '\u0917': 'g',  // ग
  '\u0918': 'gh', // घ
  '\u0919': 'ng', // ङ
  '\u091A': 'ch', // च
  '\u091B': 'chh',// छ
  '\u091C': 'j',  // ज
  '\u091D': 'jh', // झ
  '\u091E': 'ny', // ञ
  '\u091F': 't',  // ट
  '\u0920': 'th', // ठ
  '\u0921': 'd',  // ड
  '\u0922': 'dh', // ढ
  '\u0923': 'n',  // ण
  '\u0924': 't',  // त
  '\u0925': 'th', // थ
  '\u0926': 'd',  // द
  '\u0927': 'dh', // ध
  '\u0928': 'n',  // न
  '\u092A': 'p',  // प
  '\u092B': 'ph', // फ
  '\u092C': 'b',  // ब
  '\u092D': 'bh', // भ
  '\u092E': 'm',  // म
  '\u092F': 'y',  // य
  '\u0930': 'r',  // र
  '\u0932': 'l',  // ल
  '\u0933': 'l',  // ळ
  '\u0935': 'v',  // व
  '\u0936': 'sh', // श
  '\u0937': 'sh', // ष
  '\u0938': 's',  // स
  '\u0939': 'h',  // ह
  '\u0958': 'q',  // क़
  '\u0959': 'kh', // ख़
  '\u095A': 'g',  // ग़
  '\u095B': 'z',  // ज़
  '\u095C': 'd',  // ड़
  '\u095D': 'dh', // ढ़
  '\u095E': 'f',  // फ़
};

const MATRAS = {
  '\u093E': 'a',  // ा
  '\u093F': 'i',  // ि
  '\u0940': 'i',  // ी
  '\u0941': 'u',  // ु
  '\u0942': 'u',  // ू
  '\u0943': 'ru', // ृ
  '\u0947': 'e',  // े
  '\u0948': 'ai', // ै
  '\u094B': 'o',  // ो
  '\u094C': 'au', // ौ
  '\u0949': 'o',  // ॉ
  '\u0945': 'a',  // ॅ
};

const DIGITS = {
  '\u0966': '0', '\u0967': '1', '\u0968': '2', '\u0969': '3', '\u096A': '4',
  '\u096B': '5', '\u096C': '6', '\u096D': '7', '\u096E': '8', '\u096F': '9',
};

const HALANT = '\u094D';   // ्
const ANUSVARA = '\u0902'; // ं
const CHANDRABINDU = '\u0901'; // ँ
const VISARGA = '\u0903';  // ः
const NUKTA = '\u093C';    // ़

const isDevanagariConsonant = (ch) => Object.prototype.hasOwnProperty.call(CONSONANTS, ch);
const isMatra = (ch) => Object.prototype.hasOwnProperty.call(MATRAS, ch);
const isDevanagariChar = (ch) => ch >= '\u0900' && ch <= '\u097F';

function transliterateWord(word) {
  let out = '';
  const chars = Array.from(word);

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    const next = chars[i + 1];

    if (DIGITS[ch]) {
      out += DIGITS[ch];
      continue;
    }

    if (VOWELS[ch]) {
      out += VOWELS[ch];
      continue;
    }

    if (isDevanagariConsonant(ch)) {
      // Handle special conjuncts क्ष -> ksh, ज्ञ -> dny
      if (ch === '\u0915' && next === HALANT && chars[i + 2] === '\u0937') {
        out += 'ksh';
        i += 2;
      } else if (ch === '\u091C' && next === HALANT && chars[i + 2] === '\u091E') {
        out += 'dny';
        i += 2;
      } else {
        out += CONSONANTS[ch];
      }

      const after = chars[i + 1];
      if (after === NUKTA) {
        i += 1;
      }

      const mod = chars[i + 1];
      if (mod === HALANT) {
        // Suppress inherent 'a'
        i += 1;
      } else if (isMatra(mod)) {
        out += MATRAS[mod];
        i += 1;
      } else {
        // Inherent 'a' if not at the end of the word
        const isLastInWord =
          i + 1 >= chars.length ||
          !isDevanagariChar(chars[i + 1]);
        if (!isLastInWord) {
          out += 'a';
        }
      }
      continue;
    }

    if (ch === ANUSVARA || ch === CHANDRABINDU) {
      // 'n' before dental/retroflex/palatal/end, 'm' before labial
      const following = chars[i + 1];
      if (following && ['\u092A', '\u092B', '\u092C', '\u092D', '\u092E'].includes(following)) {
        out += 'm';
      } else {
        out += 'n';
      }
      continue;
    }

    if (ch === VISARGA) {
      out += 'h';
      continue;
    }

    if (isMatra(ch)) {
      out += MATRAS[ch];
      continue;
    }

    if (/[a-zA-Z0-9]/.test(ch)) {
      out += ch.toLowerCase();
    }
  }

  return out;
}

/**
 * Converts Marathi (Devanagari) and/or English titles into clean URL slugs
 * using phonetic transliteration (e.g. "एक नवीन बातमी आली आहे जालन्यातून" -> "ek-navin-batmi-aali-aahe-jalnyatun").
 */
function transliterateSlug(text = '') {
  if (!text) return '';
  const words = String(text)
    .trim()
    .split(/[\s\-_/|,.;:!?'"()[\]{}]+/)
    .filter(Boolean);

  const transliterated = words
    .map((w) => transliterateWord(w))
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  return transliterated.slice(0, 120).replace(/-$/g, '');
}

module.exports = {
  transliterateSlug,
  transliterateWord,
};
