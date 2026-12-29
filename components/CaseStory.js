import { escapeHtml } from "./CaseCard.js";
import { renderProblems } from "./CaseProblems.js";
import { createElement, X } from "lucide";

function splitContentLines(value) {
  return String(value || "").split(/\n+/).map((item) => item.trim()).filter(Boolean);
}

function parseMetricLine(value) {
  const [metricValue, ...labelParts] = String(value || "").split("|");
  return { value: (metricValue || "").trim(), label: labelParts.join("|").trim() };
}

export function normalizeResults(block) {
  if (Array.isArray(block.results)) return block.results;
  return splitContentLines(block.content).map(parseMetricLine);
}

export function normalizeTasks(block) {
  if (Array.isArray(block.tasks)) return block.tasks;
  return splitContentLines(block.content);
}

export function extractMetricsFromBlocks(blocks) {
  return (blocks || [])
    .flatMap((block) => {
      if (block.type === "results") return normalizeResults(block);
      if (block.type === "metrics") return splitContentLines(block.content).map(parseMetricLine);
      return [];
    })
    .filter((metric) => metric.value || metric.label);
}

const number = index => String(index + 1).padStart(2, "0");

export function defaultChapter(block) {
  switch (block.type) {
    case "problem": return "Проблема и цель";
    case "issues": return "Проблемы";
    case "tasks": return "Задачи";
    case "results":
    case "metrics": return "Результаты";
    case "team": return "Команда";
    case "heading": return block.label === "Реализация" ? block.label : block.title || "";
    default: return "";
  }
}

// Import the old editorial sequences once. The editor and public page use the
// same order, and explicit chapter/width settings always win on subsequent edits.
const legacyStories = [
  {
    labels: "Контекст|Исследование|Гипотеза|Иллюстрация|Задачи|Решение|Иллюстрация|Иллюстрация|Исследование|Исследование|Вывод|Результаты",
    order: [6, 0, 1, 8, 2, 3, 4, 5, 7, 11, 9, 10],
    intro: "Зачем нужна платформа?"
  },
  {
    labels: "Контекст|Гипотеза|Иллюстрация|Иллюстрация|Решение|Задачи|Иллюстрация|Исследование|Вывод|Результаты",
    order: [3, 0, 1, 7, 2, 5, 4, 6, 9, 8],
    intro: "Зачем нужна платформа?"
  },
  {
    labels: "Контекст|Исследование|Иллюстрация|Реализация|Иллюстрация|Иллюстрация|Иллюстрация|Задачи|Исследование|Вывод|Результаты",
    order: [4, 0, 1, 2, 7, 3, 5, 6, 10, 8, 9]
  },
  {
    labels: "Контекст|Гипотеза|Иллюстрация|Задачи|Решение|Иллюстрация|Иллюстрация|Исследование|Вывод|Результаты",
    order: [5, 0, 1, 2, 3, 4, 6, 9, 7, 8]
  },
  {
    labels: "Контекст|Исследование|Иллюстрация|Архитектура|Иллюстрация|Иллюстрация|Задачи|Исследование|Вывод|Результаты",
    order: [4, 0, 1, 2, 6, 3, 5, 9, 7, 8]
  },
];

export function storyBlocks(blocks = []) {
  const labels = blocks.map(b => b.label).join("|");
  const legacy = !blocks.some(b => b.chapter != null || b.imageWidth != null)
    && legacyStories.find(layout => layout.order.length === blocks.length && layout.labels === labels);
  const ordered = legacy ? legacy.order.map(i => blocks[i]) : blocks;
  const diagram = legacy && blocks.find(b => b.type === "image");
  return ordered.map(block => {
    if (block.type === "image") {
      const column = block.imageWidth === "column" || block === diagram;
      return { ...block, imageWidth: column ? "column" : "wide" };
    }
    let chapter = typeof block.chapter === "string" ? block.chapter : defaultChapter(block);
    let title = block.title;
    if (legacy && block === blocks[1]) chapter = "Исследование";
    if (legacy && block.type === "tasks") chapter = "Проектирование";
    if (block.type === "problem" && block.chapter == null && (!title || title === "Проблема и цель")) {
      title = legacy?.intro || "Какую задачу нужно было решить?";
    }
    return { ...block, title, chapter };
  });
}

