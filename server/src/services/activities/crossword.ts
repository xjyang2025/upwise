// Crossword layout: greedy placement maximising intersections, with strict adjacency rules.
export interface CwInput { id: string; answer: string; clue: string; source?: string }
export interface CwEntry extends CwInput { row: number; col: number; dir: "across" | "down"; number: number }
export interface Crossword { rows: number; cols: number; entries: CwEntry[]; dropped: CwInput[] }

const N = 40;
/** Letters only, without accents: "école" fills in as ECOLE. */
export const cwAnswer = (s: string) => s.toUpperCase().replace(/Œ/g, "OE").replace(/Æ/g, "AE").normalize("NFD").replace(/[^A-Z]/g, "");

export function layoutCrossword(words: CwInput[], maxWords = 14): Crossword {
  const list = words.map((w) => ({ ...w, answer: cwAnswer(w.answer) })).filter((w) => w.answer.length >= 3 && w.answer.length <= 15)
    .sort((a, b) => b.answer.length - a.answer.length).slice(0, maxWords + 6);
  const grid: (string | null)[][] = Array.from({ length: N }, () => Array(N).fill(null));
  const placed: (CwInput & { row: number; col: number; dir: "across" | "down" })[] = [];
  const dropped: CwInput[] = [];
  const at = (r: number, c: number) => (r >= 0 && c >= 0 && r < N && c < N ? grid[r][c] : null);

  const canPlace = (w: string, r: number, c: number, dir: "across" | "down") => {
    const dr = dir === "down" ? 1 : 0, dc = dir === "across" ? 1 : 0;
    if (r < 0 || c < 0 || r + dr * (w.length - 1) >= N || c + dc * (w.length - 1) >= N) return -1;
    if (at(r - dr, c - dc) || at(r + dr * w.length, c + dc * w.length)) return -1;
    let cross = 0;
    for (let i = 0; i < w.length; i++) {
      const rr = r + dr * i, cc = c + dc * i, cur = grid[rr][cc];
      if (cur) { if (cur !== w[i]) return -1; cross++; continue; }
      // perpendicular neighbours must be empty for non-crossing cells
      if (at(rr + dc, cc + dr) || at(rr - dc, cc - dr)) return -1;
    }
    return cross;
  };
  const put = (w: CwInput, r: number, c: number, dir: "across" | "down") => {
    for (let i = 0; i < w.answer.length; i++) grid[r + (dir === "down" ? i : 0)][c + (dir === "across" ? i : 0)] = w.answer[i];
    placed.push({ ...w, row: r, col: c, dir });
  };

  for (const w of list) {
    if (placed.length >= maxWords) break;
    if (!placed.length) { put(w, Math.floor(N / 2), Math.floor((N - w.answer.length) / 2), "across"); continue; }
    let best: { r: number; c: number; dir: "across" | "down"; score: number } | null = null;
    for (const p of placed) for (let i = 0; i < p.answer.length; i++) for (let j = 0; j < w.answer.length; j++) {
      if (p.answer[i] !== w.answer[j]) continue;
      const dir = p.dir === "across" ? "down" : "across";
      const pr = p.row + (p.dir === "down" ? i : 0), pc = p.col + (p.dir === "across" ? i : 0);
      const r = dir === "down" ? pr - j : pr, c = dir === "across" ? pc - j : pc;
      const x = canPlace(w.answer, r, c, dir);
      if (x < 1) continue;
      const centre = Math.abs(r - N / 2) + Math.abs(c - N / 2);
      const score = x * 10 - centre * 0.1;
      if (!best || score > best.score) best = { r, c, dir, score };
    }
    if (best) put(w, best.r, best.c, best.dir); else dropped.push(w);
  }
  for (const w of list.slice(placed.length + dropped.length)) dropped.push(w);
  if (!placed.length) return { rows: 0, cols: 0, entries: [], dropped };

  // Crop and number
  let r0 = N, c0 = N, r1 = 0, c1 = 0;
  for (const p of placed) {
    r0 = Math.min(r0, p.row); c0 = Math.min(c0, p.col);
    r1 = Math.max(r1, p.row + (p.dir === "down" ? p.answer.length - 1 : 0)); c1 = Math.max(c1, p.col + (p.dir === "across" ? p.answer.length - 1 : 0));
  }
  const starts = [...new Set(placed.map((p) => `${p.row - r0},${p.col - c0}`))].map((k) => k.split(",").map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const num = new Map(starts.map(([r, c], i) => [`${r},${c}`, i + 1]));
  const entries = placed.map((p) => ({ ...p, row: p.row - r0, col: p.col - c0, number: num.get(`${p.row - r0},${p.col - c0}`)! }))
    .sort((a, b) => a.number - b.number || (a.dir === "across" ? -1 : 1));
  return { rows: r1 - r0 + 1, cols: c1 - c0 + 1, entries, dropped };
}
