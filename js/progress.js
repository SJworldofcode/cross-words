// progress.js
// Saves which puzzles are complete, in this browser only (localStorage).
// Each puzzle has its own key, built from its ID, e.g. "bibleCrossword.puzzle.puzzle-001".
// Each key holds only { "status": "complete", "bestTime": 83 }.
// Nothing about the child is stored.
//
// Older versions stored every puzzle under one shared key, "bibleCrossword.progress".
// Those entries are copied into the per-puzzle keys the first time each puzzle is read.
// The old key is left in place until Reset progress is pressed.

const Progress = (function () {
  'use strict';

  const PREFIX = 'bibleCrossword.puzzle.';
  const LEGACY_KEY = 'bibleCrossword.progress';

  function keyFor(id) {
    return PREFIX + id;
  }

  // Reads the old shared key. Returns {} if it is missing or unreadable.
  function readLegacy() {
    try {
      const raw = localStorage.getItem(LEGACY_KEY);
      if (!raw) return {};
      const data = JSON.parse(raw);
      return data && typeof data.puzzles === 'object' ? data.puzzles : {};
    } catch (err) {
      return {};
    }
  }

  function writeOne(id, entry) {
    try {
      localStorage.setItem(keyFor(id), JSON.stringify(entry));
    } catch (err) {
      // Storage may be full or blocked (e.g. private browsing). Progress just is not saved.
    }
  }

  // Returns the saved entry for one puzzle, or null if it has none.
  function readOne(id) {
    try {
      const raw = localStorage.getItem(keyFor(id));
      if (raw) {
        const entry = JSON.parse(raw);
        return entry && entry.status ? entry : null;
      }
    } catch (err) {
      return null;
    }

    // No per-puzzle entry yet: copy one over from the old shared key, if present.
    const legacy = readLegacy()[id];
    if (legacy && legacy.status) {
      writeOne(id, { status: legacy.status, bestTime: legacy.bestTime });
      return { status: legacy.status, bestTime: legacy.bestTime };
    }
    return null;
  }

  return {
    // Saved entry for one puzzle, or null.
    get: readOne,

    isComplete(id) {
      const entry = readOne(id);
      return !!entry && entry.status === 'complete';
    },

    // Marks a puzzle complete. Keeps the faster of the old and new times.
    // Returns the best time, in seconds.
    markComplete(id, seconds) {
      const previous = readOne(id);
      const best =
        previous && typeof previous.bestTime === 'number'
          ? Math.min(previous.bestTime, seconds)
          : seconds;
      writeOne(id, { status: 'complete', bestTime: best });
      return best;
    },

    // Clears all saved progress: every per-puzzle key and the old shared key.
    reset() {
      try {
        const keys = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && (key.startsWith(PREFIX) || key === LEGACY_KEY)) keys.push(key);
        }
        for (const key of keys) localStorage.removeItem(key);
      } catch (err) {
        // Nothing to clear if storage is blocked.
      }
    },
  };
})();
