// Runs once a day. Reads the three pages, compares them with models.json, and writes:
//   models.json    same dates as before, with "last checked" moved to today for companies with no changes
//   proposed.json  the new list, only if something changed
//   message.md     what changed, in plain words
//   problem.txt    only if a page couldn't be read
import { readFileSync, writeFileSync } from "node:fs";
import { readPage } from "./read-pages.mjs";
import { compare, explain } from "./compare.mjs";

const PAGES = {
  openai: { name: "OpenAI", link: "https://developers.openai.com/api/docs/deprecations", urls: ["https://developers.openai.com/api/docs/deprecations.md", "https://developers.openai.com/api/docs/deprecations"] },
  anthropic: { name: "Anthropic", link: "https://platform.claude.com/docs/en/about-claude/model-deprecations", urls: ["https://platform.claude.com/docs/en/about-claude/model-deprecations.md", "https://platform.claude.com/docs/en/about-claude/model-deprecations"] },
  google: { name: "Google", link: "https://aistudio.google.com/docs/deprecations", urls: ["https://aistudio.google.com/docs/deprecations.md", "https://ai.google.dev/gemini-api/docs/deprecations.md.txt", "https://aistudio.google.com/docs/deprecations"] },
};
const today = new Date().toISOString().slice(0, 10), problems = [], all = [];
const current = JSON.parse(readFileSync("models.json", "utf8"));
let next = current.models;

async function load(company) {
  let last;
  for (const url of PAGES[company].urls) try {
    const r = await fetch(url, { headers: { "user-agent": "velkros-dates (checks once a day)" }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`${url} answered ${r.status}`);
    return compare(next, company, readPage(await r.text()), today);
  } catch (e) { last = e; }
  throw last;
}
for (const company of Object.keys(PAGES)) try {
  const r = await load(company);
  console.log(`${PAGES[company].name}: ${r.changes.length} changes, ${r.missing.length} older models no longer listed on their page`);
  next = r.next; all.push({ company, changes: r.changes });
} catch (e) { problems.push(`${PAGES[company].name}: ${e.message}`); }

const save = (file, models, checked) => writeFileSync(file, `{\n"updated": ${JSON.stringify(new Date().toISOString())},\n"checked": ${JSON.stringify(checked)},\n"models": {\n${Object.entries(models).map(([id, m]) => `${JSON.stringify(id)}: ${JSON.stringify(m)}`).join(",\n")}\n}\n}\n`);
const same = Object.fromEntries(all.filter((x) => !x.changes.length).map((x) => [x.company, today]));
save("models.json", current.models, { ...current.checked, ...same });
if (all.some((x) => x.changes.length)) {
  save("proposed.json", next, { ...current.checked, ...Object.fromEntries(all.map((x) => [x.company, today])) });
  writeFileSync("message.md", explain(all, PAGES, today));
}
if (problems.length) { writeFileSync("problem.txt", problems.join("\n") + "\n"); console.log(problems.join("\n")); }
