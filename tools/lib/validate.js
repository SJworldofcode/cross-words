// lib/validate.js
// Checks a finished puzzle object. Returns a list of problems.
// An empty list means the puzzle passed every check.

const BLOCKED = '#';
const DIRS = {
  across: { dr: 0, dc: 1 },
  down: { dr: 1, dc: 0 },
};

function validatePuzzle(p) {
  const errors = [];
  const { rows, cols } = p.size;

  // 1. Grid shape
  if (p.grid.length !== rows) {
    errors.push(`grid has ${p.grid.length} rows, expected ${rows}`);
  }
  p.grid.forEach((row, r) => {
    if (row.length !== cols) errors.push(`row ${r} has ${row.length} cells, expected ${cols}`);
  });
  if (errors.length) return errors;

  // owners[r][c] = directions of the words that use this cell
  const owners = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => [])
  );
  const seenAnswers = new Set();

  // 2. Every word: correct letters, on the grid, with a clue and reference
  for (const w of p.words) {
    const tag = `#${w.number} ${w.answer} (${w.direction})`;
    if (!/^[A-Z]{3,}$/.test(w.answer)) {
      errors.push(`${tag}: answer must be 3+ capital letters A-Z`);
    }
    if (!DIRS[w.direction]) {
      errors.push(`${tag}: direction must be "across" or "down"`);
      continue;
    }
    if (!w.clue || !w.reference) errors.push(`${tag}: missing clue or reference`);
    if (seenAnswers.has(w.answer)) errors.push(`${tag}: answer used twice`);
    seenAnswers.add(w.answer);

    const { dr, dc } = DIRS[w.direction];
    const endR = w.row + dr * (w.answer.length - 1);
    const endC = w.col + dc * (w.answer.length - 1);
    if (w.row < 0 || w.col < 0 || endR >= rows || endC >= cols) {
      errors.push(`${tag}: runs off the grid`);
      continue;
    }
    for (let i = 0; i < w.answer.length; i++) {
      const rr = w.row + dr * i;
      const cc = w.col + dc * i;
      const ch = p.grid[rr][cc];
      if (ch !== w.answer[i]) {
        errors.push(`${tag}: grid has "${ch}" at row ${rr}, col ${cc}; expected "${w.answer[i]}"`);
      }
      owners[rr][cc].push(w.direction);
    }
  }

  // 3. Every letter cell belongs to 1 or 2 words (a crossing = one across + one down).
  //    Blocked cells belong to no word.
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = p.grid[r][c];
      const o = owners[r][c];
      if (ch === BLOCKED && o.length) errors.push(`blocked cell row ${r}, col ${c} is inside a word`);
      if (ch !== BLOCKED && o.length === 0) errors.push(`letter at row ${r}, col ${c} is in no word`);
      if (o.length === 2 && o[0] === o[1]) errors.push(`two words overlap at row ${r}, col ${c}`);
      if (o.length > 2) errors.push(`more than two words cross at row ${r}, col ${c}`);
    }
  }

  // 4. No accidental words: every run of 2+ letters in a row or column
  //    must be one of the listed words (exact start and length).
  const wordKeys = new Set(
    p.words.map((w) => `${w.direction}:${w.row},${w.col},${w.answer.length}`)
  );
  for (let r = 0; r < rows; r++) {
    let c = 0;
    while (c < cols) {
      if (p.grid[r][c] === BLOCKED) { c++; continue; }
      const start = c;
      while (c < cols && p.grid[r][c] !== BLOCKED) c++;
      const len = c - start;
      if (len >= 2 && !wordKeys.has(`across:${r},${start},${len}`)) {
        errors.push(`stray letters across at row ${r}, cols ${start}-${c - 1}`);
      }
    }
  }
  for (let c = 0; c < cols; c++) {
    let r = 0;
    while (r < rows) {
      if (p.grid[r][c] === BLOCKED) { r++; continue; }
      const start = r;
      while (r < rows && p.grid[r][c] !== BLOCKED) r++;
      const len = r - start;
      if (len >= 2 && !wordKeys.has(`down:${start},${c},${len}`)) {
        errors.push(`stray letters down at col ${c}, rows ${start}-${r - 1}`);
      }
    }
  }

  // 5. Numbering: recompute the standard numbers and compare.
  const isOpen = (r, c) => r >= 0 && c >= 0 && r < rows && c < cols && p.grid[r][c] !== BLOCKED;
  const expected = {};
  let n = 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!isOpen(r, c)) continue;
      const startsAcross = !isOpen(r, c - 1) && isOpen(r, c + 1);
      const startsDown = !isOpen(r - 1, c) && isOpen(r + 1, c);
      if (startsAcross || startsDown) expected[`${r},${c}`] = n++;
    }
  }
  for (const w of p.words) {
    if (expected[`${w.row},${w.col}`] !== w.number) {
      errors.push(`#${w.number} ${w.answer}: should be numbered ${expected[`${w.row},${w.col}`]}`);
    }
  }

  // 6. Letter bank: contains every letter needed, and holds twice as many letters as cells.
  const needed = {};
  let cellCount = 0;
  for (const row of p.grid) {
    for (const ch of row) {
      if (ch === BLOCKED) continue;
      needed[ch] = (needed[ch] || 0) + 1;
      cellCount++;
    }
  }
  const bank = {};
  for (const ch of p.letterBank) bank[ch] = (bank[ch] || 0) + 1;
  for (const ch of Object.keys(needed)) {
    if ((bank[ch] || 0) < needed[ch]) {
      errors.push(`letter bank is missing "${ch}" (needs ${needed[ch]}, has ${bank[ch] || 0})`);
    }
  }
  if (p.letterBank.length !== cellCount * 2) {
    errors.push(`letter bank has ${p.letterBank.length} letters, expected ${cellCount * 2}`);
  }

  return errors;
}

module.exports = { validatePuzzle };
