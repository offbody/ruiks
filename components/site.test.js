import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderCaseCards } from "./CaseCard.js";
import catalog from "./catalog.json" with { type: "json" };

test("every page ships the shared navigation, form and footer before JS runs", () => {
  const pages = readdirSync("pages", { recursive: true }).filter(file => file.endsWith(".html"));
  assert.ok(pages.includes("works/generated-case.html"));
  for (const file of pages) {
    const html = readFileSync(join("dist", file), "utf8");
    for (const marker of ['class="site-header"', 'id="site-menu"', 'id="project-form"', 'data-project-form', 'class="footer footer-strip"']) {
      assert.equal(html.split(marker).length, 2, file + ": " + marker);
    }
    assert.doesNotMatch(html, /\{\{\w+\}\}/);
    assert.doesNotMatch(html.replace(/<!--[\s\S]*?-->/g, ""), /name="mailing"/);
    for (const name of ["name", "email", "phone", "privacy"]) {
      assert.match(html, new RegExp(`<input [^>]*name="${name}"[^>]* required`));
    }
  }
});

test("static and published grids preserve order and individual case links", () => {
  const ids = html => [...html.matchAll(/data-case-id="([^"]+)"/g)].map(match => match[1]);
  const all = catalog.map(item => item.id);
  assert.equal(new Set(all).size, catalog.length);
  assert.deepEqual(ids(readFileSync("dist/cases.html", "utf8")), all);
  assert.deepEqual(ids(readFileSync("dist/index.html", "utf8")), all.slice(0, 4));
  const ordered = [...catalog].reverse();
  assert.deepEqual(ids(renderCaseCards(ordered, { home: true, visible: true })), all.reverse().slice(0, 4));
  assert.equal(renderCaseCards([]), "");
  for (const item of catalog) {
    const card = renderCaseCards([item]);
    assert.ok(card.includes(`href="${item.href}"`));
    assert.ok(card.includes(`src="${item.cover}"`));
  }
});

test("case card escapes editor text, preserves crop and caps only preview content", () => {
  const item = { ...catalog[0], title: '<b>"&', tags: ["A", "B", "C", "D", "hidden-tag"],
    metrics: [...catalog[0].metrics, {value: "999", label: "hidden-result"}],
    coverCrop: {x: 0.25, y: 0.25, w: 0.5, h: 0.5} };
  const card = renderCaseCards([item], { visible: true });
  assert.match(card, /work-card is-visible/);
  assert.match(card, /&lt;b&gt;&quot;&amp;/);
  assert.match(card, /--cover-scale: 2.000/);
  assert.doesNotMatch(card, /hidden-tag|hidden-result/);
  assert.equal(item.tags.length, 5);
  assert.equal(item.metrics.length, 3);
});
