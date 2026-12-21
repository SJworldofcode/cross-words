// generate.js
// Builds puzzle JSON files from the word lists in tools/source/.
//
// Run from the project root:
//   node tools/generate.js
//
// Output:
//   data/puzzles/puzzle-XXX.json   (used by the website)
//   tools/output/puzzle-XXX.txt    (text view to check the grid by eye)

const fs = require('fs');
const path = require('path');
const { buildPuzzle } = require('./lib/layout');
const { validatePuzzle } = require('./lib/validate');
const { attachVerses, loadCache, saveCache } = require('./lib/verses');

const SOURCE_DIR = path.join(__dirname, 'source');
const PUZZLE_DIR = path.join(__dirname, '..', 'data', 'puzzles');
const TEXT_DIR = path.join(__dirname, 'output');

// Writes the puzzle as JSON with each grid row on one line, so it is easy to read.
function toJsonText(p) {
  const line = (v) => JSON.stringify(v);
  return `{
  "id": ${line(p.id)},
  "title": ${line(p.title)},
  "theme": ${line(p.theme)},
  "size": ${line(p.size)},
  "grid": [
${p.grid.map((row) => '    ' + line(row)).join(',\n')}
  ],
  "words": [
${p.words.map((w) => '    ' + line(w)).join(',\n')}
  ],
  "letterBank": ${line(p.letterBank)}
}
`;
}

// Human-readable view: the grid, then the clue lists.
function renderText(p) {
  const out = [];
  out.push(`${p.id}: ${p.title}  [theme: ${p.theme}]  ${p.size.rows}x${p.size.cols}`);
  out.push('');
  for (const row of p.grid) {
    out.push(row.map((ch) => (ch === '#' ? '#' : ch)).join(' '));
  }
  out.push('');
  for (const dir of ['across', 'down']) {
    out.push(dir.toUpperCase() + ':');
    for (const w of p.words.filter((x) => x.direction === dir)) {
      out.push(
        `  ${w.number}. ${w.answer} (row ${w.row + 1}, col ${w.col + 1}) - ${w.clue} [${w.reference}]`
      );
    }
    out.push('');
  }
  const cells = p.grid.flat().filter((ch) => ch !== '#').length;
  out.push(`Letter bank: ${p.letterBank.length} letters (${cells} needed + ${cells} decoys)`);
  return out.join('\n') + '\n';
}

async function main() {
  fs.mkdirSync(PUZZLE_DIR, { recursive: true });
  fs.mkdirSync(TEXT_DIR, { recursive: true });

  const files = fs
    .readdirSync(SOURCE_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort();

  let failures = 0;
  const built = [];   // entries for index.json
  const verseCache = loadCache();   // NET verse text already downloaded
  for (const file of files) {
    const source = JSON.parse(fs.readFileSync(path.join(SOURCE_DIR, file), 'utf8'));

    let puzzle;
    try {
      puzzle = buildPuzzle(source);
    } catch (err) {
      console.error(`FAILED ${file}: ${err.message}`);
      failures++;
      continue;
    }

    // Look up the NET verse text for each clue's reference.
    try {
      await attachVerses(puzzle, verseCache);
    } catch (err) {
      console.error(`FAILED ${file} (verse text): ${err.message}`);
      failures++;
      continue;
    }

    const problems = validatePuzzle(puzzle);
    if (problems.length) {
      console.error(`FAILED ${file} validation:`);
      for (const problem of problems) console.error('  - ' + problem);
      failures++;
      continue;
    }

    const text = renderText(puzzle);
    fs.writeFileSync(path.join(PUZZLE_DIR, `${puzzle.id}.json`), toJsonText(puzzle));
    fs.writeFileSync(path.join(TEXT_DIR, `${puzzle.id}.txt`), text);
    console.log(text);
    built.push({ id: puzzle.id, title: puzzle.title, theme: puzzle.theme });
  }

  // The puzzle list page reads this small index, so it does not need to load every puzzle.
  built.sort((a, b) => a.id.localeCompare(b.id));
  fs.writeFileSync(path.join(PUZZLE_DIR, 'index.json'), JSON.stringify(built, null, 2) + '\n');

  saveCache(verseCache);   // keep any verses downloaded this run, even if a puzzle failed

  if (failures) {
    console.error(`${failures} puzzle(s) failed. See messages above.`);
    process.exit(1);
  }
  console.log(`OK: ${files.length} puzzle(s) built and validated.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
