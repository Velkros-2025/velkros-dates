// Compares what a company's page says with our list. Never deletes a model just because a page stopped mentioning it.
const DAY = 864e5;
export function compare(list, company, page, today) {
  const next = structuredClone(list), changes = [];
  const ours = Object.entries(list).filter(([, m]) => m.p === company);
  const missing = ours.filter(([id]) => !page.seen.has(id)).map(([id]) => id);
  const dated = Object.values(page.models).filter((m) => m.d).length;
  // If the page suddenly looks very different, it was probably redesigned. Stop instead of guessing.
  if (dated < 5 || missing.length > ours.length * 0.4) throw new Error(`Only recognised ${ours.length - missing.length} of our ${ours.length} models on the page, so it may have been redesigned.`);
  const twoYearsAgo = new Date(Date.parse(today) - 730 * DAY).toISOString().slice(0, 10);

  for (const [id, m] of Object.entries(page.models)) {
    const old = list[id];
    if (!m.d) continue; // still running under a new model, no date given: keep what we have
    if (!old && m.d < twoYearsAgo) continue;
    next[id] = { p: company, d: m.d, to: old ? old.to : null, ...(m.swap ? { swap: 1 } : {}) };
  }
  // Don't suggest a replacement that is about to stop too: follow it to the one after.
  const settle = (id, hops = 0) => { const n = next[id]; return n && hops < 6 && n.to0 ? settle(n.to0, hops + 1) : id; };
  for (const [id, m] of Object.entries(page.models)) if (next[id] && m.d) next[id].to0 = list[id] && m.to.includes(list[id].to) ? list[id].to : m.to[0] || null;
  for (const [id, m] of Object.entries(page.models)) {
    if (!next[id] || !m.d) continue;
    const old = list[id], options = m.to.map((t) => settle(t));
    // Already stopped, and our suggestion is still good: keep it instead of an older one from their page.
    const keep = old && old.to && (options.includes(old.to) || m.d < today && !next[old.to]);
    next[id].to = keep ? old.to : options[0] || null;
  }
  for (const m of Object.values(next)) delete m.to0;
  // A date that was taken back.
  for (const [id, m] of ours) if (page.seen.has(id) && !page.models[id] && !m.swap) { delete next[id]; changes.push({ id, kind: "cancelled", was: m }); }

  for (const [id, m] of Object.entries(next)) {
    const old = list[id]; if (m.p !== company) continue;
    if (!old) changes.push({ id, kind: "new", now: m });
    else if (old.d !== m.d) changes.push({ id, kind: "moved", was: old, now: m });
    else if (old.to !== m.to || !!old.swap !== !!m.swap) changes.push({ id, kind: "replacement", was: old, now: m });
  }
  return { next, changes, missing };
}

const nice = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
export function explain(changes, pages, today) {
  const line = (c) => {
    const past = c.now && c.now.d < today ? "stopped" : "stops", to = c.now && c.now.to ? ` Replacement: \`${c.now.to}\`.` : " No replacement named.";
    if (c.kind === "new") return `- \`${c.id}\` ${past} on **${nice(c.now.d)}**.${c.now.swap ? " It still runs, but another model answers." : ""}${to}`;
    if (c.kind === "moved") return `- \`${c.id}\` moved from ${nice(c.was.d)} to **${nice(c.now.d)}**.${c.was.to !== c.now.to ? to : ""}`;
    if (c.kind === "cancelled") return `- \`${c.id}\` no longer has a shutdown date. It was ${nice(c.was.d)}.`;
    return `- \`${c.id}\`: replacement was ${c.was.to ? `\`${c.was.to}\`` : "none"}, now ${c.now.to ? `\`${c.now.to}\`` : "none"}.${!!c.was.swap !== !!c.now.swap ? (c.now.swap ? " It now gets swapped instead of stopping." : " It's no longer swapped.") : ""}`;
  };
  const titles = { new: "New shutdowns", moved: "Dates that moved", cancelled: "Shutdowns called off", replacement: "Different replacement" };
  const n = changes.reduce((s, x) => s + x.changes.length, 0);
  let out = `Velkros found **${n} ${n === 1 ? "change" : "changes"}**. Nobody sees ${n === 1 ? "it" : "them"} until you approve.\n\nCheck a few against the company's page. If they look right, press **Merge pull request**. If something looks wrong, leave this open and don't merge.\n`;
  for (const { company, changes: cs } of changes) {
    if (!cs.length) continue;
    out += `\n## ${pages[company].name}\n[Open their page](${pages[company].link})\n`;
    for (const k of Object.keys(titles)) { const some = cs.filter((c) => c.kind === k).sort((a, b) => ((b.now || b.was).d).localeCompare((a.now || a.was).d)); if (some.length) out += `\n**${titles[k]}**\n${some.map(line).join("\n")}\n`; }
  }
  return out;
}
