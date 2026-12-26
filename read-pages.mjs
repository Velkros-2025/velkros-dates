// Turns a company's shutdown page into a plain list: { model: { d: "2027-01-14", to: ["new-model"], swap } }
const MONTHS = "january february march april may june july august september october november december".split(" ");
export function readDate(text) {
  const m = text.replace(/[*_]/g, "").trim().match(/^([A-Za-z]{3,9})\.? (\d{1,2}), (\d{4})$/);
  const month = m ? MONTHS.findIndex((x) => x.startsWith(m[1].toLowerCase())) : -1;
  return month < 0 ? null : `${m[3]}-${String(month + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}
const tidy = (html) => html.replace(/<code[^>]*>([\s\S]*?)<\/code>/g, "`$1`").replace(/<[^>]+>/g, "")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

// Every table on the page, in order, plus the text that follows it. Works for both markdown and HTML tables.
export function readTables(page) {
  const found = [];
  for (const t of page.matchAll(/<table[\s\S]*?<\/table>/g)) {
    const rows = [...t[0].matchAll(/<tr[\s>][\s\S]*?<\/tr>/g)].map((r) => [...r[0].matchAll(/<(th|td)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g)].map((c) => tidy(c[2])));
    found.push({ at: t.index, end: t.index + t[0].length, rows });
  }
  for (const t of page.matchAll(/(?:^[ \t]*\|.*\|[ \t]*(?:\r?\n|$)){3,}/gm)) {
    const rows = t[0].trim().split(/\r?\n/).map((l) => l.trim().slice(1, -1).split(/(?<!\\)\|/).map(tidy));
    if (rows[1].every((c) => /^:?-+:?$/.test(c))) rows.splice(1, 1);
    found.push({ at: t.index, end: t.index + t[0].length, rows });
  }
  found.sort((a, b) => a.at - b.at);
  return found.map((t, i) => ({ rows: t.rows, after: page.slice(t.end, found[i + 1] ? found[i + 1].at : t.end + 2000) }));
}

// Model names are in code marks. A name needs a dash or a number, so plain words like "ada" can't match people's text.
const names = (cell) => [...cell.matchAll(/`([a-z0-9][\w.\-]*)(?: \([^)`]*\))?`/gi)].map((m) => m[1]).filter((n) => /[-\d]/.test(n));

export function readPage(page) {
  const models = {}, seen = new Set();
  for (const { rows, after } of readTables(page)) {
    const head = rows[0].map((h) => h.toLowerCase()), col = (re) => head.findIndex((h) => re.test(h));
    const date = col(/(shutdown|retirement) date/), model = col(/model/), to = col(/replacement/);
    if (date < 0 || model < 0) continue; // not a list of models, for example endpoints or settings
    const here = [];
    for (const r of rows.slice(1)) {
      const d = readDate(r[date] || ""), reply = r[to] || "";
      for (const id of names(r[model] || "")) {
        seen.add(id);
        const swap = /requests? to `[^`]+`[^.]*\broutes? to|automatically routes?\b/i.test(reply);
        if (!d) { if (swap) models[id] = { ...models[id], d: null, to: names(reply.split("(")[0]), swap: 1 }; continue; }
        const now = { d, to: names(reply.split("(")[0]), ...(swap ? { swap: 1 } : {}) }, had = models[id];
        here.push(id);
        // Listed twice: keep the one that names a replacement, or else the later date.
        if (had && had.d && (had.to.length && !now.to.length || !!had.to.length === !!now.to.length && had.d >= d)) continue;
        models[id] = now;
      }
    }
    // Anthropic: "This retirement includes `claude-opus-4-5`, the same model's ID without a date."
    for (const m of after.matchAll(/retirement includes `([^`]+)`/g)) {
      const full = here.find((id) => id.startsWith(m[1] + "-"));
      if (full) { models[m[1]] = { ...models[full] }; seen.add(m[1]); }
    }
  }
  return { models, seen };
}