function illustration(block) {
  const src = escapeHtml(block.image);
  const title = escapeHtml(block.title === "Изображение на всю ширину" ? "" : block.title);
  const wide = block.imageWidth === "wide";
  const image = `<img src="${src}" loading="${wide ? "eager" : "lazy"}" decoding="async" alt="${title || "Иллюстрация проекта"}">`;
  return `<figure${wide ? ' class="story-wide"' : ""}>
    <button type="button" class="story-image" aria-haspopup="dialog" aria-label="Увеличить: ${title || "иллюстрация проекта"}">${image}</button>
    ${title ? `<figcaption>${title}</figcaption>` : ""}
  </figure>`;
}

function body(block) {
  switch (block.type) {
    case "issues": return renderProblems(block);
    case "problem":
      return `${block.subtitle?.trim() ? `<p>${escapeHtml(block.subtitle.trim())}</p>` : ""}
      <div class="story-brief">
        <div><h3>${escapeHtml(block.problemTitle?.trim() || "Проблема")}</h3><p>${escapeHtml(block.problem ?? block.content)}</p></div>
        <div><h3>${escapeHtml(block.goalTitle?.trim() || "Цель")}</h3><p>${escapeHtml(block.goal)}</p></div>
      </div>`;
    case "tasks":
      return `<ol class="story-tasks">${normalizeTasks(block).filter(t => t.trim()).map((task, i) =>
        `<li><span aria-hidden="true">${number(i)}</span>${escapeHtml(task)}</li>`).join("")}</ol>`;
    case "results":
    case "metrics":
      return `<dl class="story-facts">${extractMetricsFromBlocks([block]).map(metric =>
        `<div><dt>${escapeHtml(metric.label)}</dt><dd>${escapeHtml(metric.value)}</dd></div>`).join("")}</dl>`;
    case "team":
      return `<div class="case-team-list">${splitContentLines(block.content).map(name =>
        `<span>${escapeHtml(name)}</span>`).join("")}</div>`;
    default:
      return block.content ? `<p>${escapeHtml(block.content)}</p>` : "";
  }
}

function contents(chapters, first) {
  return `<nav class="story-contents" aria-label="Содержание кейса">
    <span>Содержание</span>
    ${first ? '<button type="button" aria-controls="story-links" aria-expanded="false"><span>Содержание</span></button>' : ""}
    <div class="story-links"${first ? ' id="story-links"' : ""}>${chapters.map(({ id, name }, i) =>
      `<a href="#${id}"><span>${number(i)}</span>${escapeHtml(name)}</a>`).join("")}</div>
  </nav>`;
}

