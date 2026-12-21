# Bible Crossword

A kid-friendly crossword game with Bible trivia. It is a plain website: no server, no login. Each puzzle has clues, and every clue has a Bible reference to look up.

- Play: open `index.html` (the puzzle list) or `play.html?id=puzzle-001`.
- Progress is saved in the player's own browser only. Nothing about the child is stored.

## Project layout

| Path | What it is |
| --- | --- |
| `index.html` | Puzzle list page |
| `play.html` | Puzzle page |
| `css/play.css` | All styles |
| `js/play.js` | Puzzle page: grid, typing, letter bank, solve check |
| `js/list.js` | Puzzle list page |
| `js/progress.js` | Saves completed puzzles and best times (localStorage) |
| `data/puzzles/*.json` | The puzzles the site loads. **Generated, do not edit by hand.** |
| `data/puzzles/index.json` | List of puzzles for the list page. **Generated.** |
| `tools/source/*.json` | Word lists, clues, and references. **Edit these.** |
| `tools/generate.js` | Builds the puzzle files from the word lists |
| `tools/lib/layout.js` | Places the words on the 15x15 grid |
| `tools/lib/validate.js` | Checks every puzzle before it is saved |
| `tools/serve.js` | Tiny local web server for testing |
| `vercel.json` | Vercel settings (static site) |

## Running it on your computer

You need Node.js (the LTS version) from https://nodejs.org. Node is only needed for the generator and the test server. The website itself is plain files.

1. Open a terminal in the project folder.
2. Start the server: `node tools/serve.js`
3. Open http://localhost:8000 in your browser. Press Ctrl+C in the terminal to stop.

You can open the site through the server only. Opening the HTML files directly will not load the puzzles.

## Adding or editing a puzzle

Each puzzle is one file in `tools/source/`, for example `puzzle-004.json`:

```json
{
  "id": "puzzle-004",
  "title": "Twelve Tribes",
  "theme": "characters",
  "words": [
    { "answer": "NOAH", "clue": "Built a big ark to save his family and the animals", "reference": "Genesis 6:13-22" },
    { "answer": "RUTH", "clue": "Loyal woman who said, \"Where you go, I will go\"", "reference": "Ruth 1:16" }
  ]
}
```

Rules:
- `id` must look like `puzzle-004` (three digits) and be unique.
- `theme` is `characters`, `locations`, or `themes`.
- `answer` is 3 or more letters, A to Z only, with no spaces. Each answer must be unique within the puzzle.
- `clue` should be short, simple, and accurate for children.
- `reference` is the book, chapter, and verse, for example `Exodus 3:10`.
- Use `"` inside text by writing `\"`.

Words must share letters where they cross, and the layout is automatic. If a puzzle has too many long words to fit, the generator says so. Remove a word or shorten it, then run again.

## Rebuilding the puzzles

After any change in `tools/source/`, run:

```
node tools/generate.js
```

It does three things:
1. Builds a 15x15 grid for each word list, trying many layouts and keeping the most interlocked one.
2. Checks every puzzle. If any check fails, it prints the problem and does not save that puzzle.
3. Writes `data/puzzles/*.json`, `data/puzzles/index.json`, and text previews in `tools/output/`. Open a `.txt` file there to check the grid by eye.

If the generator prints `FAILED`, fix the word list named in the message and run it again.

## Checking the Bible references

**Every clue and reference must be checked against a Bible translation before children see it.** The current sample puzzles were written from memory and still need that check. If you are not sure about a reference, write `TODO` in its place and check it later. Do not guess.

## Putting it on the web with Vercel

1. Create a GitHub repository and push this project to it.
2. In Vercel, choose "Add New Project" and import the GitHub repository.
3. Framework preset: "Other". Build command: leave empty. Output directory: leave empty (the project root).
4. Click Deploy. Vercel gives you a web address, and each push to GitHub updates the site.

Before deploying, rerun `node tools/generate.js` and commit the updated `data/puzzles/` files. Vercel does not run the generator; it serves the files already in the repository.

## Resetting progress

On the puzzle list page, press "Reset progress". This clears saved progress on that device only.

## Notes

- The puzzle files include the answers, as is normal for this kind of game. Anyone can view them.
- `tools/` is included in the website but contains nothing private.
