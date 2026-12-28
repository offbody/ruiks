import {
  CodeXml, PanelsTopLeft, ChartNoAxesCombined, Workflow, Blocks, Box, PenTool, LayoutGrid,
  Building2, Brain, Network, Heart, MousePointerClick, Layers, Search, Eye,
  Accessibility, Users, MessagesSquare, Headphones, Map, Compass, Route, Navigation,
  Monitor, Smartphone, Tablet, ShoppingCart, CreditCard, Package, TrendingDown, Target,
  Gauge, Timer, Calendar, FileText, Database, Settings, ListFilter, TextCursorInput,
  Lock, ShieldCheck, TriangleAlert, CircleHelp, Lightbulb, Puzzle, Zap, Globe, Copy, X
} from "lucide";
import { escapeHtml } from "./CaseCard.js";

const icons = [
  ["Код", CodeXml], ["Интерфейс", PanelsTopLeft], ["Аналитика", ChartNoAxesCombined],
  ["Процессы", Workflow], ["Модули", Blocks], ["Продукт", Box], ["Дизайн", PenTool], ["Сетка", LayoutGrid],
  ["Контекст", Building2], ["Восприятие", Brain], ["Структура", Network],
  ["Эмоции", Heart], ["Действие", MousePointerClick], ["Слои", Layers],
  ["Поиск", Search], ["Видимость", Eye], ["Доступность", Accessibility], ["Аудитория", Users],
  ["Общение", MessagesSquare], ["Поддержка", Headphones], ["Карта", Map], ["Ориентиры", Compass],
  ["Сценарий", Route], ["Навигация", Navigation], ["Десктоп", Monitor], ["Смартфон", Smartphone],
  ["Планшет", Tablet], ["Корзина", ShoppingCart], ["Оплата", CreditCard], ["Доставка", Package],
  ["Снижение", TrendingDown], ["Цель", Target], ["Скорость", Gauge], ["Время", Timer],
  ["Сроки", Calendar], ["Контент", FileText], ["Данные", Database], ["Настройки", Settings],
  ["Фильтры", ListFilter], ["Ввод", TextCursorInput], ["Доступ", Lock], ["Доверие", ShieldCheck],
  ["Риск", TriangleAlert], ["Вопрос", CircleHelp], ["Идея", Lightbulb], ["Сложность", Puzzle],
  ["Энергия", Zap], ["Масштаб", Globe]
];

// Only library constants supply SVG elements and attributes.
function icon([name, attrs, children = []]) {
  const attributes = Object.entries(attrs).map(([k, v]) => ` ${k}="${v}"`).join("");
  return `<${name}${attributes}${name === "svg" ? ' aria-hidden="true"' : ""}>${children.map(icon).join("")}</${name}>`;
}
export const copyIcon = icon(Copy);
export const newProblem = index => ({ title: "", description: "", icon: icons[(8 + index) % icons.length][0] });
const number = i => String(i + 1).padStart(2, "0");

export function renderProblems(block) {
  const rows = block.issues.filter(row => row.title.trim() || row.description.trim());
  return (block.content ? `<p>${escapeHtml(block.content)}</p>` : "") +
    `<ol class="story-issues">${rows.map((row, i) => {
      const symbol = icons.find(([name]) => name === row.icon) || icons[0];
      return `<li>${icon(symbol[1])}<div>
        <span>Проблема ${number(i)}</span>
        ${row.title ? `<h3>${escapeHtml(row.title)}</h3>` : ""}
        ${row.description ? `<p>${escapeHtml(row.description)}</p>` : ""}
      </div></li>`;
    }).join("")}</ol>`;
}

export function problemRows(block) {
  return block.issues.map((row, i) => `<div class="admin-issue" data-issue="${i}">
    <div class="admin-row-actions">
      <strong>Проблема ${number(i)}</strong>
      <button type="button" class="admin-secondary admin-issue-icon" data-pick-icon aria-haspopup="dialog" aria-label="Выбрать иконку проблемы ${number(i)}">
        ${icon((icons.find(([name]) => name === row.icon) || icons[0])[1])}
        Иконка
      </button>
      <button class="admin-icon-danger" type="button" data-remove-issue aria-label="Удалить проблему ${number(i)}" title="Удалить проблему"><span></span><span></span></button>
    </div>
    <label class="admin-field"><span>Название проблемы</span><input data-issue-field="title" value="${escapeHtml(row.title)}"></label>
    <label class="admin-field"><span>Описание</span><textarea data-issue-field="description">${escapeHtml(row.description)}</textarea></label>
  </div>`).join("");
}

export function pickProblemIcon(trigger, row) {
  const dialog = document.createElement("dialog");
  dialog.className = "admin-icon-picker";
  dialog.setAttribute("aria-labelledby", "picker-title");
  dialog.innerHTML = `<header><h3 id="picker-title">Иконка проблемы</h3>
    <button type="button" aria-label="Закрыть" data-close-picker>${icon(X)}</button></header>
    <div>${icons.map(([name, symbol], i) => `<button type="button" data-symbol="${i}" aria-pressed="${name === row.icon}">
      ${icon(symbol)}${name}</button>`).join("")}</div>`;
  dialog.addEventListener("keydown", event => event.stopPropagation());
  dialog.addEventListener("click", event => {
    const option = event.target.closest("[data-symbol]");
    if (option) {
      const [name, symbol] = icons[option.dataset.symbol];
      row.icon = name;
      trigger.innerHTML = icon(symbol) + "Иконка";
    }
    if (option || event.target === dialog || event.target.closest("[data-close-picker]")) dialog.close();
  });
  dialog.addEventListener("close", () => { dialog.remove(); trigger.focus({ preventScroll: true }); });
  document.body.append(dialog);
  dialog.showModal();
  dialog.querySelector('[aria-pressed="true"]')?.focus();
}
