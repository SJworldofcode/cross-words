// lib/verses.js
// Looks up the NET Bible text for each clue's reference and stores it in the
// puzzle, so the website can show it without calling any outside service.
//
// Text is fetched from the public NET API (labs.bible.org) and cached in
// tools/cache/net-verses.json. Re-running the generator only fetches references
// that are not in the cache yet.

const fs = require('fs');
const path = require('path');

const CACHE_FILE = path.join(__dirname, '..', 'cache', 'net-verses.json');
const API = 'https://labs.bible.org/api/';
const PAUSE_MS = 300;   // short pause between requests, to be polite to the service

// TODO: confirm NET Bible's terms of use (and this credit wording) before release.
// Verse text is stored in the puzzle files, so it is published with the site.
// Credit shown with every verse. Check the exact wording against NET's current terms.
const ATTRIBUTION =
  'Scripture quoted from the NET Bible® copyright ©1996-2019 by Biblical Studies Press, L.L.C. netbible.com. All rights reserved.';

// Turns a reference like "Jonah 1:1-3, 17" or "Exodus 19:20; 20:1-17" into
// a list of ranges: { book, chapter, start, end }.
// Throws an error if the reference cannot be read.
function parseReference(reference) {
  const parts = reference.split(';').map((p) => p.trim());
  const first = parts[0].match(/^(.+?)\s+(\d+):(.+)$/);
  if (!first) throw new Error(`cannot read reference "${reference}"`);

  const book = first[1];
  const ranges = [];
  let chapter = Number(first[2]);
  let verseParts = first[3];

  for (let i = 0; i < parts.length; i++) {
    if (i > 0) {
      // Later parts start with "chapter:verses", e.g. "20:1-17".
      const m = parts[i].match(/^(\d+):(.+)$/);
      if (!m) throw new Error(`cannot read reference "${reference}"`);
      chapter = Number(m[1]);
      verseParts = m[2];
    }
    // Verse parts are separated by commas, e.g. "1-3, 17".
    for (const item of verseParts.split(',').map((s) => s.trim())) {
      const m = item.match(/^(\d+)(?:-(\d+))?$/);
      if (!m) throw new Error(`cannot read verses in "${reference}"`);
      const start = Number(m[1]);
      const end = m[2] ? Number(m[2]) : start;
      if (end < start) throw new Error(`verse range goes backwards in "${reference}"`);
      ranges.push({ book, chapter, start, end });
    }
  }
  return ranges;
}

// Readable label for one range, e.g. "Jonah 1:1-3".
function labelOf(range) {
  const verses = range.start === range.end ? `${range.start}` : `${range.start}-${range.end}`;
  return `${range.book} ${range.chapter}:${verses}`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Downloads one range from the API. Returns [{ number, text }].
async function fetchRange(range) {
  const label = labelOf(range);
  const response = await fetch(`${API}?passage=${encodeURIComponent(label)}&type=json`);
  if (!response.ok) throw new Error(`NET lookup failed for ${label} (HTTP ${response.status})`);
  const data = await response.json();

  const expected = range.end - range.start + 1;
  if (!Array.isArray(data) || data.length !== expected) {
    throw new Error(`NET lookup for ${label} returned ${Array.isArray(data) ? data.length : 0} verse(s), expected ${expected}`);
  }
  return data.map((v) => ({ number: Number(v.verse), text: String(v.text).trim() }));
}

// Reads the cache file, or returns an empty cache.
function loadCache() {
  try {
    return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
  } catch (err) {
    return {};
  }
}

function saveCache(cache) {
  fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2) + '\n');
}

// Adds word.verses to every word in the puzzle:
//   [ { reference: "Jonah 1:1-3", verses: [ { number: 1, text: "..." }, ... ] }, ... ]
// Words with several references (e.g. "Jonah 1:1-3, 17") get one entry per range.
async function attachVerses(puzzle, cache) {
  for (const word of puzzle.words) {
    const passages = [];
    for (const range of parseReference(word.reference)) {
      const key = labelOf(range);
      if (!cache[key]) {
        cache[key] = await fetchRange(range);
        await sleep(PAUSE_MS);
      }
      passages.push({ reference: key, verses: cache[key] });
    }
    word.verses = passages;
  }
}

module.exports = { attachVerses, parseReference, loadCache, saveCache, ATTRIBUTION };
