// Quick checks with small copies of the real pages. If one fails, the daily job stops before touching any dates.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readPage, readDate } from "./read-pages.mjs";
import { compare, explain } from "./compare.mjs";

assert.equal(readDate("**Jan 14, 2027**"), "2027-01-14");
assert.equal(readDate("September 9, 2026"), "2026-09-09");
assert.equal(readDate("Not sooner than May 28, 2027"), null);
assert.equal(readDate("June 2026"), null);

const openai = readPage(`
| Shutdown date | Affected model | Status | Recommended replacement | Notice date |
| --- | --- | --- | --- | --- |
| **Jan 14, 2027** | <a id="x"></a>\`gpt-4o\`, \`gpt-4o-2024-08-06\` | Deprecated | \`gpt-6-luna\` | Oct 14, 2026 |
| **Feb 26, 2027** | \`whisper-1\` | Deprecated | \`gpt-live-transcribe\` or \`gpt-transcribe\` | Aug 1, 2026 |

| Shutdown date | Affected feature or endpoint | Status | Recommended replacement | Notice date |
| --- | --- | --- | --- | --- |
| **Jan 11, 2027** | \`service_tier: fast\` or \`priority-1\` | Deprecated | x | Oct 1, 2026 |

| Shutdown date | Affected model or feature | Listed replacement | Notice date |
| --- | --- | --- | --- |
| **Dec 11, 2026** | \`o3-pro\` | \`gpt-6.2-sol\` (\`reasoning.mode: pro\`) in the Responses API | Jun 11, 2026 |
| **Nov 30, 2026** | \`/v1/prompts\` and reusable prompts | Move them | Jun 3, 2026 |
| **Jan 4, 2024** | \`ada\`, \`davinci\` | \`babbage-002\` | Jul 6, 2023 |
`);
assert.deepEqual(Object.keys(openai.models), ["gpt-4o", "gpt-4o-2024-08-06", "whisper-1", "o3-pro"]);
assert.deepEqual(openai.models["whisper-1"].to, ["gpt-live-transcribe", "gpt-transcribe"]);
assert.deepEqual(openai.models["o3-pro"].to, ["gpt-6.2-sol"]);

const claude = readPage(`
| API model name | Current state | Deprecated | Tentative retirement date |
|:---|:---|:---|:---|
| \`claude-opus-4-8\` | Active | N/A | Not sooner than May 28, 2027 |
| \`claude-opus-4-5-20251101\` | Deprecated | November 23, 2026 | January 22, 2027 |

| Retirement date | Deprecated model | Recommended replacement |
|:---|:---|:---|
| January 22, 2027 | \`claude-opus-4-5-20251101\` | \`claude-opus-5-6\` or \`claude-opus-5-5\` |

This retirement includes \`claude-opus-4-5\`, the same model's ID without a date.
`);
assert.deepEqual(claude.models["claude-opus-4-5"], { d: "2027-01-22", to: ["claude-opus-5-6", "claude-opus-5-5"] });
assert.ok(claude.seen.has("claude-opus-4-8") && !claude.models["claude-opus-4-8"]);

const row = (...c) => `<tr>${c.map((x) => `<td>\n\n${x}\n\n</td>`).join("")}</tr>`;
const google = readPage(`<table><thead><tr><th>Model</th><th>Release date</th><th>Shutdown date</th><th>Recommended replacement</th></tr></thead><tbody>
${row("[`genie-4`](/docs/models/genie-4)", "x", "No shutdown date announced", "")}
${row("`gemini-2.5-pro`", "June 17, 2025", "December 1, 2026", "`gemini-3.8-flash` (`gemini-2.5-pro` is deprecated. Effective December 1, 2026, the endpoint automatically routes API requests to `gemini-3.8-flash`.)")}
${row("`gemini-omni-1.1-flash`", "x", "December 10, 2026", "`gemini-omni-1.2-flash` (Effective December 10, 2026, API requests to `gemini-omni-1.1-flash` route to `gemini-omni-1.2-flash`.)")}
${row("`lyria-realtime-exp`", "x", "December 15, 2026", "None (`lyria-realtime-exp` was shut down, with no automatic rerouting. See [`lyria-4`](/x).)")}
</tbody></table>`);
assert.equal(google.models["gemini-2.5-pro"].swap, 1);
assert.equal(google.models["gemini-omni-1.1-flash"].swap, 1);
assert.deepEqual(google.models["lyria-realtime-exp"], { d: "2026-12-15", to: [] });
const html = readPage(`<table class="a"><thead><tr><th scope="col">Shutdown date</th><th>Affected model</th><th>Recommended replacement</th></tr></thead><tbody><tr><td><button>Jan 6, 2027</button></td><td><code>tts-1</code></td><td><code>x-2</code></td></tr></tbody></table>`);
assert.deepEqual(html.models, { "tts-1": { d: "2027-01-06", to: ["x-2"] } });

// Comparing
const page = (o) => ({ models: o, seen: new Set(Object.keys(o)) });
const mine = { a1: { p: "openai", d: "2027-01-10", to: "z-9" }, b1: { p: "openai", d: "2027-02-10", to: "z-9" }, c1: { p: "openai", d: "2027-03-10", to: "y-2" }, d1: { p: "openai", d: "2025-03-10", to: null }, i1: { p: "openai", d: "2026-05-01", to: "new-1" }, e1: { p: "openai", d: "2027-05-01", to: "z-9" }, g1: { p: "google", d: "2027-05-01", to: null } };
const web = { a1: { d: "2027-01-30", to: ["z-9"] }, b1: { d: "2027-02-10", to: ["c1"] }, c1: { d: "2027-03-10", to: ["y-1", "y-2"] }, f1: { d: "2027-04-01", to: ["z-9"] }, h1: { d: "2027-04-02", to: [] }, i1: { d: "2026-05-01", to: ["older-1"] } };
const p = page(web); p.seen.add("e1");
const r = compare(mine, "openai", p, "2026-12-27"), kinds = Object.fromEntries(r.changes.map((c) => [c.id, c.kind]));
assert.deepEqual(kinds, { a1: "moved", b1: "replacement", e1: "cancelled", f1: "new", h1: "new" });
assert.equal(r.next.b1.to, "y-2"); // c1 is stopping too, so point past it
assert.ok(r.next.d1 && r.next.g1); // never drops a model the page stopped listing, or another company's
assert.throws(() => compare(mine, "openai", page({}), "2026-12-27"), /redesigned/);
assert.match(explain([{ company: "openai", changes: r.changes }], { openai: { name: "OpenAI", link: "x" } }, "2026-12-27"), /`a1` moved from January 10, 2027 to \*\*January 30, 2027\*\*/);

// The list itself
const list = JSON.parse(readFileSync("models.json", "utf8"));
assert.ok(Object.keys(list.models).length > 150);
for (const [id, m] of Object.entries(list.models)) assert.ok(["openai", "anthropic", "google"].includes(m.p) && /^20\d\d-\d\d-\d\d$/.test(m.d) && (m.to === null || typeof m.to === "string"), id);
console.log("All checks passed");
