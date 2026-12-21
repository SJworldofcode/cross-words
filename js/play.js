// play.js
// Loads one puzzle and handles the board: showing the grid, selecting squares
// and clues, and typing with a keyboard, touch keyboard, or mouse.
//
// Puzzle is picked from the URL, e.g. play.html?id=puzzle-002 (default puzzle-001).

(function () {
  'use strict';

  // ---------- Page elements ----------
  const els = {
    title: document.getElementById('title'),
    theme: document.getElementById('theme'),
    grid: document.getElementById('grid'),
    currentClue: document.getElementById('current-clue'),
    currentRef: document.getElementById('current-ref'),
    prevClue: document.getElementById('prev-clue'),
    nextClue: document.getElementById('next-clue'),
    showVerse: document.getElementById('show-verse'),
    verseDialog: document.getElementById('verse-dialog'),
    verseTitle: document.getElementById('verse-title'),
    verseBody: document.getElementById('verse-body'),
    keys: document.getElementById('key-catcher'),
    bank: document.getElementById('letter-bank'),
  };

  // ---------- State ----------
  let puzzle = null;        // the puzzle JSON
  let cellWords = null;     // cellWords[r][c] = { across: word or null, down: word or null }
  let cellEls = null;       // cellEls[r][c] = { box, letter } (DOM pieces for each square)
  let bankTiles = [];       // the letter bank buttons: { button, letter }
  let startedAt = null;     // time of the first letter placed (for the solve timer)
  let wasSolved = false;    // was the whole grid correct the last time we checked?
  let lastSolve = null;     // { seconds, best } from the most recent solve
  let entries = null;       // entries[r][c] = letter the player typed ('' if empty)
  let selected = null;      // { r, c } = the square being typed in
  let direction = 'across'; // 'across' or 'down' = which word is active

  // ---------- Start ----------
  const puzzleId = new URLSearchParams(window.location.search).get('id') || 'puzzle-001';
  // Only allow names like puzzle-001, so the URL cannot load other files.
  if (!/^puzzle-\d{3}$/.test(puzzleId)) {
    els.currentClue.textContent = 'That puzzle id is not valid.';
  } else {
    loadPuzzle(puzzleId);
  }

  async function loadPuzzle(id) {
    try {
      const response = await fetch(`data/puzzles/${id}.json`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      puzzle = await response.json();
    } catch (err) {
      els.currentClue.textContent = `Could not load ${id}. (${err.message})`;
      return;
    }
    setUp();
  }

  // Builds everything for the loaded puzzle.
  function setUp() {
    const { rows, cols } = puzzle.size;

    els.title.textContent = puzzle.title;
    els.theme.textContent = `Theme: ${puzzle.theme}`;
    document.title = `${puzzle.title} - Bible Crossword`;

    // Empty answers for the player.
    entries = makeTable(rows, cols, () => '');

    // For each square, record which word(s) pass through it.
    cellWords = makeTable(rows, cols, () => ({ across: null, down: null }));
    for (const w of puzzle.words) {
      for (const { r, c } of wordCells(w)) {
        cellWords[r][c][w.direction] = w;
      }
    }

    buildBoard();
    wireClueButtons();
    buildLetterBank();

    // Start on the first word.
    selectWord(puzzle.words[0]);
  }

  // ---------- Building the page ----------

  // Creates a rows x cols table, filling each cell with makeValue().
  function makeTable(rows, cols, makeValue) {
    return Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => makeValue())
    );
  }

  // Lists every square of a word, in order.
  function wordCells(w) {
    const step = STEP[w.direction];
    const cells = [];
    for (let i = 0; i < w.answer.length; i++) {
      cells.push({ r: w.row + step.dr * i, c: w.col + step.dc * i });
    }
    return cells;
  }

  const STEP = {
    across: { dr: 0, dc: 1 },
    down: { dr: 1, dc: 0 },
  };

  function buildBoard() {
    const { rows, cols } = puzzle.size;
    // minmax(0, 1fr) keeps every square the same size, even when a letter is placed.
    els.grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    els.grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;

    // Find which squares show a number (the start of a word).
    const numberAt = {};
    for (const w of puzzle.words) numberAt[`${w.row},${w.col}`] = w.number;

    cellEls = makeTable(rows, cols, () => null);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const box = document.createElement('div');
        box.className = 'cell';

        if (puzzle.grid[r][c] === '#') {
          // Blocked square: no letter, no click. Hidden from screen readers.
          box.classList.add('blocked');
          box.setAttribute('aria-hidden', 'true');
        } else {
          const number = numberAt[`${r},${c}`];
          if (number) {
            const numEl = document.createElement('span');
            numEl.className = 'num';
            numEl.textContent = number;
            box.appendChild(numEl);
          }
          const letter = document.createElement('span');
          letter.className = 'letter';
          box.appendChild(letter);

          box.setAttribute('role', 'button');
          box.addEventListener('click', () => onSquareClick(r, c));
          cellEls[r][c] = { box, letter };
        }
        els.grid.appendChild(box);
      }
    }
  }

  // The previous and next buttons step through the words in puzzle order.
  // They do not move the keyboard focus, so phones do not pop up the keyboard.
  function wireClueButtons() {
    els.prevClue.addEventListener('click', () => stepWord(-1));
    els.nextClue.addEventListener('click', () => stepWord(1));
    els.showVerse.addEventListener('click', showVerseForCurrentWord);
  }

  // Opens the popup with the NET text for the active clue's reference.
  function showVerseForCurrentWord() {
    const w = currentWord();
    if (!w || !w.verses) return;

    els.verseTitle.textContent = w.reference;
    els.verseBody.textContent = '';

    // A clue can cover more than one passage (e.g. "Jonah 1:1-3, 17").
    for (const passage of w.verses) {
      const heading = document.createElement('p');
      heading.className = 'passage-ref';
      heading.textContent = passage.reference;
      els.verseBody.appendChild(heading);

      for (const verse of passage.verses) {
        const p = document.createElement('p');
        p.className = 'verse';
        const number = document.createElement('span');
        number.className = 'verse-number';
        number.textContent = verse.number + ' ';
        p.append(number, verse.text);
        els.verseBody.appendChild(p);
      }
    }

    els.verseDialog.showModal();
  }

  // Moves to the previous (-1) or next (+1) word. Starts from the first word
  // if no word is selected yet.
  function stepWord(step) {
    const words = puzzle.words;
    const current = currentWord();
    const index = current ? words.indexOf(current) : 0;
    const next = (index + step + words.length) % words.length;
    selectWord(words[next]);
  }

  // One button per letter in the bank. The bank order is already shuffled in the JSON.
  function buildLetterBank() {
    for (const letter of puzzle.letterBank) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tile';
      button.textContent = letter;
      button.addEventListener('click', () => onTileClick(letter));
      els.bank.appendChild(button);
      bankTiles.push({ button, letter });
    }
  }

  // Tapping a bank letter puts it in the selected square, then moves on.
  function onTileClick(letter) {
    if (!selected) return;
    // Only letters that are still free can be used (see updateBank).
    const tile = bankTiles.find((t) => t.letter === letter && !t.button.disabled);
    if (!tile) return;
    markStarted();
    entries[selected.r][selected.c] = letter;
    moveInWord(1);
    updateView();
    // No focusKeyboard() here: on phones it would pop up the keyboard after each tile.
  }

  // Shows which bank letters are in use. The first N tiles of a letter count as
  // used, where N is how many of that letter are on the board. This is worked out
  // from the board every time, so typing and tapping always agree.
  function updateBank() {
    const onBoard = {};
    for (const row of entries) {
      for (const ch of row) {
        if (ch) onBoard[ch] = (onBoard[ch] || 0) + 1;
      }
    }
    const seen = {};
    for (const tile of bankTiles) {
      seen[tile.letter] = (seen[tile.letter] || 0) + 1;
      const used = seen[tile.letter] <= (onBoard[tile.letter] || 0);
      tile.button.disabled = used;
      tile.button.setAttribute('aria-label', `Letter ${tile.letter}${used ? ', already used' : ''}`);
      tile.button.classList.toggle('used', used);
    }
  }

  // ---------- Selection ----------

  function isInside(r, c) {
    return r >= 0 && c >= 0 && r < puzzle.size.rows && c < puzzle.size.cols;
  }

  function isOpen(r, c) {
    return isInside(r, c) && puzzle.grid[r][c] !== '#';
  }

  function otherDirection(d) {
    return d === 'across' ? 'down' : 'across';
  }

  // Use the preferred direction if a word runs that way through this square;
  // otherwise use the other direction.
  function pickDirection(r, c, preferred) {
    return cellWords[r][c][preferred] ? preferred : otherDirection(preferred);
  }

  // The word that is active right now.
  function currentWord() {
    return selected ? cellWords[selected.r][selected.c][direction] : null;
  }

  // Jump to a clue: select its first square and set its direction.
  function selectWord(w) {
    selected = { r: w.row, c: w.col };
    direction = w.direction;
    updateView();
  }

  // Tapping a square. Tapping a filled square that is already selected clears it.
  // Tapping an empty square that is already selected switches direction.
  function onSquareClick(r, c) {
    if (selected && selected.r === r && selected.c === c) {
      if (entries[r][c]) {
        entries[r][c] = '';
      } else {
        direction = pickDirection(r, c, otherDirection(direction));
      }
    } else {
      selected = { r, c };
      direction = pickDirection(r, c, direction);
    }
    updateView();
    focusKeyboard();
  }

  // Position of the selected square within the current word (0 = first square).
  function positionInWord(w) {
    return direction === 'across' ? selected.c - w.col : selected.r - w.row;
  }

  // Move the selection along the current word. Does nothing past the ends.
  function moveInWord(delta) {
    const w = currentWord();
    if (!w) return;
    const target = positionInWord(w) + delta;
    if (target < 0 || target >= w.answer.length) return;
    const step = STEP[w.direction];
    selected = { r: w.row + step.dr * target, c: w.col + step.dc * target };
  }

  // Arrow keys: move to the next open square in that direction.
  function moveArrow(dr, dc) {
    let r = selected.r + dr;
    let c = selected.c + dc;
    while (isInside(r, c) && !isOpen(r, c)) {
      r += dr;
      c += dc;
    }
    if (!isOpen(r, c)) return;
    selected = { r, c };
    direction = pickDirection(r, c, dc !== 0 ? 'across' : 'down');
    updateView();
  }

  // Tab / Shift+Tab: go to the next or previous word in the list.
  function cycleWord(step) {
    stepWord(step);
  }

  // ---------- Typing ----------

  // The timer starts at the first letter, not when the page opens.
  function markStarted() {
    if (startedAt === null) startedAt = Date.now();
  }

  function typeLetter(letter) {
    if (!selected) return;
    markStarted();
    entries[selected.r][selected.c] = letter;
    moveInWord(1);   // move on to the next square in the word
    updateView();
  }

  function backspace() {
    if (!selected) return;
    if (entries[selected.r][selected.c]) {
      // Square has a letter: clear it and stay here.
      entries[selected.r][selected.c] = '';
    } else {
      // Square is empty: step back, then clear that square.
      moveInWord(-1);
      entries[selected.r][selected.c] = '';
    }
    updateView();
  }

  // Keyboard input (desktop). Keys are handled here, so the hidden box does not
  // also receive them.
  els.keys.addEventListener('keydown', (event) => {
    if (!puzzle || !selected) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    if (/^[a-zA-Z]$/.test(event.key)) {
      event.preventDefault();
      typeLetter(event.key.toUpperCase());
    } else if (event.key === 'Backspace') {
      event.preventDefault();
      backspace();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      moveArrow(0, -1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      moveArrow(0, 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveArrow(-1, 0);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveArrow(1, 0);
    } else if (event.key === 'Tab') {
      event.preventDefault();
      cycleWord(event.shiftKey ? -1 : 1);
    } else if (event.key === ' ') {
      // Space flips between across and down.
      event.preventDefault();
      const r = selected.r;
      const c = selected.c;
      if (cellWords[r][c][otherDirection(direction)]) {
        direction = otherDirection(direction);
        updateView();
      }
    }
  });

  // Phone and tablet keyboards often do not send normal key events. They change
  // the text box instead. The box always holds one space, so:
  //   - an empty box means Backspace
  //   - a letter in the box means a letter was typed
  els.keys.addEventListener('input', () => {
    const value = els.keys.value;
    els.keys.value = ' ';            // reset for the next key
    if (!puzzle || !selected) return;

    if (value === '') {
      backspace();
      return;
    }
    const letter = value.replace(/ /g, '').slice(-1);
    if (/^[a-zA-Z]$/.test(letter)) typeLetter(letter.toUpperCase());
  });

  // Put focus in the hidden box so the keyboard appears on touch devices.
  function focusKeyboard() {
    els.keys.focus({ preventScroll: true });
  }

  // ---------- Drawing ----------

  // Updates every square and clue to match the current selection and entries.
  function updateView() {
    const w = currentWord();
    const { rows, cols } = puzzle.size;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = cellEls[r][c];
        if (!cell) continue;     // blocked square

        cell.letter.textContent = entries[r][c];
        // Screen readers hear the position and the letter (or "empty").
        cell.box.setAttribute(
          'aria-label',
          `Row ${r + 1}, column ${c + 1}, ${entries[r][c] || 'empty'}`
        );
        cell.box.classList.toggle(
          'selected',
          !!selected && selected.r === r && selected.c === c
        );
        cell.box.classList.toggle('in-word', !!w && isInWord(w, r, c));
      }
    }

    updateBank();
    checkSolved();

    // Show only the active clue under the board.
    if (lastSolve && wasSolved) {
      els.currentClue.textContent =
        `Puzzle complete! Time: ${formatTime(lastSolve.seconds)}` +
        `. Best: ${formatTime(lastSolve.best)}`;
      els.currentRef.textContent = '';
    } else {
      els.currentClue.textContent = w
        ? `${w.number} ${w.direction}: ${w.clue}`
        : '';
      els.currentRef.textContent = w ? w.reference : '';
    }
    els.showVerse.hidden = !w;
  }

  // True when every open square holds the correct letter.
  function isSolved() {
    const { rows, cols } = puzzle.size;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (puzzle.grid[r][c] === '#') continue;
        if (entries[r][c] !== puzzle.grid[r][c]) return false;
      }
    }
    return true;
  }

  // Saves the puzzle as complete the first time it becomes fully correct.
  // Clearing a letter and solving again counts as a new solve.
  function checkSolved() {
    const solved = isSolved();
    if (solved && !wasSolved) {
      const seconds = startedAt === null ? 0 : Math.round((Date.now() - startedAt) / 1000);
      const best = Progress.markComplete(puzzle.id, seconds);
      lastSolve = { seconds, best };
    }
    wasSolved = solved;
  }

  // Formats seconds as m:ss, e.g. 83 -> "1:23".
  function formatTime(totalSeconds) {
    const m = Math.floor(totalSeconds / 60);
    const s = String(totalSeconds % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function isInWord(w, r, c) {
    if (w.direction === 'across') {
      return r === w.row && c >= w.col && c < w.col + w.answer.length;
    }
    return c === w.col && r >= w.row && r < w.row + w.answer.length;
  }
})();
