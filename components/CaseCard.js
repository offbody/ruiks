export const homeCaseCount = 6;

export function escapeHtml(value) { return String(value || "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char])); }

function normalizeCaseHref(caseItem) {
  if (caseItem.href && caseItem.href !== "#") return caseItem.href;
  return "/works/generated-case.html?id=" + encodeURIComponent(caseItem.id || "");
}

export function normalizeCoverCrop(crop) {
  const fallback = { x: 0, y: 0, w: 1, h: 1 };
  if (!crop || typeof crop !== "object") return fallback;
  const w = Math.max(0.24, Math.min(1, Number(crop.w) || 1));
  const h = Math.max(0.24, Math.min(1, Number(crop.h) || w));
  return {
    x: Math.max(0, Math.min(1 - w, Number(crop.x) || 0)),
    y: Math.max(0, Math.min(1 - h, Number(crop.y) || 0)),
    w,
    h,
  };
}

function getCoverImageStyle(crop) {
  if (!crop) return "";
  const normalized = normalizeCoverCrop(crop);
  const centerX = (normalized.x + normalized.w / 2) * 100;
  const centerY = (normalized.y + normalized.h / 2) * 100;
  const scale = Math.max(1, Math.min(4, 1 / Math.max(normalized.w, normalized.h)));
  return ' style="--cover-x: ' + centerX.toFixed(2) + '%; --cover-y: ' + centerY.toFixed(2) + '%; --cover-scale: ' + scale.toFixed(3) + ';"';
}

export function renderImageMedia(src, crop) {
  if (!src) return "";
  return '<img class="work-cover-image" src="' + escapeHtml(src) + '" alt="" aria-hidden="true" loading="lazy"' + getCoverImageStyle(crop) + ' />';
}

export function renderCoverMedia(caseItem) {
  return renderImageMedia(caseItem?.cover || "", caseItem?.coverCrop);
}

function caseCard(item, visible) {
  const tags = (item.tags || []).slice(0, 4)
    .map(tag => `<span>${escapeHtml(tag)}</span>`).join("");
  const metrics = (item.metrics || []).slice(0, 2)
    .map(metric => `<div><strong>${escapeHtml(metric.value)}</strong><span>${escapeHtml(metric.label)}</span></div>`).join("");

  const overlayColor = /^#[0-9a-f]{6}$/i.test(item.overlayColor || "") ? item.overlayColor : "#2a2e35";
  const channels = [1, 3, 5].map(index => parseInt(overlayColor.slice(index, index + 2), 16));
  const foreground = channels[0] * .299 + channels[1] * .587 + channels[2] * .114 > 160 ? "#21252b" : "#ffffff";
  return `<article class="work-card${visible ? " is-visible" : ""}" data-case-card data-case-id="${escapeHtml(item.id)}" data-categories="${escapeHtml((item.categories || []).join("|"))}" style="--overlay-color: ${overlayColor}; --overlay-ink: ${foreground}" data-reveal>
  <a class="work-card-link" href="${escapeHtml(normalizeCaseHref(item))}" aria-label="Открыть кейс ${escapeHtml(item.title)}"></a>
  <div class="work-card-top">
    <div class="work-visual">${renderCoverMedia(item)}</div>
    <div class="work-card-overlay">
      <div class="case-tags">${tags}</div>
      <div class="case-metrics">${metrics}</div>
    </div>
  </div>
  <div class="work-card-bottom">
    <span>${escapeHtml(item.client)}</span>
    <h3>${escapeHtml(item.title)}</h3>
    <p>${escapeHtml(item.description)}</p>
  </div>
</article>`;
}

// Static cards use the page reveal observer; replacements arrive after it was initialized.
export function renderCaseCards(items, { home = false, visible = false } = {}) {
  const selection = home ? items.slice(0, homeCaseCount) : items;
  return selection.map(item => caseCard(item, visible)).join("\n");
}