export function renderCaseStory(blocks, metrics = []) {
  const chapters = [];
  const parts = [];
  let run;
  const items = storyBlocks(blocks);
  if (metrics.length && !items.some(b => b.type === "results" || b.type === "metrics")) {
    items.push({ type: "results", chapter: "Итог", title: "Результаты проекта", results: metrics });
  }

  for (const block of items) {
    if (block.type === "issues" && !block.content?.trim() && !block.issues.some(row => row.title.trim() || row.description.trim())) continue;
    if (block.type === "image" && !block.image) continue;
    if (block.type === "tasks" && !normalizeTasks(block).some(task => task.trim())) continue;
    if (block.imageWidth === "wide" && block.type === "image") {
      parts.push({ wide: illustration(block) });
      run = null;
      continue;
    }
    if (!run) {
      run = { sections: [], start: Math.max(0, chapters.length - 1) };
      parts.push(run);
    }
    if (block.type === "image") {
      run.sections.push(illustration(block));
      continue;
    }

    const chapter = block.chapter.trim() || (block.type === "heading" ? block.title?.trim() : "");
    const title = block.title?.trim() || chapter || block.label;
    if (chapter || !chapters.length) {
      const i = chapters.length;
      const name = chapter || title || "О проекте";
      const id = "chapter-" + number(i);
      if (!run.sections.length) run.start = i;
      chapters.push({ id, name });
      run.sections.push(`<section id="${id}" tabindex="-1" aria-labelledby="${id}-title">
        ${name !== title ? `<div class="story-eyebrow">${number(i)} / ${escapeHtml(name)}</div>` : ""}
        <h2 id="${id}-title">${escapeHtml(title || name)}</h2>
        ${body(block)}
      </section>`);
    } else {
      run.sections.push(`<div class="story-topic">${title ? `<h2>${escapeHtml(title)}</h2>` : ""}${body(block)}</div>`);
    }
  }

  // Wide frames break the desktop sticky rail. Mobile uses one menu for the whole flow.
  if (!parts.length) return "";
  const first = parts.findIndex(part => !part.wide);
  const render = (part, i) => part.wide || `<div class="story-run" data-start="${part.start}">
    ${chapters.length ? contents(chapters, i === 0) : ""}
    <div class="story-copy">${part.sections.join("")}</div>
  </div>`;
  const split = first < 0 ? parts.length : first;
  return `<article class="case-story section">
    ${parts.slice(0, split).map(render).join("")}
    <div class="story-flow">${parts.slice(split).map(render).join("")}</div>
  </article>`;
}

function openStoryImage(trigger) {
  const image = trigger.querySelector("img").cloneNode();
  image.loading = "eager";
  const viewer = document.createElement("dialog");
  viewer.className = "story-viewer";
  viewer.setAttribute("aria-label", image.alt);
  const close = document.createElement("button");
  close.type = "button";
  close.setAttribute("aria-label", "Закрыть изображение");
  close.append(createElement(X));
  viewer.append(close, image);
  viewer.addEventListener("click", () => viewer.close());
  viewer.addEventListener("close", () => {
    viewer.remove();
    trigger.focus({ preventScroll: true });
  });
  document.body.append(viewer);
  viewer.showModal();
}

export function initCaseContents(root) {
  root.querySelectorAll(".story-image").forEach(trigger => {
    trigger.addEventListener("click", () => openStoryImage(trigger));
  });
  const nav = root.querySelector(".story-contents");
  if (!nav) return;
  const button = nav.querySelector("button");
  const targets = [...root.querySelectorAll(".story-copy > section")];
  const menus = [...root.querySelectorAll(".story-contents")].map(menu => ({
    links: menu.querySelectorAll("a"), start: Number(menu.parentElement.dataset.start)
  }));
  const close = () => button.setAttribute("aria-expanded", "false");
  button.addEventListener("click", () => {
    button.setAttribute("aria-expanded", String(button.getAttribute("aria-expanded") !== "true"));
  });
  nav.addEventListener("keydown", event => {
    if (event.key === "Escape" && button.getAttribute("aria-expanded") === "true") {
      close();
      button.focus();
    }
  });
  nav.querySelector(".story-links").addEventListener("click", close);
  const closeOutside = event => {
    if (!nav.contains(event.target)) close();
  };
  document.addEventListener("pointerdown", closeOutside);
  document.addEventListener("focusin", closeOutside);

  let active = -1;
  function highlight() {
    const bottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 1;
    const current = bottom ? targets.length - 1 :
      Math.max(0, targets.findLastIndex(section => section.getBoundingClientRect().top <= 170));
    if (active === current) return;
    for (const { links, start } of menus) {
      if (active >= 0) links[Math.max(start, active)].removeAttribute("aria-current");
      links[Math.max(start, current)].setAttribute("aria-current", "location");
    }
    button.firstElementChild.textContent = "Содержание / " + menus[0].links[current].lastChild.textContent;
    active = current;
  }
  targets.find(section => "#" + section.id === location.hash)?.scrollIntoView();
  highlight();
  window.addEventListener("scroll", highlight, { passive: true });
  window.addEventListener("resize", highlight);
}
