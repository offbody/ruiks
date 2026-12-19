import { escapeHtml } from "./CaseCard.js";

export function projectUrl(value) {
  if (typeof value !== "string") return "";
  const input = value.trim();
  if (!input || /[\s\\]/.test(input) || input.startsWith("/")) return "";
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(input) ? input : "https://" + input);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    if (!url.hostname.includes(".") || url.hostname.startsWith(".")) return "";
    return url.href;
  } catch {
    return "";
  }
}

export function renderCaseWebsite(value) {
  const href = projectUrl(value);
  if (!href) return "";
  return `<a class="case-website" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" aria-label="Сайт проекта (откроется в новой вкладке)">
    Сайт
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg>
  </a>`;
}
