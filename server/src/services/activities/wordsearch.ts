// Word search generator with seeded randomness (reproducible) and difficulty-based directions.
export interface WsPlacement { word: string; row: number; col: number; dr: number; dc: number }
export interface WordSearch { size: number; grid: string[]; placements: WsPlacement[]; words: string[]; dropped: string[] }

function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }

export function makeWordSearch(words: string[], difficulty: "easy" | "medium" | "hard" = "medium", seed = 42): WordSearch {
  const ws = [...new Set(words.map((w) => w.toUpperCase().replace(/[^A-Z]/g, "")).filter((w) => w.length >= 3 && w.length <= 14))].slice(0, 14);
  const size = Math.max(10, Math.min(16, Math.max(...ws.map((w) => w.length), 0) + (difficulty === "hard" ? 4 : 2)));
  const dirs = difficulty === "easy" ? [[0, 1], [1, 0]] : difficulty === "medium" ? [[0, 1], [1, 0], [1, 1], [-1, 1]] : [[0, 1], [1, 0], [1, 1], [-1, 1], [0, -1], [-1, 0], [-1, -1], [1, -1]];
  const rand = rng(seed);
  const g: string[][] = Array.from({ length: size }, () => Array(size).fill(""));
  const placements: WsPlacement[] = [], dropped: string[] = [];
  for (const w of ws.sort((a, b) => b.length - a.length)) {
    let ok = false;
    for (let t = 0; t < 300 && !ok; t++) {
      const [dr, dc] = dirs[Math.floor(rand() * dirs.length)];
      const r = Math.floor(rand() * size), c = Math.floor(rand() * size);
      const er = r + dr * (w.length - 1), ec = c + dc * (w.length - 1);
      if (er < 0 || ec < 0 || er >= size || ec >= size) continue;
      let fits = true;
      for (let i = 0; i < w.length; i++) { const x = g[r + dr * i][c + dc * i]; if (x && x !== w[i]) { fits = false; break; } }
      if (!fits) continue;
      for (let i = 0; i < w.length; i++) g[r + dr * i][c + dc * i] = w[i];
      placements.push({ word: w, row: r, col: c, dr, dc }); ok = true;
    }
    if (!ok) dropped.push(w);
  }
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const grid = g.map((row) => row.map((x) => x || A[Math.floor(rand() * 26)]).join(""));
  return { size, grid, placements, words: placements.map((p) => p.word), dropped };
}

/** Verify a claimed find: the cells from (r,c) in direction must spell the word. */
export function verifyFind(ws: { grid: string[]; words: string[] }, word: string, cells: [number, number][]) {
  const w = word.toUpperCase();
  if (!ws.words.includes(w) || cells.length !== w.length) return false;
  const s = cells.map(([r, c]) => ws.grid[r]?.[c] ?? "").join("");
  if (s !== w) return false;
  const dr = Math.sign(cells[1][0] - cells[0][0]), dc = Math.sign(cells[1][1] - cells[0][1]);
  return cells.every(([r, c], i) => r === cells[0][0] + dr * i && c === cells[0][1] + dc * i);
}
