// Build a single offline companion to the RC from the same checked data as the site.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../site/" + path, import.meta.url), "utf8");
const data = Object.fromEntries(["findings.json", "scores.json", "diagnostics.json"]
  .map(file => [file, JSON.parse(read(file))]));
assert.equal(Object.keys(data["findings.json"]).length, 6);
assert.equal(new Set(data["diagnostics.json"].map(row => row.name)).size, 108);
const script = read("app.js"), css = read("style.css");
assert(script.includes("bundled-data"));
assert.doesNotMatch(script, /<\/script/i);
assert.doesNotMatch(css, /<\/style/i);
const payload = JSON.stringify(data).replaceAll("<", "\\u003c");
const icon = "data:image/svg+xml;base64," + Buffer.from(read("mark.svg")).toString("base64");
const html = read("replay.html").replaceAll('"mark.svg"', () => '"' + icon + '"')
  .replace('<link rel="stylesheet" href="style.css">', () => "<style>" + css + "</style>")
  .replace('<script src="app.js" type="module"></script>', () =>
    '<script id="bundled-data" type="application/json">' + payload + '</script>\n<script type="module">' + script + '</script>');
assert(html.includes(payload) && html.includes(css) && html.includes(script));
assert.doesNotMatch(html, /(?:href|src)="(?:mark.svg|style.css|app.js)"/);
process.stdout.write(html);
