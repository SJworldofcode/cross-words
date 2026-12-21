// progress.js
// Saves which puzzles are complete, in this browser only (localStorage).
// Only the puzzle id, its status, and the best time in seconds are stored.
// Nothing about the child is stored.
//
// Saved shape:
//   { "version": 1, "puzzles": { "puzzle-001": { "status": "complete", "bestTime": 83 } } }

const Progress = (function () {
  'use strict';

  const KEY = 'bibleCrossword.progress';

  // Reads all saved puzzles. Returns {} if nothing is saved or storage is blocked.
  function readAll() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return {};
      const data = JSON.parse(raw);
      return data && typeof data.puzzles === 'object' ? data.puzzles : {};
    } catch (err) {
      return {};
    }
  }

  function writeAll(puzzles) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ version: 1, puzzles }));
    } catch (err) {
      // Storage may be full or blocked (e.g. private browsing). Progress just is not saved.
    }
  }

  return {
    // All saved puzzles, keyed by id.
    getAll: readAll,

    isComplete(id) {
      const entry = readAll()[id];
      return !!entry && entry.status === 'complete';
    },

    // Marks a puzzle complete. Keeps the faster of the old and new times.
    // Returns the best time, in seconds.
    markComplete(id, seconds) {
      const all = readAll();
      const previous = all[id];
      const best =
        previous && typeof previous.bestTime === 'number'
          ? Math.min(previous.bestTime, seconds)
          : seconds;
      all[id] = { status: 'complete', bestTime: best };
      writeAll(all);
      return best;
    },

    // Clears all saved progress.
    reset() {
      try {
        localStorage.removeItem(KEY);
      } catch (err) {
        // Nothing to clear if storage is blocked.
      }
    },
  };
})();
