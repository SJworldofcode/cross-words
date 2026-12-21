// lib/layout.js
// Places answer words on a fixed 15x15 grid so that every crossing letter matches.
// Each attempt places words one at a time at random valid spots. We run many
// attempts and keep the one with the most crossings (the most interlocked grid).

const SIZE = 15;            // grid is always 15 x 15 for this project
const ATTEMPTS = 400;       // how many random layouts to try per puzzle
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const BLOCKED = '#';        // cells that are not part of any word

const DIRS = {
  across: { dr: 0, dc: 1 }, // step one column to the right
  down: { dr: 1, dc: 0 },   // step one row down
};

// Small seeded random number generator (mulberry32).
// Same seed = same output, so re-running the generator gives the same puzzles.
function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Returns a shuffled copy of the array.
function shuffle(items, rng) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function inBounds(r, c) {
  return r >= 0 && c >= 0 && r < SIZE && c < SIZE;
}

// The grid "state": letters[r][c] is the letter (or '' if empty),
// and dirs[r][c] lists the directions of the word(s) using that cell.
function emptyState() {
  return {
    letters: Array.from({ length: SIZE }, () => Array(SIZE).fill('')),
    dirs: Array.from({ length: SIZE }, () =>
      Array.from({ length: SIZE }, () => [])
    ),
  };
}

// Checks whether a word fits starting at (r, c) going in `dir`.
// Returns the number of letters that cross existing words, or -1 if it cannot go there.
function fitScore(state, word, r, c, dir) {
  const { dr, dc } = DIRS[dir];
  const endR = r + dr * (word.length - 1);
  const endC = c + dc * (word.length - 1);
  if (!inBounds(r, c) || !inBounds(endR, endC)) return -1;

  // The cells just before and after the word must be empty,
  // so the word does not join onto another word and make a longer one.
  if (inBounds(r - dr, c - dc) && state.letters[r - dr][c - dc]) return -1;
  if (inBounds(endR + dr, endC + dc) && state.letters[endR + dr][endC + dc]) return -1;

  // "Sideways" means perpendicular to the word. A new letter there would
  // form an accidental two-letter (or longer) word, so it is not allowed.
  const sideways = dir === 'across' ? [[-1, 0], [1, 0]] : [[0, -1], [0, 1]];

  let crossings = 0;
  for (let i = 0; i < word.length; i++) {
    const rr = r + dr * i;
    const cc = c + dc * i;
    const existing = state.letters[rr][cc];
    if (existing) {
      // Letters must match.
      if (existing !== word[i]) return -1;
      // The shared cell must belong to exactly one word running the OTHER way.
      // (Otherwise two words would lie on top of each other.)
      const used = state.dirs[rr][cc];
      if (used.length >= 2 || used.includes(dir)) return -1;
      crossings++;
    } else {
      for (const [sr, sc] of sideways) {
        if (inBounds(rr + sr, cc + sc) && state.letters[rr + sr][cc + sc]) return -1;
      }
    }
  }
  return crossings;
}

function placeWord(state, word, r, c, dir) {
  const { dr, dc } = DIRS[dir];
  for (let i = 0; i < word.length; i++) {
    const rr = r + dr * i;
    const cc = c + dc * i;
    state.letters[rr][cc] = word[i];
    state.dirs[rr][cc].push(dir);
  }
}

// One random attempt at a layout. Returns null if some word cannot be placed.
function tryLayout(words, seed) {
  const rng = makeRng(seed);
  const state = emptyState();

  // Longest words first gives the grid a solid start.
  // Shuffling first means words of the same length come in random order.
  const order = shuffle(words, rng).sort((a, b) => b.answer.length - a.answer.length);

  const placed = [];
  let crossings = 0;

  // The first word goes across, near the middle of the grid.
  const first = order[0];
  const r0 = Math.floor(SIZE / 2);
  const c0 = Math.floor((SIZE - first.answer.length) / 2);
  placeWord(state, first.answer, r0, c0, 'across');
  placed.push({ source: first, row: r0, col: c0, direction: 'across' });

  // Each other word must cross at least one word already placed.
  for (const w of order.slice(1)) {
    const options = [];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        for (const dir of ['across', 'down']) {
          const score = fitScore(state, w.answer, r, c, dir);
          if (score > 0) options.push({ r, c, dir, score });
        }
      }
    }
    if (options.length === 0) return null;

    const pick = options[Math.floor(rng() * options.length)];
    placeWord(state, w.answer, pick.r, pick.c, pick.dir);
    placed.push({ source: w, row: pick.r, col: pick.c, direction: pick.dir });
    crossings += pick.score;
  }

  return { state, placed, crossings, seed };
}

