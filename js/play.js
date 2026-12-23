// play.js
// Loads one puzzle and handles the board: the grid, the active clue, the letter bar,
// a physical keyboard, Check, and the verse popup.
//
// The puzzle is picked from the URL, e.g. play.html?id=puzzle-002 (default puzzle-001).
// No text box is used for input, so the phone's on-screen keyboard never opens.

(function () {
  'use strict';

  // ---------- Page elements ----------
  const els = {
    title: document.getElementById('title'),
    grid: document.getElementById('grid'),
    currentClue: document.getElementById('current-clue'),
    currentRef: document.getElementById('current-ref'),   // the reference, as a link
    status: document.getElementById('status'),
    prevClue: document.getElementById('prev-clue'),
    nextClue: document.getElementById('next-clue'),
    checkBtn: document.getElementById('check-btn'),
    hintBtn: document.getElementById('hint-btn'),
    letterBar: document.getElementById('letter-bar'),
    verseDialog: document.getElementById('verse-dialog'),
    verseTitle: document.getElementById('verse-title'),
    verseBody: document.getElementById('verse-body'),
    readMore: document.getElementById('read-more'),
    verseClose: document.getElementById('verse-close'),
  };

  const STEP = {
    across: { dr: 0, dc: 1 },
    down: { dr: 1, dc: 0 },
  };

  // ---------- State ----------
  let puzzle = null;        // the puzzle JSON
  let cellWords = null;     // cellWords[r][c] = { across: word or null, down: word or null }
  let cellEls = null;       // cellEls[r][c] = { box, letter, mark } (DOM pieces for each square)
  let entries = null;       // entries[r][c] = letter the player typed ('' if empty)
  let selected = null;      // { r, c } = the square being typed in
  let direction = 'across'; // 'across' or 'down' = which word is active
  let flagged = null;       // squares marked by the last Check: flagged[r][c] = true, or null
  let startedAt = null;     // time of the first letter placed (for the solve timer)
  let wasSolved = false;    // was the whole grid correct the last time we checked?
  let lastSolve = null;     // { seconds, best } from the most recent solve
  let verseOpener = null;   // the reference link that opened the popup (focus returns here)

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
    buildLetterBar();
    wireControls();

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

          // Small text cue (✗ or ?) shown on squares flagged by Check, for colour-blind players.
          const mark = document.createElement('span');
          mark.className = 'mark';
          box.appendChild(mark);

          box.setAttribute('role', 'button');
          box.addEventListener('click', () => onSquareClick(r, c));
          cellEls[r][c] = { box, letter, mark };
        }
        els.grid.appendChild(box);
      }
    }
  }

  // The on-screen keyboard, in QWERTY order. Each key can be tapped any number of times.
  // The last row ends with ⌫ (clear the selected square). The ? hint button is in the top bar.
  const KEY_ROWS = [
    ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
    ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
    ['Z', 'X', 'C', 'V', 'B', 'N', 'M', '⌫'],
  ];

  function buildLetterBar() {
    for (const keys of KEY_ROWS) {
      const row = document.createElement('div');
      row.className = 'key-row';
      for (const key of keys) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'letter-key';
        button.textContent = key;
        if (key === '⌫') {
          button.setAttribute('aria-label', 'Clear square');
          button.addEventListener('click', backspace);
        } else {
          button.setAttribute('aria-label', `Letter ${key}`);
          button.addEventListener('click', () => typeLetter(key));
        }
        row.appendChild(button);
      }
      els.letterBar.appendChild(row);
    }
  }

  function wireControls() {
    els.prevClue.addEventListener('click', () => stepWord(-1));
    els.nextClue.addEventListener('click', () => stepWord(1));
    els.checkBtn.addEventListener('click', checkAnswers);
    els.hintBtn.addEventListener('click', revealLetter);
    els.currentRef.addEventListener('click', openVerse);
    els.verseClose.addEventListener('click', () => els.verseDialog.close());

    // Tapping the dark area outside the popup closes it. (The popup's content
    // sits in an inner box, so taps inside it have a different target.)
    els.verseDialog.addEventListener('click', (event) => {
      if (event.target === els.verseDialog) els.verseDialog.close();
    });

    // Closing the popup, by any method, returns focus to the reference link.
    // Escape closes the popup natively; the browser keeps focus inside it while open.
    els.verseDialog.addEventListener('close', () => {
      if (verseOpener) verseOpener.focus();
    });

    // Physical keyboard (laptops, tablets with a keyboard attached).
    document.addEventListener('keydown', onKey);
  }

  // Opens the popup with the NET text for the active clue's reference.
  function openVerse() {
    const w = currentWord();
    if (!w) return;
    verseOpener = els.currentRef;

    els.verseTitle.textContent = w.reference;
    els.verseBody.textContent = '';

    if (!w.verses || w.verses.length === 0) {
      // TODO: verse text missing for this reference. Add it to the puzzle data before release.
      const missing = document.createElement('p');
      missing.textContent = 'Verse text is not available yet.';
      els.verseBody.appendChild(missing);
    }

    // A clue can cover more than one passage (e.g. "Jonah 1:1-3, 17").
    for (const passage of w.verses || []) {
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

    // TODO: confirm the NET Bible link format before release.
    els.readMore.href = `https://netbible.org/bible/${encodeURIComponent(w.reference)}`;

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

  // "Check": marks wrong and empty squares in red. Marks appear only after this
  // button is tapped, never while typing. If every square is right, the puzzle
  // is completed and a success message is shown.
  function checkAnswers() {
    const { rows, cols } = puzzle.size;
    const marks = makeTable(rows, cols, () => false);
    let wrong = 0;
    let empty = 0;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (puzzle.grid[r][c] === '#') continue;
        if (!entries[r][c]) {
          marks[r][c] = true;
          empty++;
        } else if (entries[r][c] !== puzzle.grid[r][c]) {
          marks[r][c] = true;
          wrong++;
        }
      }
    }

    if (wrong === 0 && empty === 0) {
      flagged = null;
      checkSolved();   // saves the completion if it is not already saved
      updateView();    // shows the "Puzzle complete" message
      return;
    }

    flagged = marks;
    updateView();      // draws the red marks
    const squares = (n) => (n === 1 ? '1 square' : `${n} squares`);
    setStatus(`Not finished yet: ${squares(wrong)} wrong, ${squares(empty)} empty.`);
  }

  function setStatus(text) {
    els.status.textContent = text;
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

  // Tapping a square selects it and keeps the current direction where possible.
  // Tapping the selected square again switches across/down. Tapping never clears a
  // letter, so a letter shared by two words is safe; use ⌫ to clear.
  function onSquareClick(r, c) {
    if (selected && selected.r === r && selected.c === c) {
      direction = pickDirection(r, c, otherDirection(direction));
    } else {
      selected = { r, c };
      direction = pickDirection(r, c, direction);
    }
    updateView();
  }

  // The ? key: fills the selected square with its correct letter.
  function revealLetter() {
    if (!selected) {
      setStatus('Tap a square first, then tap ?');
      return;
    }
    const { r, c } = selected;
    if (entries[r][c] === puzzle.grid[r][c]) return;   // already correct
    markStarted();
    entries[r][c] = puzzle.grid[r][c];
    moveInWord(1);
    updateView();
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

  // ---------- Typing ----------

  // The timer starts at the first letter, not when the page opens.
  function markStarted() {
    if (startedAt === null) startedAt = Date.now();
  }

  // Puts a letter in the selected square and moves on along the word.
  function typeLetter(letter) {
    if (!selected) return;
    markStarted();
    entries[selected.r][selected.c] = letter;
    moveInWord(1);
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

  // Physical keyboard. Letters, Backspace, arrows, Tab and Space.
  function onKey(event) {
    if (!puzzle || !selected) return;
    if (els.verseDialog.open) return;                       // popup has its own keys
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    // Let Enter and Space activate a focused button (for example Check or an arrow).
    if (event.target && event.target.tagName === 'BUTTON' && (event.key === ' ' || event.key === 'Enter')) {
      return;
    }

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
      // Tab moves to the next word (Shift+Tab to the previous one).
      event.preventDefault();
      stepWord(event.shiftKey ? -1 : 1);
    } else if (event.key === ' ') {
      // Space flips between across and down.
      event.preventDefault();
      if (cellWords[selected.r][selected.c][otherDirection(direction)]) {
        direction = otherDirection(direction);
        updateView();
      }
    }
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

        // Red marks: only squares flagged by the last Check that are still wrong or empty.
        const flaggedNow = !!flagged && flagged[r][c] && entries[r][c] !== puzzle.grid[r][c];
        const emptyNow = flaggedNow && !entries[r][c];
        cell.box.classList.toggle('flag-wrong', flaggedNow && !emptyNow);
        cell.box.classList.toggle('flag-empty', emptyNow);
        cell.mark.textContent = emptyNow ? '?' : flaggedNow ? '✗' : '';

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

    checkSolved();

    // The active clue, with its reference as a link.
    els.currentClue.textContent = w ? `${w.number} ${w.direction}: ${w.clue}` : '';
    els.currentRef.textContent = w ? w.reference : '';
    els.currentRef.hidden = !w;

    // A completed puzzle shows its success message. Other status messages
    // (from Check) are cleared by the next move or letter.
    if (wasSolved && lastSolve) {
      setStatus(
        `Puzzle complete! Time: ${formatTime(lastSolve.seconds)}. Best: ${formatTime(lastSolve.best)}`
      );
    } else {
      setStatus('');
    }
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
