import test from "node:test";
import assert from "node:assert/strict";
import { renderCaseStory, storyBlocks } from "./CaseStory.js";

test("issue lists number nonempty rows and render only known symbols", () => {
  const html = renderCaseStory([{ type: "issues", title: "Анализ", content: "Введение", issues: [
    { title: "Сложность", description: "Текст", icon: "Код" },
    { title: "", description: "", icon: "Карта" },
    { title: "<example>", description: "Текст", icon: "<unknown>" }
  ] }]);
  assert.match(html, /Введение[\s\S]*Проблема 01[\s\S]*Проблема 02/);
  assert.match(html, /&lt;example&gt;/);
  assert.doesNotMatch(html, /<unknown>|Проблема 03/);
  assert.equal(html.match(/<svg /g).length, 2);
});

const text = (title, chapter) => ({ type: "text", title, chapter, content: "Описание" });
const image = (title, imageWidth) => ({ type: "image", title, imageWidth, image: "https://example.org/" + title });
const labels = "Контекст|Исследование|Гипотеза|Иллюстрация|Задачи|Решение|Иллюстрация|Иллюстрация|Исследование|Исследование|Вывод|Результаты".split("|");
const instat = [
  { type: "problem", title: "Проблема и цель", problem: "Барьер", goal: "Замысел" },
  text("Анализ"), text("Допущение"), image("Схема"),
  { type: "tasks", tasks: ["Задача 1", "Задача 2"] },
  text("Решение"), image("Панель"), image("Анкета"),
  text("Область"), text("Проверка"), text("Выводы"),
  { type: "results", title: "Итоги", results: [{ value: "2/3", label: "сценария" }] },
].map((block, i) => ({ ...block, label: labels[i] }));

test("legacy InStat: initial layout matches the approved preview and survives round trips", () => {
  const draft = storyBlocks(instat);
  const html = renderCaseStory(instat);
  assert.equal(renderCaseStory(JSON.parse(JSON.stringify(draft))), html);
  assert.equal(draft.length, instat.length);
  assert.equal(instat[0].type, "problem");
  assert.match(html, /Зачем нужна платформа\?/);
  const menus = html.match(/<nav[\s\S]*?<\/nav>/g);
  assert.equal(menus.length, 2);
  for (const menu of menus) {
    const links = [...menu.matchAll(/href="#([^"]+)"/g)];
    assert.equal(links.length, 4);
    for (const [, id] of links) assert.ok(html.includes('<section id="' + id + '"'));
  }
  assert.equal(html.match(/<button type="button" aria-controls="story-links"/g).length, 1);
  assert.equal(html.match(/class="story-wide"/g).length, 2);
  assert.equal(html.match(/<img /g).length, 3);
  let offset = 0;
  for (const part of ["Панель", "<nav", "Барьер", "Замысел", "Анализ", "Область", "Допущение", "Схема", "Задача 1", "Задача 2", "Решение", "Анкета", "<nav", "2/3", "Проверка", "Выводы"]) {
    const next = html.indexOf(part, offset);
    assert.ok(next >= offset, part);
    offset = next + part.length;
  }
  draft[0].imageWidth = "column";
  assert.equal(renderCaseStory(draft).match(/class="story-wide"/g).length, 1);
});

test("arbitrary runs of text, inline and consecutive wide images retain editor order", () => {
  const blocks = [image("A", "column"), text("B", "Глава"), image("C"), image("D", "wide"),
    text("E", ""), image("F", "column"), text("G", "Глава"), image("H", "wide")];
  const html = renderCaseStory(blocks);
  assert.equal(html.match(/class="story-run"/g).length, 2);
  assert.equal(html.match(/class="story-wide"/g).length, 3);
  assert.deepEqual([...html.matchAll(/<img .*?alt="(\w)"/g)].map(m => m[1]), ["A", "C", "D", "F", "H"]);
  assert.match(html, /<h2>E<\/h2>/);
  assert.equal(html.match(/<section id="chapter-/g).length, 2);
  assert.ok(html.includes('id="chapter-02"'));
  assert.ok(html.indexOf("<nav") < html.indexOf("<img"));
});

test("empty contents labels keep block headings full size without adding chapters", () => {
  const html = renderCaseStory([
    text("Введение", "Начало"),
    text("Исследование", ""),
    { type: "problem", title: "Контекст", chapter: "  ", problem: "Барьер", goal: "Результат" },
    { type: "tasks", title: "План", chapter: "", tasks: ["Задача"] }
  ]);
  assert.equal(html.match(/<h2\b/g).length, 4);
  assert.equal(html.match(/href="#chapter-/g).length, 1);
  assert.match(html, /<h3>Проблема<\/h3>/);
  assert.match(html, /<h3>Цель<\/h3>/);
});

test("wide and column images open in the case without links to storage", () => {
  const html = renderCaseStory([image("A", "wide"), image("B", "column")]);
  assert.equal(html.match(/class="story-image" aria-haspopup="dialog"/g).length, 2);
  assert.doesNotMatch(html, /<a\b|target="_blank"/);
  assert.equal(html.match(/<img src="https:\/\/example.org\//g).length, 2);
});

test("brief supports custom headings, escapes the introduction and preserves legacy defaults", () => {
  const brief = { type: "problem", problem: "Барьер", goal: "Замысел" };
  const original = renderCaseStory([brief]);
  assert.match(original, /<h3>Проблема<\/h3><p>Барьер<\/p>/);
  assert.match(original, /<h3>Цель<\/h3><p>Замысел<\/p>/);
  const custom = renderCaseStory([{ ...brief, subtitle: "<Тест>", problemTitle: "До", goalTitle: "После" }]);
  assert.match(custom, /<p>&lt;Тест&gt;<\/p>\s*<div class="story-brief">/);
  assert.match(custom, /<h3>До<\/h3>.*\s+.*<h3>После<\/h3>/);
});

test("blank blocks do not split the story; captions and titles are escaped", () => {
  const html = renderCaseStory([text("<script>", "Глава & детали"), { type: "image" },
    { type: "tasks", tasks: [" "] }, image("<test>", "column")]);
  assert.equal(html.match(/<nav/g).length, 1);
  assert.equal(html.match(/<figure/g).length, 1);
  assert.match(html, /Глава &amp; детали/);
  assert.doesNotMatch(html, /<script>|<test>/);
  assert.doesNotMatch(renderCaseStory([image("only")]), /<nav/);
});

test("legacy tasks, team, metrics and fallback results remain visible", () => {
  const html = renderCaseStory([{ type: "tasks", content: "Раз\nДва" },
    { type: "team", content: "Дизайнер\nАналитик" }, { type: "metrics", content: "83%|Готовность" }]);
  for (const value of ["Раз", "Два", "Дизайнер", "Аналитик", "83%", "Готовность"]) assert.ok(html.includes(value));
  assert.match(renderCaseStory([], [{ value: "12", label: "месяцев" }]), /месяцев/);
});
