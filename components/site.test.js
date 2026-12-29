import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderCaseCards } from "./CaseCard.js";
import { projectUrl, renderCaseWebsite } from "./CaseWebsite.js";
import catalog from "./catalog.json" with { type: "json" };

test("every page ships the shared navigation, form and footer before JS runs", () => {
  const pages = readdirSync("pages", { recursive: true }).filter(file => file.endsWith(".html"));
  assert.ok(pages.includes("works/generated-case.html"));
  for (const file of pages) {
    const html = readFileSync(join("dist", file), "utf8");
    for (const marker of ['class="site-header"', 'id="site-menu"', 'id="project-form"', 'data-project-form', 'class="footer footer-strip"', 'class="cookie-notice"']) {
      assert.equal(html.split(marker).length, 2, file + ": " + marker);
    }
    assert.doesNotMatch(html, /\{\{\w+\}\}/);
    assert.doesNotMatch(html.replace(/<!--[\s\S]*?-->/g, ""), /name="mailing"/);
    for (const name of ["name", "email", "phone", "privacy"]) {
      assert.match(html, new RegExp(`<input [^>]*name="${name}"[^>]* required`));
    }
  }
});

test("home keeps its full section order and navigation after the case grid", () => {
  const html = readFileSync("dist/index.html", "utf8").replace(/<!--[\s\S]*?-->/g, "");
  const sections = [...html.matchAll(/<section class="([\w-]+) section"/g)].map(match => match[1]);
  assert.deepEqual(sections, [
    "hero", "service-strip", "cases", "services", "ai-section", "process", "stack", "team", "contacts",
  ]);
  assert.match(html, /href="cases\.html">Посмотреть другие кейсы<\/a>/);
  assert.match(html, /id="company"/);
  assert.doesNotMatch(html, /data-ai-points|ai-layer-points\.js/);
  const stacks = [...html.matchAll(/<ul class="stack-list">[\s\S]*?<\/ul>/g)];
  assert.equal(stacks.length, 4);
  const rows = ([list]) => list.match(/<li>.*?<\/li>/g);
  assert.doesNotMatch(html, /<h3>ИИ-агенты<\/h3>/);
  assert.match(stacks[0][0], /GigaChat \/ YandexGPT/);
  const sprite = readFileSync("dist/assets/stack-icons.svg", "utf8");
  for (const [list] of stacks) {
    const icons = [...list.matchAll(/stack-icons\.svg#([\w-]+)/g)];
    assert.equal(icons.length, rows([list]).length);
    for (const [, id] of icons) assert.ok(sprite.includes('id="' + id + '"'), id);
  }
});

test("AI effects have a single timer and three scenarios with four metrics each", () => {
  const html = readFileSync("dist/index.html", "utf8");
  assert.equal(html.match(/class="effects-progress"/g)?.length, 1);
  assert.doesNotMatch(html, /effects-(toggle|switch|note)/);
  const panels = [...html.matchAll(/<div class="ai-grid" role="group" aria-label="([^"]+)" aria-hidden="(true|false)">([\s\S]*?)\n +<\/div>/g)];
  assert.equal(panels.length, 3);
  assert.deepEqual(panels.map(m => m[1]), ["Поддержка", "Продажи", "Документы"]);
  const titles = [...html.matchAll(/<span aria-hidden="(true|false)">Эффект внедрения <u>в&nbsp;([^<]+)<\/u><\/span>/g)];
  assert.deepEqual(titles.map(m => m[2]), ["поддержке клиентов", "продажах", "документообороте"]);
  panels.forEach(([, , hidden, content], i) => {
    assert.equal(titles[i][1], hidden);
    assert.equal(hidden, String(i !== 0));
    assert.equal(content.match(/<strong>[^<]*\d[^<]*<\/strong><span>[^<]+<\/span>/g)?.length, 4);
  });
});

test("case website is optional, external and limited to web addresses", () => {
  for (const input of [undefined, "", " ", "javascript:alert(1)", "data:text/html,test", "https://x@y.ru", "/internal", "ошибка"]) {
    assert.equal(renderCaseWebsite(input), "");
  }
  assert.equal(projectUrl("руикс.рф"), "https://xn--h1aeqgh.xn--p1ai/");
  const html = renderCaseWebsite("https://example.org/project?a=1&b=2#top");
  assert.match(html, /href="https:\/\/example.org\/project\?a=1&amp;b=2#top"/);
  assert.match(html, /target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /Сайт\s+<svg/);
});

test("static and published grids preserve order and individual case links", () => {
  const ids = html => [...html.matchAll(/data-case-id="([^"]+)"/g)].map(match => match[1]);
  const all = catalog.map(item => item.id);
  assert.equal(new Set(all).size, catalog.length);
  assert.deepEqual(ids(readFileSync("dist/cases.html", "utf8")), all);
  assert.deepEqual(ids(readFileSync("dist/index.html", "utf8")), all.slice(0, 6));
  assert.doesNotMatch(readFileSync("dist/works/finpay-dashboard/index.html", "utf8"), /class="case-hero-visual"/);
  const ordered = [...catalog].reverse();
  assert.deepEqual(ids(renderCaseCards(ordered, { home: true, visible: true })), all.reverse().slice(0, 6));
  assert.equal(renderCaseCards([]), "");
  for (const item of catalog) {
    const card = renderCaseCards([item]);
    assert.ok(card.includes(`href="${item.href}"`));
    assert.ok(card.includes(`src="${item.cover}"`));
  }
});

test("card overlay validates the background and keeps white text on every color", () => {
  const dark = renderCaseCards([{ ...catalog[0], overlayColor: "#245699" }]);
  const light = renderCaseCards([{ ...catalog[0], overlayColor: "#e5dd9a" }]);
  const invalid = renderCaseCards([{ ...catalog[0], overlayColor: "#ff0000;position:fixed" }]);
  assert.match(dark, /style="--overlay-color: #245699"/);
  assert.match(light, /style="--overlay-color: #e5dd9a"/);
  assert.match(readFileSync("styles.css", "utf8"), /\.work-card-overlay \{[^}]*color: #fff;/);
  assert.match(invalid, /--overlay-color: #2a2e35/);
});

test("case card preview does not linger after mouse navigation", () => {
  const css = readFileSync("styles.css", "utf8");
  assert.match(css, /\.work-card-overlay \{[^}]*display: none;/);
  assert.match(css, /@media \(min-width: 721px\) and \(hover: hover\) and \(pointer: fine\) \{\s*\.work-card-overlay \{\s*display: flex;/);
  assert.doesNotMatch(css, /\.work-card:focus-within/);
  assert.match(css, /\.work-card-link:focus-visible \+ \.work-card-top \.work-card-overlay/);
  assert.match(css, /\.work-card \.case-tags span \{[\s\S]*?border-radius: 999px;/);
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
