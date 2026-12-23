// On a phone a table's rows turn into cards (see .tbl in index.css). Each cell then needs its column's name beside it,
// and screen readers need to be told that it is still a table. This keeps both up to date for every .tbl on the page.
const label = () => {
  for (const tb of document.querySelectorAll<HTMLTableElement>("table.tbl:not(.tbl-wide)")) {
    const heads = [...(tb.tHead?.rows[0]?.cells ?? [])].map((c) => c.textContent?.trim() ?? "");
    if (tb.getAttribute("role") !== "table") tb.setAttribute("role", "table");
    for (const row of tb.tBodies[0]?.rows ?? []) {
      if (!row.hasAttribute("role")) row.setAttribute("role", "row");
      [...row.cells].forEach((c, i) => {
        if (!c.hasAttribute("role")) c.setAttribute("role", "cell");
        const h = c.colSpan > 1 ? "" : heads[i] ?? "";
        if ((c.getAttribute("data-label") ?? "") !== h) { if (h) c.setAttribute("data-label", h); else c.removeAttribute("data-label"); }
      });
    }
  }
};
export function watchTables() {
  let due = 0;
  const soon = () => { if (!due) due = requestAnimationFrame(() => { due = 0; label(); }); };
  new MutationObserver(soon).observe(document.body, { childList: true, subtree: true, characterData: true });
  soon();
}
