// One letter per sound. K G C J Q W x X P B are the breathy partners of
// k g c j T D t d p b; capital T and D are the hard English/Hindi ट ड.
const LETTERS = Object.fromEntries(Object.entries({
  क: "k", ख: "K", ग: "g", घ: "G", च: "c", छ: "C", ज: "j", झ: "J", ट: "T", ठ: "Q", ड: "D", ढ: "W",
  त: "t", थ: "x", द: "d", ध: "X", न: "n", ण: "n", ञ: "n", ङ: "n", "ं": "n", "ँ": "n", म: "m",
  प: "p", फ: "P", ब: "b", भ: "B", व: "v", य: "y", र: "r", ल: "l", ळ: "l", श: "S", ष: "S", स: "s", ह: "h",
  "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "े": "e", "ै": "e", "ॅ": "e", "ो": "o", "ौ": "o", "ॉ": "o", "ृ": "ri",
  अ: "a", आ: "a", इ: "i", ई: "i", उ: "u", ऊ: "u", ए: "e", ऐ: "e", ऍ: "e", ओ: "o", औ: "o", ऑ: "o", ऋ: "ri",
}));
const CONSONANT = /[कखगघचछजझटठडढतथदधनणमपफबभवयरलळशषसह]/u;
const VOWEL_SIGN = /[\u093e-\u094d]/u;

/** Hindi or Marathi writing to sounds: "टुबोर्ग" -> "Tuborg". */
export const spokenSound = (text) => [...text.normalize("NFD").replace(/\u093c/gu, "")]
  .map((c, i, all) => (CONSONANT.test(c) && !VOWEL_SIGN.test(all[i + 1] || "्") ? `${LETTERS[c]}a` : LETTERS[c] || ""))
  .join("").replace(/(.)\1+/gu, "$1");

/** English spelling to sounds, for names nobody has written in Hindi yet. */
export const spelledSound = (text) => text.toLowerCase().replace(/[^a-z]/gu, "")
  .replace(/^kn/u, "n").replace(/^mc/u, "mek").replace(/ph/gu, "f").replace(/[cg]h$|gh/gu, "k").replace(/tch|ch/gu, "1")
  .replace(/sh/gu, "S").replace(/th/gu, "x").replace(/(?<=[a-zS])h/gu, "").replace(/qu/gu, "kv").replace(/x(?=$|[aeiou])/gu, "ks")
  .replace(/c(?=[eiy])/gu, "s").replace(/[cq]/gu, "k").replace(/1/gu, "c").replace(/w/gu, "v").replace(/z/gu, "j").replace(/f/gu, "P")
  .replace(/t/gu, "T").replace(/d/gu, "D").replace(/(?<=..)e$/u, "").replace(/y/gu, "i").replace(/(.)\1+/gu, "$1");

// What it costs to hear one sound as another (1 = unrelated). Half judgement, half
// counted from how the speech model mishears 287 recordings of real people (FLEURS).
const SWAP = {};
for (const [cost, pairs] of Object.entries({
  0.3: "QT Xd", 0.32: "Gg Jj Ss", 0.35: "DW Pp Bb tx Kk", 0.4: "Cc", 0.45: "CJ Dd Qx DT", 0.5: "Tt WX bv BP cj Dr Dl mn",
  0.55: "gk dx Xx bp GK cs Tx DX Wd dt QW TW lr", 0.6: "Kg Qd ct Td Wr ln Qt Bv Dx pv Sc", 0.65: "js DQ Bp Xt mv Sj Dt",
  0.7: "Gk Jc Tk Cj dg Pb ny", 0.78: "ck CT ry CS Cs Tc Pv hn GW ly", 0.86: "JX hl Px BG vy hr dj hv",
})) for (const [a, b] of pairs.split(" ")) { SWAP[a + b] = +cost; SWAP[b + a] = +cost; }
const DROP = { k: 0.77, K: 0.76, g: 0.75, c: 0.74, C: 0.77, j: 0.78, J: 0.76, T: 0.75, Q: 0.7, D: 0.78, W: 0.73, t: 0.71, x: 0.79, d: 0.82, X: 0.8,
  n: 0.52, m: 0.81, p: 0.82, P: 0.71, b: 0.78, B: 0.86, v: 0.66, y: 0.2, r: 0.57, l: 0.56, S: 0.82, s: 0.74, h: 0.28 };
const isVowel = (c) => "aeiou".includes(c);
const dropCost = (c) => (isVowel(c) ? 0.15 : DROP[c] ?? 1);
const swapCost = (a, b) => {
  if (a === b) return 0;
  if (isVowel(a) && isVowel(b)) return a + b === "ei" || a + b === "ie" || a + b === "ou" || a + b === "uo" ? 0.08 : 0.15;
  return SWAP[a + b] ?? 1.05;
};
// In number words the vowel is what tells them apart (तीन / टेन), so it weighs more there.
const numberDrop = (c) => dropCost(c) * (isVowel(c) ? 2 : 1);
const numberSwap = (a, b) => (a !== b && isVowel(a) && isVowel(b) ? 0.35 : swapCost(a, b));

/** costs[n] = cost of hearing `heard` when the first n sounds of `said` were said. */
export function soundCosts(heard, said, isNumber = false) {
  const drop = isNumber ? numberDrop : dropCost, swap = isNumber ? numberSwap : swapCost;
  let row = [0];
  for (const c of said) row.push(row.at(-1) + drop(c));
  for (const x of heard) {
    const next = [row[0] + drop(x)];
    for (let j = 0; j < said.length; j += 1) next.push(Math.min(row[j + 1] + drop(x), next[j] + drop(said[j]), row[j] + swap(x, said[j])));
    row = next;
  }
  return row;
}

/** How much sound a word has to go by. h, y, r, l and n are often lost, so they count less. */
export const soundWeight = (sound) => Math.max(1, [...sound].filter((c) => !isVowel(c)).reduce((sum, c) => sum + Math.min(1, dropCost(c) * 1.15), 0));
export const dropCosts = (sound, isNumber = false) => [...sound].map(isNumber ? numberDrop : dropCost);
export const startsWithVowel = (sound) => isVowel(sound[0]);
