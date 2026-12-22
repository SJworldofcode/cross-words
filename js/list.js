// list.js
// Shows all puzzles on index.html, with which ones are complete and the best times.
// The puzzle list comes from data/puzzles/index.json (written by tools/generate.js).

(function () {
  'use strict';

  const summaryEl = document.getElementById('summary');
  const listEl = document.getElementById('puzzle-list');
  const resetBtn = document.getElementById('reset');

  let puzzles = [];

  start();

  async function start() {
    try {
      const response = await fetch('data/puzzles/index.json');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      puzzles = await response.json();
    } catch (err) {
      summaryEl.textContent = `Could not load the puzzle list. (${err.message})`;
      return;
    }
    render();
  }

  // Draws the list from the puzzle index and the saved progress.
  function render() {
    const saved = Progress.getAll();
    listEl.textContent = '';   // clear old items
    let completeCount = 0;

    for (const p of puzzles) {
      const entry = saved[p.id];
      const complete = !!entry && entry.status === 'complete';
      if (complete) completeCount++;

      const item = document.createElement('li');
      item.className = 'puzzle-item' + (complete ? ' is-complete' : '');

      const link = document.createElement('a');
      link.href = `play.html?id=${encodeURIComponent(p.id)}`;
      link.className = 'puzzle-link';

      const title = document.createElement('span');
      title.className = 'puzzle-title';
      title.textContent = p.title;

      const theme = document.createElement('span');
      theme.className = 'puzzle-theme';
      theme.textContent = p.theme;

      const status = document.createElement('span');
      status.className = 'puzzle-status';
      status.textContent = complete
        ? `Complete. Best time: ${formatTime(entry.bestTime)}`
        : 'Not yet solved';

      link.append(title, theme, status);
      item.appendChild(link);
      listEl.appendChild(item);
    }

    summaryEl.textContent = `${completeCount} of ${puzzles.length} puzzles complete`;
  }

  // When the browser's Back button returns to this page, it can show an old copy
  // of the list. Redraw it each time the page is shown, so completions appear.
  window.addEventListener('pageshow', () => {
    if (puzzles.length) render();
  });

  // Clears all saved progress after the player confirms.
  resetBtn.addEventListener('click', () => {
    if (!window.confirm('Clear all saved progress on this device?')) return;
    Progress.reset();
    render();
  });

  // Formats seconds as m:ss, e.g. 83 -> "1:23".
  function formatTime(totalSeconds) {
    const m = Math.floor(totalSeconds / 60);
    const s = String(totalSeconds % 60).padStart(2, '0');
    return `${m}:${s}`;
  }
})();