// Builds a full puzzle object from a source file ({ id, title, theme, words }).
// Output follows the JSON format in the project spec.
function buildPuzzle(source) {
  // Try many layouts and keep the most interlocked one.
  let best = null;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const result = tryLayout(source.words, attempt);
    if (result && (!best || result.crossings > best.crossings)) best = result;
  }
  if (!best) {
    throw new Error(
      `Could not fit all words for ${source.id}. Try fewer words, or shorter ones.`
    );
  }

  // Move the whole block of words so it sits in the middle of the grid.
  const placed = centreWords(best.placed);

  // Number the words the usual crossword way: scan rows top-to-bottom,
  // left-to-right, and give the next number to each cell that starts a word.
  const startKeys = new Set(placed.map((p) => `${p.row},${p.col}`));
  const numberAt = {};
  let next = 1;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const key = `${r},${c}`;
      if (startKeys.has(key)) numberAt[key] = next++;
    }
  }

  const words = placed
    .map((p) => ({
      number: numberAt[`${p.row},${p.col}`],
      answer: p.source.answer,
      direction: p.direction,
      row: p.row,
      col: p.col,
      clue: p.source.clue,
      reference: p.source.reference,
    }))
    // Sort by number; if two words share a number, across comes first.
    .sort((a, b) => a.number - b.number || (a.direction === 'across' ? -1 : 1));

  // Build the grid from the (possibly moved) words. Empty squares become BLOCKED.
  const grid = Array.from({ length: SIZE }, () => Array(SIZE).fill(BLOCKED));
  for (const p of placed) {
    const { dr, dc } = DIRS[p.direction];
    for (let i = 0; i < p.source.answer.length; i++) {
      grid[p.row + dr * i][p.col + dc * i] = p.source.answer[i];
    }
  }

  return {
    id: source.id,
    title: source.title,
    theme: source.theme,
    size: { rows: SIZE, cols: SIZE },
    grid,
    words,
    letterBank: buildLetterBank(grid, makeRng(best.seed * 7919)),
  };
}

// Shifts all placed words by the same amount so the block of letters is centred
// on the grid. Without this, a puzzle can hug one edge (e.g. the bottom).
function centreWords(placed) {
  let minR = Infinity, maxR = -Infinity, minC = Infinity, maxC = -Infinity;
  for (const p of placed) {
    const len = p.source.answer.length;
    const endR = p.row + (p.direction === 'down' ? len - 1 : 0);
    const endC = p.col + (p.direction === 'across' ? len - 1 : 0);
    minR = Math.min(minR, p.row);
    maxR = Math.max(maxR, endR);
    minC = Math.min(minC, p.col);
    maxC = Math.max(maxC, endC);
  }
  const shiftR = Math.floor((SIZE - (maxR - minR + 1)) / 2) - minR;
  const shiftC = Math.floor((SIZE - (maxC - minC + 1)) / 2) - minC;
  return placed.map((p) => ({ ...p, row: p.row + shiftR, col: p.col + shiftC }));
}

// The letter bank holds every letter the player needs (one per open cell),
// plus the same number of random decoy letters. So it is twice the cell count.
// The bank is shuffled so its order gives nothing away.
function buildLetterBank(grid, rng) {
  const needed = grid.flat().filter((ch) => ch !== BLOCKED);
  const decoys = needed.map(() => ALPHABET[Math.floor(rng() * ALPHABET.length)]);
  return shuffle(needed.concat(decoys), rng);
}

module.exports = { buildPuzzle, SIZE, BLOCKED };
