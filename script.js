import { projectUrl, renderCaseWebsite } from "./components/CaseWebsite.js";
import { caseLinks, casePath, findCase, nextCase } from "./components/CaseLinks.js";
import { copyIcon, newProblem, pickProblemIcon, problemRows } from "./components/CaseProblems.js";
import { setupBlockDrag, setupTextHistory } from "./components/CaseEditor.js";
import { imageField, readImageFile, showBlockImage } from "./components/CaseImage.js";
import {
  defaultChapter, extractMetricsFromBlocks, initCaseContents, normalizeResults,
  normalizeTasks, renderCaseStory, storyBlocks
} from "./components/CaseStory.js";
import { initAiEffects } from "./components/AiEffects.js";
import { escapeHtml, normalizeCoverCrop, renderCaseCards, renderCoverMedia } from "./components/CaseCard.js";
import defaultCases from "./components/catalog.json" with { type: "json" };

const cookieNotice = document.querySelector(".cookie-notice");
if (cookieNotice) {
  const key = "ruix.cookieNotice.v1";
  const syncNotice = () => {
    try {
      cookieNotice.hidden = Number(localStorage.getItem(key)) > Date.now();
    } catch {
      cookieNotice.hidden = false;
    }
  };
  new ResizeObserver(() => {
    if (cookieNotice.offsetHeight) {
      document.body.style.setProperty("--notice-height", cookieNotice.offsetHeight + "px");
    }
  }).observe(cookieNotice);
  syncNotice();
  window.addEventListener("pageshow", syncNotice);
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) syncNotice();
  });
  cookieNotice.querySelector("button").addEventListener("click", () => {
    cookieNotice.hidden = true;
    try {
      localStorage.setItem(key, String(Date.now() + 180 * 86400000));
    } catch { /* Storage is disabled; dismiss for this page only. */ }
  });
}

// Timeweb serves index.html for dynamic paths. Switch before initializing the home page.
if (document.documentElement.classList.contains("case-route")) {
  const main = document.querySelector("main:not(.case-page)");
  if (main) {
    main.replaceChildren();
    main.className = "case-page generated-case";
    main.dataset.generatedCase = "";
    document.title = "Кейс РУИКС";
  }
}

const preloader = document.querySelector(".site-preloader");
const preloaderPercent = document.querySelector("[data-preloader-percent]");
const preloaderBar = document.querySelector("[data-preloader-bar]");
const isHomePage = Boolean(document.querySelector("[data-hero-globe]"));
const preloaderSessionKey = "ruix.homePreloader.seen";
let hasSeenHomePreloader = false;
try {
  hasSeenHomePreloader = sessionStorage.getItem(preloaderSessionKey) === "true";
} catch (error) {
  hasSeenHomePreloader = false;
}
const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const effects = document.querySelector(".ai-effects");
if (effects) initAiEffects(effects, reducedMotionQuery);
const shouldShowPreloader = Boolean(preloader && isHomePage && !hasSeenHomePreloader && !reducedMotionQuery.matches);
if (preloader && !shouldShowPreloader) {
  document.body.classList.add("skip-preloader", "is-page-ready");
  preloader.remove();
}
let preloaderTarget = shouldShowPreloader ? 18 : 100;
let preloaderValue = 0;
let preloaderDone = !shouldShowPreloader;
const preloaderWaitsForGlobe = shouldShowPreloader;
window.__ruixGlobeReady = !preloaderWaitsForGlobe;
window.__ruixPreloaderComplete = !shouldShowPreloader;

function setPreloaderTarget(value) {
  preloaderTarget = Math.max(preloaderTarget, Math.min(100, value));
}

function renderPreloaderProgress(value) {
  const rounded = Math.min(100, Math.round(value));
  preloaderPercent && (preloaderPercent.textContent = rounded + "%");
  preloaderBar?.style.setProperty("--preloader-progress", (value / 100).toFixed(4));
}

function finishPreloader() {
  if (preloaderDone) return;
  preloaderDone = true;
  preloaderValue = 100;
  renderPreloaderProgress(100);
  try { sessionStorage.setItem(preloaderSessionKey, "true"); } catch (error) {}
  window.setTimeout(() => {
    document.body.classList.add("is-page-ready");
    window.__ruixPreloaderComplete = true;
    window.dispatchEvent(new CustomEvent("ruix:preloader-complete"));
  }, 80);
}

function tickPreloader() {
  if (!preloader || preloaderDone) return;
  const easing = preloaderTarget === 100 ? 0.18 : 0.08;
  preloaderValue += (preloaderTarget - preloaderValue) * easing;
  if (preloaderTarget < 92) preloaderValue += 0.08;
  preloaderValue = Math.min(preloaderValue, preloaderTarget);
  renderPreloaderProgress(preloaderValue);

  if (preloaderTarget === 100 && preloaderValue >= 99.2) {
    finishPreloader();
    return;
  }

  requestAnimationFrame(tickPreloader);
}

if (shouldShowPreloader) {
  let preloaderPageLoaded = false;
  const syncPreloaderCompletion = () => {
    if (preloaderPageLoaded && window.__ruixGlobeReady) {
      setPreloaderTarget(100);
    } else if (preloaderPageLoaded) {
      setPreloaderTarget(88);
    }
  };

  document.body.classList.add("is-preloading");
  renderPreloaderProgress(0);
  requestAnimationFrame(tickPreloader);
  window.setTimeout(() => setPreloaderTarget(44), 120);
  window.setTimeout(() => setPreloaderTarget(68), 460);
  window.addEventListener("load", () => {
    preloaderPageLoaded = true;
    syncPreloaderCompletion();
  }, { once: true });
  window.addEventListener("ruix:globe-ready", syncPreloaderCompletion, { once: true });
  window.setTimeout(() => setPreloaderTarget(100), 1800);
} else {
  document.body.classList.add("is-page-ready");
  window.__ruixPreloaderComplete = true;
}

const cursor = document.querySelector(".cursor");
const progressBar = document.querySelector(".scroll-progress");

const coarsePointerQuery = window.matchMedia("(pointer: coarse)");

const menuToggle = document.querySelector(".menu-toggle");
const menuClose = document.querySelector(".menu-close");
const menuOverlay = document.querySelector(".menu-overlay");
const menuLinks = Array.from(document.querySelectorAll(".menu-nav a, .menu-phone, .menu-project"));

let ticking = false;
let lastScrollY = window.scrollY;

let headerTimer;
function keepHeaderVisible() {
  clearTimeout(headerTimer);
  document.body.classList.add("nav-keep-full");
  document.body.classList.remove("nav-compact");
  headerTimer = window.setTimeout(() => document.body.classList.remove("nav-keep-full"), 700);
}

try {
  if (sessionStorage.getItem("ruix.keepHeader") === "true") {
    sessionStorage.removeItem("ruix.keepHeader");
    keepHeaderVisible();
  }
} catch (error) {}

document.addEventListener("click", (event) => {
  const link = event.target.closest("a[href]:not([target]):not([download])");
  if (!link || link.origin !== location.origin || event.defaultPrevented ||
      event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  keepHeaderVisible();
  if (link.pathname !== location.pathname || link.search !== location.search) {
    try { sessionStorage.setItem("ruix.keepHeader", "true"); } catch (error) {}
  }
});

const pageRegions = document.querySelectorAll(".site-header, main, .footer-strip");
function setDialogVisible(overlay, isOpen, returnTo) {
  if (!overlay) return;
  pageRegions.forEach((element) => { element.inert = isOpen; });
  overlay.inert = !isOpen;
  overlay.setAttribute("aria-hidden", String(!isOpen));
  if (!isOpen) {
    returnTo?.focus({ preventScroll: true });
    return;
  }
  overlay.scrollTop = 0;
  overlay.querySelectorAll(".project-panel, .project-aside, .project-form-wrap, .admin-panel, .admin-workspace").forEach((el) => { el.scrollTop = 0; });
  const dialog = overlay.querySelector('[role="dialog"]');
  dialog.tabIndex = -1;
  dialog.focus({ preventScroll: true });
}


function setMenuOpen(isOpen) {
  document.body.classList.toggle("menu-open", isOpen);
  menuToggle?.setAttribute("aria-expanded", String(isOpen));
  menuToggle?.setAttribute("aria-label", isOpen ? "Закрыть меню" : "Открыть меню");
  setDialogVisible(menuOverlay, isOpen, menuToggle);
}

menuToggle?.addEventListener("click", () => {
  setMenuOpen(!document.body.classList.contains("menu-open"));
});

menuClose?.addEventListener("click", () => setMenuOpen(false));
menuLinks.forEach((link) => {
  if (!link.hasAttribute("data-project-open")) link.addEventListener("click", () => setMenuOpen(false));
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && document.body.classList.contains("menu-open")) {
    setMenuOpen(false);
  }
});

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}
for (const link of document.querySelectorAll(".nav a, .menu-nav a")) {
  const isCurrent = !link.hash && (link.pathname === location.pathname ||
    (link.pathname === "/cases.html" && location.pathname.startsWith("/works/")));
  if (isCurrent) link.setAttribute("aria-current", "page");
}

function updateScrollEffects() {
  const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const currentScrollY = window.scrollY;
  const progress = clamp(currentScrollY / maxScroll, 0, 1);
  const scrollDelta = currentScrollY - lastScrollY;

  progressBar?.style.setProperty("--scroll-progress", progress.toFixed(4));
  document.body.classList.toggle("is-scrolled", currentScrollY > 24);

  if (currentScrollY <= 8 || scrollDelta < -6 || document.body.classList.contains("menu-open") || document.body.classList.contains("nav-keep-full")) {
    document.body.classList.remove("nav-compact");
  } else if (currentScrollY > 72 && scrollDelta > 6 && !document.querySelector(".site-header :focus-visible")) {
    document.body.classList.add("nav-compact");
  }
  if (Math.abs(scrollDelta) > 6 || currentScrollY <= 8) lastScrollY = currentScrollY;
}

function requestScrollEffects() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    updateScrollEffects();
    ticking = false;
  });
}

const revealObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        revealObserver.unobserve(entry.target);
      }
    });
  },
  { threshold: 0, rootMargin: "0px 0px 24px" },
);

document.querySelectorAll("[data-reveal]").forEach((element) => {
  const siblings = element.parentElement.children;
  const index = Array.prototype.indexOf.call(siblings, element);
  const stagger = element.matches(".service-card, .stack-column, .team-grid article, [data-service-item], .work-card, .directory-card, .solution-grid article");
  if (stagger) element.style.setProperty("--reveal-delay", (index % 4) * 35 + "ms");
  revealObserver.observe(element);
});

window.addEventListener("resize", updateScrollEffects);
window.addEventListener("scroll", requestScrollEffects, { passive: true });

window.addEventListener("pointermove", (event) => {
  if (!cursor || event.pointerType === "touch") return;
  cursor.style.translate = event.clientX + "px " + event.clientY + "px";
  cursor.classList.add("is-visible");
}, { passive: true });

const hideCursor = () => cursor?.classList.remove("is-visible", "is-active");
document.documentElement.addEventListener("pointerleave", hideCursor);
window.addEventListener("blur", hideCursor);

const cursorInteractiveSelector = 'a, button, input, textarea, select, label, [role="button"], .admin-crop-frame, .admin-crop-handle';
document.addEventListener("pointerover", (event) => {
  if (event.target.closest(cursorInteractiveSelector)) cursor?.classList.add("is-active");
});
document.addEventListener("pointerout", (event) => {
  if (!event.target.closest(cursorInteractiveSelector)) return;
  if (event.relatedTarget?.closest?.(cursorInteractiveSelector)) return;
  cursor?.classList.remove("is-active");
});

updateScrollEffects();


const projectOverlay = document.querySelector(".project-overlay");
const projectOpenButtons = Array.from(document.querySelectorAll("[data-project-open]"));
const projectClose = document.querySelector(".project-close");
const projectForm = document.querySelector("[data-project-form]");
const projectStatus = document.querySelector("[data-project-status]");
const budgetSelect = document.querySelector("[data-budget-select]");
const budgetToggle = budgetSelect?.querySelector(".budget-toggle");
const budgetLabel = budgetSelect?.querySelector("[data-budget-label]");
const budgetInput = budgetSelect?.querySelector('input[name="budget"]');
const budgetOptions = Array.from(budgetSelect?.querySelectorAll("[data-budget-option]") || []);
/* File uploads are parked for the first Worker-to-Telegram version.
const fileInput = document.querySelector("[data-file-input]");
const fileLabel = document.querySelector("[data-file-label]");
*/
let lastProjectTrigger = null;

function setProjectOpen(isOpen, trigger) {
  document.body.classList.toggle("project-open", isOpen);
  if (isOpen) lastProjectTrigger = trigger;
  setDialogVisible(projectOverlay, isOpen, lastProjectTrigger);
  projectOpenButtons.forEach((button) => button.setAttribute("aria-expanded", String(isOpen)));

  if (isOpen) {
    if (projectForm && (!projectFunctionId || !projectCaptchaKey)) {
      projectSubmit.disabled = true;
      projectError("Отправка через сайт пока недоступна.");
    }
    if (!coarsePointerQuery.matches && window.innerWidth > 1180) {
      projectForm?.querySelector("input")?.focus({ preventScroll: true });
    }
  } else {
    cancelProjectCheck?.();
    budgetSelect?.classList.remove("is-open");
    budgetToggle?.setAttribute("aria-expanded", "false");

  }
}

projectOpenButtons.forEach((button) => {
  button.addEventListener("click", (event) => {
    event.preventDefault();
    const fromMenu = document.body.classList.contains("menu-open");
    if (fromMenu) setMenuOpen(false);
    setProjectOpen(true, fromMenu ? menuToggle : button);
  });
});

projectClose?.addEventListener("click", () => setProjectOpen(false));

budgetToggle?.addEventListener("click", () => {
  const isOpen = !budgetSelect.classList.contains("is-open");
  budgetSelect.classList.toggle("is-open", isOpen);
  budgetToggle.setAttribute("aria-expanded", String(isOpen));
});

budgetOptions.forEach((option) => {
  option.addEventListener("click", () => {
    const value = option.dataset.budgetOption || option.textContent.trim();
    budgetLabel.textContent = value;
    budgetInput.value = value;
    budgetOptions.forEach((item) => item.setAttribute("aria-selected", String(item === option)));
    budgetSelect.classList.remove("is-open");
    budgetToggle.setAttribute("aria-expanded", "false");
    budgetToggle.focus({ preventScroll: true });
  });
});

window.addEventListener("click", (event) => {
  if (!budgetSelect?.contains(event.target)) {
    budgetSelect?.classList.remove("is-open");
    budgetToggle?.setAttribute("aria-expanded", "false");
  }
});

/*
fileInput?.addEventListener("change", () => {
  const fileName = fileInput.files?.[0]?.name;
  fileLabel.textContent = fileName || "Прикрепить файл";
});
*/

// Public IDs only. Mail credentials live in the Yandex function.
const projectFunctionId = "d4erq3l5gs0l6csa5q3s";
const projectCaptchaKey = "ysc1_4aokJ5k3QxXsZugb5Rb6YjBjrwXaU8NST7O2UXXSda98d332";
const projectSubmit = projectForm?.querySelector(".project-submit");
const initialBudget = budgetLabel?.textContent;
let captchaScript;
let cancelProjectCheck;
let sending = false;

function loadProjectCaptcha() {
  if (window.smartCaptcha) return Promise.resolve(window.smartCaptcha);
  if (captchaScript) return captchaScript;
  captchaScript = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const failed = () => {
      clearTimeout(timer);
      captchaScript = undefined;
      script.remove();
      reject(new Error("Captcha unavailable"));
    };
    const timer = setTimeout(failed, 12000);
    window.ruiksCaptchaReady = () => {
      clearTimeout(timer);
      resolve(window.smartCaptcha);
    };
    script.src = "https://smartcaptcha.cloud.yandex.ru/captcha.js?render=onload&onload=ruiksCaptchaReady";
    script.onerror = failed;
    document.head.appendChild(script);
  });
  return captchaScript;
}

function checkProjectSubmission() {
  return new Promise((resolve, reject) => {
    let widget, api, closedTimer;
    const container = document.createElement("div");
    document.body.appendChild(container);
    const cancel = () => finish("");
    const failed = () => finish(null);
    const timeout = setTimeout(failed, 120000);
    cancelProjectCheck = cancel;

    function finish(token) {
      if (cancelProjectCheck !== cancel) return;
      cancelProjectCheck = undefined;
      clearTimeout(timeout);
      clearTimeout(closedTimer);
      if (token === null) reject(new Error("Captcha unavailable"));
      else resolve(token);
      try {
        if (widget !== undefined) api.destroy(widget);
      } finally { container.remove(); }
    }

    loadProjectCaptcha().then(captcha => {
      if (cancelProjectCheck !== cancel) return;
      api = captcha;
      widget = api.render(container, {
        sitekey: projectCaptchaKey, hl: "ru", invisible: true, hideShield: true,
        callback: token => finish(token || null)
      });
      api.subscribe(widget, "network-error", failed);
      api.subscribe(widget, "javascript-error", failed);
      // The challenge can close just before the success callback arrives.
      api.subscribe(widget, "challenge-hidden", () => { closedTimer = setTimeout(cancel, 500); });
      api.execute(widget);
    }).catch(failed);
  });
}

function projectError(message) {
  projectStatus.textContent = message + " ";
  const link = document.createElement("a");
  link.href = "mailto:hello@ruiks.ru";
  link.textContent = "Написать на hello@ruiks.ru";
  projectStatus.append(link);
}

projectForm?.addEventListener("input", event => {
  event.target.setCustomValidity?.("");
  if (!sending && projectFunctionId && projectCaptchaKey) projectStatus.textContent = "";
});

projectForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (sending || !projectFunctionId || !projectCaptchaKey) return;
  const fields = new FormData(projectForm);
  const data = Object.fromEntries(["name", "company", "phone", "email", "budget", "message"]
    .map(key => [key, fields.get(key).trim()]));
  data.source = fields.getAll("source");
  data.privacy = fields.has("privacy");
  data.mailing = fields.has("mailing");
  const controlsByName = projectForm.elements;
  controlsByName.namedItem("name").setCustomValidity(data.name ? "" : "Укажите имя.");
  const validPhone = /^\+?[\d ().-]+$/.test(data.phone) && /^\d{7,15}$/.test(data.phone.replace(/\D/g, ""));
  controlsByName.phone.setCustomValidity(validPhone ? "" : "Проверьте номер телефона.");
  const validEmail = /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(data.email);
  controlsByName.email.setCustomValidity(validEmail ? "" : "Проверьте адрес электронной почты.");
  if (!projectForm.reportValidity()) return;
  sending = true;
  const controls = Array.from(projectForm.elements).filter(el => !el.disabled);
  controls.forEach(el => { el.disabled = true; });
  projectSubmit.textContent = "Проверяем…";
  projectStatus.textContent = "";
  try {
    data.token = await checkProjectSubmission();
    if (!data.token) return;
    projectSubmit.textContent = "Отправляем…";
    const response = await fetch("https://functions.yandexcloud.net/" + projectFunctionId, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data), credentials: "omit", redirect: "error", signal: AbortSignal.timeout(30000)
    });
    const result = await response.json();
    if (response.ok && result.code === "accepted") {
      projectForm.reset();
      budgetInput.value = "";
      budgetLabel.textContent = initialBudget;
      budgetOptions.forEach(item => item.setAttribute("aria-selected", "false"));
      projectStatus.textContent = "Спасибо! Заявка принята. Мы свяжемся с вами.";
    } else if (result.code === "captcha") {
      projectStatus.textContent = "Проверка не пройдена. Попробуйте отправить заявку ещё раз.";
    } else if (result.code === "invalid") {
      projectStatus.textContent = "Проверьте контактные данные и согласие на обработку.";
    } else {
      projectError("Не удалось отправить заявку. Попробуйте ещё раз.");
    }
  } catch {
    projectError(data.token ? "Не удалось подтвердить отправку. Введённые данные сохранены в форме."
      : "Не удалось пройти проверку. Попробуйте ещё раз.");
  } finally {
    sending = false;
    controls.forEach(el => { el.disabled = false; });
    projectSubmit.textContent = "Отправить";
  }
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && document.body.classList.contains("project-open")) {
    if (cancelProjectCheck) return cancelProjectCheck();
    if (budgetSelect?.classList.contains("is-open")) {
      budgetSelect.classList.remove("is-open");
      budgetToggle.setAttribute("aria-expanded", "false");
      budgetToggle.focus({ preventScroll: true });
    } else {
      setProjectOpen(false);
    }
  }
  if (event.key === "Escape" && document.body.classList.contains("admin-open")) {
    const openSelect = document.querySelector(".admin-select.is-open");
    if (openSelect) {
      openSelect.classList.remove("is-open");
      openSelect.querySelector("button")?.focus({ preventScroll: true });
    } else {
      closeAdmin();
    }
  }
});


// product-strip-floating-previews-20260704
const productPreviewLinks = Array.from(document.querySelectorAll('[data-service-item]'));
const productPreviewState = { activeLink: null, activePreview: null };
function clampNumber(value, min, max) {
  return Math.min(Math.max(value, min), max);
}
function positionProductPreview(link, preview) {
  if (!link || !preview) return;
  const rect = link.getBoundingClientRect();
  const width = preview.offsetWidth || 270;
  const height = preview.offsetHeight || 210;
  const gap = Math.min(42, Math.max(22, window.innerWidth * 0.022));
  const preferRight = rect.left + rect.width / 2 < window.innerWidth / 2;
  const rawX = preferRight ? rect.right + gap + width / 2 : rect.left - gap - width / 2;
  const rawY = rect.top + rect.height / 2 - height / 2;
  const x = clampNumber(rawX, 16 + width / 2, window.innerWidth - 16 - width / 2);
  const y = clampNumber(rawY, 16, window.innerHeight - 16 - height);
  preview.style.setProperty('--service-preview-x', x + 'px');
  preview.style.setProperty('--service-preview-y', y + 'px');
}
function showProductPreview(link) {
  const preview = link?.__servicePreview;
  if (!preview || coarsePointerQuery.matches) return;
  productPreviewState.activePreview?.classList.remove('is-floating-visible');
  productPreviewState.activeLink = link;
  productPreviewState.activePreview = preview;
  preview.setAttribute('aria-hidden', 'false');
  positionProductPreview(link, preview);
  requestAnimationFrame(() => {
    if (productPreviewState.activePreview === preview) preview.classList.add('is-floating-visible');
  });
}
function hideProductPreview(link) {
  const preview = link?.__servicePreview;
  if (!preview) return;
  preview.classList.remove('is-floating-visible');
  preview.setAttribute('aria-hidden', 'true');
  if (productPreviewState.activePreview === preview) {
    productPreviewState.activeLink = null;
    productPreviewState.activePreview = null;
  }
}
if (productPreviewLinks.length) {
  productPreviewLinks.forEach((link) => {
    const preview = link.querySelector('[data-service-preview]');
    if (!preview) return;
    link.__servicePreview = preview;
    preview.classList.add('service-hover-preview-floating');
    document.body.appendChild(preview);
    link.addEventListener('pointerenter', () => showProductPreview(link));
    link.addEventListener('pointerleave', () => hideProductPreview(link));
    link.addEventListener('focus', () => showProductPreview(link));
    link.addEventListener('blur', () => hideProductPreview(link));
  });
  window.addEventListener('scroll', () => {
    if (productPreviewState.activeLink && productPreviewState.activePreview) {
      positionProductPreview(productPreviewState.activeLink, productPreviewState.activePreview);
    }
  }, { passive: true });
  window.addEventListener('resize', () => {
    if (productPreviewState.activeLink && productPreviewState.activePreview) {
      positionProductPreview(productPreviewState.activeLink, productPreviewState.activePreview);
    }
  }, { passive: true });
}

const caseFilterButtons = Array.from(document.querySelectorAll("[data-case-filter]"));
const caseCards = Array.from(document.querySelectorAll("[data-case-card]"));

// Keep existing bookmarks and locally edited cases in the renamed categories.
const categoryAliases = new Map([
  ["Корпоративные порталы", "Корпоративные сайты"],
  ["AI агенты и автоматизация", "AI-агенты и автоматизация"],
  ["MVP/MLP решения", "Исследования UX/CX"],
]);
const currentCategory = value => categoryAliases.get(value) || value;

function getCaseCategories(card) {
  return (card.getAttribute("data-categories") || "")
    .split("|")
    .map((item) => item.trim())
    .filter(Boolean);
}

function applyCaseFilter(category, syncUrl = true) {
  if (!caseFilterButtons.length || !caseCards.length) return;
  const selected = category || "";

  caseFilterButtons.forEach((button) => {
    const isActive = button.getAttribute("data-case-filter") === selected;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });

  caseCards.forEach((card) => {
    card.hidden = Boolean(selected && !getCaseCategories(card).includes(selected));
    if (!card.hidden) card.classList.add("is-visible");
  });
  requestScrollEffects();

  if (syncUrl) {
    const url = new URL(window.location.href);
    if (selected) url.searchParams.set("category", selected);
    else url.searchParams.delete("category");
    window.history.replaceState({}, "", url);
  }
}

if (caseFilterButtons.length && caseCards.length) {
  const params = new URLSearchParams(window.location.search);
  const initialCategory = currentCategory(params.get("category") || "");
  const hasInitialCategory = caseFilterButtons.some((button) => button.getAttribute("data-case-filter") === initialCategory);
  applyCaseFilter(hasInitialCategory ? initialCategory : "", false);

  caseFilterButtons.forEach((button) => {
    button.addEventListener("click", () => applyCaseFilter(button.getAttribute("data-case-filter") || ""));
  });
}

const caseAdminTrigger = document.querySelector("[data-admin-open]");
const casesGrid = document.querySelector(".works-grid-section .works-grid");
const homeCasesGrid = document.querySelector(".works-grid-home");
const casePreviewKey = "ruix.casePreview.v1";
const customTagStorageKey = "ruix.caseTags.v1";
const casesApi = ["localhost", "127.0.0.1"].includes(location.hostname)
  ? "http://127.0.0.1:8787"
  : "https://ruiks-cases-012ccdf7.woodhouserec.workers.dev";
let editorSession = null;
let catalogVersion = null;
let publishedCases = null;
let savingCases = false;

async function caseRequest(path, method = "GET", data, cookie = method !== "GET" && !editorSession?.token) {
  const headers = {};
  if (cookie) headers["X-Ruiks-Editor"] = "1";
  else if (method !== "GET" && editorSession?.token) headers.Authorization = "Bearer " + editorSession.token;
  const file = data instanceof Blob;
  if (data && !file) headers["Content-Type"] = "application/json";
  let response;
  try {
    response = await fetch(casesApi + path, {
      method, headers, body: file ? data : JSON.stringify(data), credentials: cookie ? "include" : "omit",
      cache: "no-store", signal: AbortSignal.timeout(file ? 60000 : 15000),
    });
  } catch {
    throw new Error("Нет связи с сервером кейсов. Проверьте подключение и повторите попытку.");
  }
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 && editorSession) {
      editorSession = null;
      setAdminMode(false);
    }
    throw Object.assign(new Error(result.message || "Не удалось выполнить запрос."), { status: response.status });
  }
  return result;
}

async function uploadCaseImage(src) {
  if (!src?.startsWith("data:")) return src;
  const blob = await (await fetch(src)).blob();
  return (await caseRequest("/media", "POST", blob)).url;
}

async function getPublishedCases() {
  const result = await caseRequest("/cases");
  publishedCases = result.cases && caseLinks(result.cases);
  catalogVersion = result.version;
  renderPublishedCases();
}
const blockTypes = [
  ["image", "Изображение на всю ширину"],
  ["results", "Результаты"],
  ["team", "Команда"],
  ["heading", "Крупный заголовок"],
  ["text", "Текст"],
  ["problem", "Проблема и цель"],
  ["issues", "Проблема"],
  ["tasks", "Задачи"],
];

function getWorkingCases() { return publishedCases ?? defaultCases; }

function loadPreviewCase() {
  try {
    return JSON.parse(localStorage.getItem(casePreviewKey) || "null");
  } catch (error) {
    return null;
  }
}

function showCaseWebsite(root, item) {
  const heading = root.querySelector(".case-hero h1");
  if (!heading || !item.website) return;
  if (!heading.parentElement.classList.contains("case-hero-heading")) {
    const row = document.createElement("div");
    row.className = "case-hero-heading";
    heading.before(row);
    row.append(heading);
  }
  heading.parentElement.insertAdjacentHTML("beforeend", renderCaseWebsite(item.website));
  const description = root.querySelector(".case-hero-grid p");
  description?.insertAdjacentHTML("beforeend", '<span class="case-website-mobile">' + renderCaseWebsite(item.website) + '</span>');
}

function renderOriginalStory(root) {
  const { blocks } = originalStoryData(root);
  root.querySelector(".case-hero").insertAdjacentHTML("afterend", renderCaseStory(blocks));
  root.querySelectorAll(":scope > :is(.case-brief,.case-detail-section,.case-results,.case-team)").forEach(el => el.remove());
  initCaseContents(root);
}

function updateCaseNavigation(root, item) {
  const next = nextCase(getWorkingCases(), item);
  const link = root.querySelector(".case-next a");
  root.querySelector(".case-next .section-label").textContent = next ? "Следующий кейс" : "Все проекты";
  link.href = next ? casePath(next) : "/cases.html";
  link.textContent = next ? next.title : "Вернуться к кейсам";
}

function renderGeneratedCasePage() {
  const root = document.querySelector("main.case-page");
  if (!root) return;
  const params = new URLSearchParams(window.location.search);
  const id = params.get("id") || "";
  const caseItem = isPreview ? loadPreviewCase() : findCase(getWorkingCases(), location.pathname, id);
  if (!caseItem) {
    root.innerHTML = '<section class="case-hero section"><h1>Кейс не найден</h1><div class="case-hero-grid"><p>Вернитесь на страницу кейсов и выберите другой проект.</p></div></section>';
    return;
  }
  document.title = caseItem.title + " — кейс РУИКС";
  if (!isPreview && casePath(caseItem) !== location.pathname) {
    params.delete("id");
    const query = params.toString();
    history.replaceState(history.state, "", casePath(caseItem) + (query ? "?" + query : "") + location.hash);
  }
  if (!root.hasAttribute("data-generated-case") && !caseItem.edited) {
    renderOriginalStory(root);
    showCaseWebsite(root, caseItem);
    updateCaseNavigation(root, caseItem);
    return;
  }
  root.classList.add("generated-case");
  document.querySelector('meta[name="description"]').content = caseItem.description;
  const tags = (caseItem.tags || []).map((tag) => '<span>' + escapeHtml(tag) + '</span>').join("");
  const categories = (caseItem.categories || []).slice(0, 2).map((item) => '<span>' + escapeHtml(item) + '</span>').join("");
  const sections = renderCaseStory(caseItem.blocks || [], caseItem.metrics);
  root.innerHTML = '<section class="case-hero section"><div class="case-hero-meta" data-reveal><span>2026</span><span>' + escapeHtml(caseItem.client) + '</span>' + categories + '</div><h1 data-reveal>' + escapeHtml(caseItem.title) + '</h1><div class="case-hero-grid"><p data-reveal>' + escapeHtml(caseItem.description) + '</p><div class="case-tags" data-reveal>' + tags + '</div></div>' + '</section>' + sections + '<section class="case-next section"><span class="section-label" data-reveal></span><a data-reveal></a></section>';
  updateCaseNavigation(root, caseItem);
  showCaseWebsite(root, caseItem);
  initCaseContents(root);
  document.querySelectorAll("[data-reveal]").forEach((element) => {
    element.style.setProperty("--reveal-delay", "0ms");
    element.classList.add("is-visible");
  });
}

function renderPublishedCases() {
  const saved = publishedCases;
  if (!saved) return;
  if (casesGrid) {
    casesGrid.innerHTML = renderCaseCards(saved, { visible: true });
    caseCards.splice(0, caseCards.length, ...Array.from(document.querySelectorAll("[data-case-card]")));
    for (const button of caseFilterButtons) {
      const category = button.dataset.caseFilter;
      button.querySelector("span").textContent = saved.filter(item => !category || item.categories.includes(category)).length;
    }
    const active = document.querySelector("[data-case-filter].is-active")?.getAttribute("data-case-filter") || "";
    applyCaseFilter(active, false);
  }
  if (homeCasesGrid) {
    homeCasesGrid.innerHTML = renderCaseCards(saved, { home: true, visible: true });
    for (const link of productPreviewLinks) {
      const item = saved.find(project => project.categories.includes(link.dataset.category));
      const preview = link.__servicePreview;
      if (!preview) continue;
      preview.hidden = !item;
      if (!item) continue;
      const slug = item.href?.match(/^\/?works\/([\w-]+)\/?$/)?.[1];
      link.dataset.caseSlug = slug || item.id;
      preview.querySelector("p").textContent = item.title;
      preview.querySelector("small").textContent = item.client;
      preview.querySelector(".service-hover-cover").innerHTML = renderCoverMedia(item);
    }
  }
}

function uniqueValues(values) {
  return Array.from(new Set(values.map((item) => String(item || "").trim()).filter(Boolean)));
}

function loadCustomTags() {
  try {
    const parsed = JSON.parse(localStorage.getItem(customTagStorageKey) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return [];
  }
}

function saveCustomTag(tag) {
  const tags = uniqueValues([...loadCustomTags(), tag]);
  localStorage.setItem(customTagStorageKey, JSON.stringify(tags));
}

function getKnownCategories() {
  const fromFilters = Array.from(document.querySelectorAll("[data-case-filter]")).map((button) => button.getAttribute("data-case-filter") || "");
  const fromCases = getWorkingCases().flatMap((item) => item.categories || []);
  return uniqueValues([...fromFilters, ...fromCases]);
}

function getKnownTags() {
  const fromDom = Array.from(document.querySelectorAll("[data-case-card] .case-tags span")).map((item) => item.textContent);
  const fromCases = getWorkingCases().flatMap((item) => item.tags || []);
  return uniqueValues([...fromDom, ...fromCases, ...loadCustomTags()]);
}

function createDraft() {
  return { title: "", client: "", description: "", website: "", categories: [], tags: [], cover: "", coverCrop: null, overlayColor: "#2a2e35", blocks: [] };
}

let draftCase = createDraft();
let adminCases = [];
let draggedOrderIndex = null;
let editingCaseIndex = null;

function renderDropdownOptions(type) {
  const overlay = document.querySelector(".admin-overlay");
  const menu = overlay?.querySelector('[data-admin-options="' + type + '"]');
  if (!menu) return;
  const options = type === "categories" ? getKnownCategories() : getKnownTags();
  const selected = draftCase[type] || [];
  const rows = options.map((option) => '<label class="admin-option"><input type="checkbox" data-admin-choice="' + type + '" value="' + escapeHtml(option) + '" ' + (selected.includes(option) ? "checked" : "") + ' /><span>' + escapeHtml(option) + '</span></label>').join("");
  const addNew = type === "tags" ? '<div class="admin-new-tag" data-new-tag><button class="admin-new-tag-toggle" type="button" data-new-tag-toggle>Новый тег +</button><div class="admin-new-tag-form" hidden><input data-new-tag-input placeholder="Название тега" /><button type="button" data-new-tag-save>+</button></div></div>' : "";
  menu.innerHTML = rows + addNew;
  updateDropdownLabel(type);
}

function updateDropdownLabel(type) {
  const overlay = document.querySelector(".admin-overlay");
  const label = overlay?.querySelector('[data-admin-selected="' + type + '"]');
  if (!label) return;
  const selected = draftCase[type] || [];
  label.textContent = selected.length ? selected.join(", ") : (type === "categories" ? "Выберите категории" : "Выберите теги");
}

function syncDraftFromInputs() {
  const overlay = document.querySelector(".admin-overlay");
  if (!overlay) return;
  draftCase.title = overlay.querySelector('[data-case-input="title"]')?.value.trim() || "";
  draftCase.client = overlay.querySelector('[data-case-input="client"]')?.value.trim() || "";
  draftCase.description = overlay.querySelector('[data-case-input="description"]')?.value.trim() || "";
  draftCase.website = overlay.querySelector('[data-case-input="website"]').value.trim();
  draftCase.overlayColor = overlay.querySelector('[data-case-input="overlayColor"]')?.value || "#2a2e35";
}

function updateDraftPath() {
  const { client, title } = draftCase;
  const edited = adminCases[editingCaseIndex];
  const draft = { ...edited, edited: true, client: client || "РУИКС", title: title || "Новый проект" };
  const items = adminCases.filter(item => item !== edited);
  const path = caseLinks([...items, draft]).at(-1).href;
  document.querySelector("[data-draft-path]").textContent = "Адрес кейса: " + path;
}

function validWebsiteField() {
  const input = document.querySelector('[data-case-input="website"]');
  if (!input.value.trim() || projectUrl(input.value)) return true;
  setAdminTab("info");
  input.setCustomValidity("Укажите адрес сайта, например https://example.ru");
  input.reportValidity();
  return false;
}

function validOverlayColor() {
  const input = document.querySelector('[data-case-input="overlayColor"]');
  if (/^#[0-9a-f]{6}$/i.test(input.value)) return true;
  setAdminTab("info");
  input.setCustomValidity("Укажите цвет в формате #2a2e35");
  input.reportValidity();
  return false;
}

function buildDraftCase(persisted = false) {
  syncDraftFromInputs();
  const editedCase = editingCaseIndex !== null ? adminCases[editingCaseIndex] : null;
  const caseId = persisted ? (editedCase?.id || "custom-" + Date.now()) : "preview-" + Date.now();
  const metrics = extractMetricsFromBlocks(draftCase.blocks);
  return {
    id: caseId,
    title: draftCase.title || "Новый проект",
    client: draftCase.client || "РУИКС",
    description: draftCase.description || "Описание проекта",
    website: projectUrl(draftCase.website),
    categories: draftCase.categories || [],
    tags: draftCase.tags || [],
    metrics,
    cover: draftCase.cover || "",
    coverCrop: draftCase.coverCrop ? normalizeCoverCrop(draftCase.coverCrop) : null,
    overlayColor: draftCase.overlayColor,
    href: editedCase?.href,
    previousPaths: editedCase?.previousPaths,
    edited: true,
    blocks: structuredClone(draftCase.blocks),
  };
}

function createAdminOverlay() {
  if (!caseAdminTrigger || document.querySelector(".admin-overlay")) return;
  const overlay = document.createElement("div");
  overlay.className = "admin-overlay";
  overlay.setAttribute("aria-hidden", "true");
  overlay.inert = true;
  const blockButtons = blockTypes.map(([type, label]) => '<button class="admin-chip" type="button" data-add-block="' + type + '">' + label + ' +</button>').join("");
  const descriptionFields = `<div class="admin-field-wide admin-description">
    <label class="admin-field"><span>Описание</span><textarea data-case-input="description"></textarea></label>
    <label class="admin-field"><span>Сайт</span><input data-case-input="website" inputmode="url" autocomplete="url" placeholder="https://" spellcheck="false" maxlength="2048" /></label>
  </div>`;
  overlay.innerHTML = '<div class="admin-panel" role="dialog" aria-modal="true" aria-labelledby="admin-title"><div class="admin-aside"><a class="admin-brand" href="/index.html#top">руикс</a><div class="admin-intro"><h2 id="admin-title">Добавить проект</h2><p data-admin-subtitle>Если Вы имеете доступ в панель добавления проектов - введите авторизационные данные</p></div></div><div class="admin-workspace"><button class="admin-close" type="button" aria-label="Закрыть панель"><span></span><span></span></button><form class="admin-auth" data-admin-auth><label class="admin-field"><span>Логин</span><input name="login" autocomplete="username" required /></label><label class="admin-field"><span>Пароль</span><input name="password" type="password" autocomplete="current-password" required /></label><button class="admin-primary admin-auth-submit" type="submit"><span>Войти</span></button><p class="admin-status" data-admin-status></p></form><div class="admin-editor" data-admin-editor hidden><div class="admin-tabs"><button class="admin-tab is-active" type="button" data-admin-tab="info">Основная информация</button><button class="admin-tab" type="button" data-admin-tab="structure">Структура кейса</button><button class="admin-tab" type="button" data-admin-tab="order">Порядок</button><button class="admin-secondary admin-logout" type="button" data-admin-logout>Выход</button></div><section data-admin-pane="info"><div class="admin-form-grid"><label class="admin-field"><span>Название</span><input data-case-input="title" /></label><label class="admin-field"><span>Клиент</span><input data-case-input="client" /></label>' + descriptionFields + '<div class="admin-select" data-admin-select="categories"><button class="admin-select-toggle" type="button" data-admin-select-toggle="categories"><span>Категории</span><strong data-admin-selected="categories">Выберите категории</strong></button><div class="admin-select-menu" data-admin-options="categories"></div></div><div class="admin-select" data-admin-select="tags"><button class="admin-select-toggle" type="button" data-admin-select-toggle="tags"><span>Теги</span><strong data-admin-selected="tags">Выберите теги</strong></button><div class="admin-select-menu" data-admin-options="tags"></div></div><div class="admin-cover admin-field-wide"><div class="admin-cover-head"><span>Обложка</span><label class="admin-cover-upload"><input type="file" accept="image/*" data-cover-input /><span>Загрузить обложку</span></label></div><div class="admin-cover-preview" data-cover-preview><span>Загрузите изображение для кадрирования</span></div></div></div><div class="admin-actions"><button class="admin-secondary" type="button" data-preview-case>Превью</button><button class="admin-primary" type="button" data-save-case>Сохранить</button><button class="admin-secondary" type="button" data-reset-case>Очистить</button></div><p class="admin-status" data-admin-status></p></section><section data-admin-pane="structure" hidden><ul class="admin-block-list" data-block-list></ul><div class="admin-divider"></div><div><div class="admin-block-library">' + blockButtons + '</div></div><div class="admin-actions"><button class="admin-secondary" type="button" data-preview-case>Превью</button><button class="admin-primary" type="button" data-save-case>Сохранить</button><button class="admin-secondary" type="button" data-reset-case>Очистить</button></div></section><section data-admin-pane="order" hidden><p class="admin-status">Перетаскивайте кейсы, чтобы изменить порядок на странице.</p><ul class="admin-order-list" data-order-list></ul><div class="admin-actions"><button class="admin-primary" type="button" data-save-order>Сохранить порядок</button></div></section></div></div></div>';
  document.body.appendChild(overlay);
  const clientField = overlay.querySelector('[data-case-input="client"]').closest("label");
  const clientGroup = document.createElement("div");
  clientGroup.className = "admin-client";
  clientField.replaceWith(clientGroup);
  clientGroup.append(clientField);
  clientGroup.insertAdjacentHTML("beforeend", "<small data-draft-path></small>");
  const notice = document.createElement("p");
  notice.className = "admin-status catalog-status";
  notice.setAttribute("role", "status");
  overlay.querySelector("[data-admin-editor]").prepend(notice);
  const tabs = overlay.querySelector(".admin-tabs");
  tabs.innerHTML = '<div class="admin-tabs-browse"><button class="admin-tab is-active" type="button" data-admin-tab="order">Порядок выдачи</button></div><div class="admin-tabs-edit" hidden><button class="admin-tab" type="button" data-admin-tab="info">Основная информация</button><button class="admin-tab" type="button" data-admin-tab="structure">Структура кейса</button></div><div class="admin-tabs-actions"><button class="admin-primary admin-create" type="button" data-create-case><span aria-hidden="true">+</span> Создать кейс</button><button class="admin-secondary admin-logout" type="button" data-admin-logout>Выход</button><button class="admin-edit-close" type="button" data-close-editor aria-label="Закрыть редактирование" hidden>×</button></div>';
  const cover = overlay.querySelector(".admin-cover");
  cover.insertAdjacentHTML("beforebegin", '<label class="admin-color-field admin-field-wide"><span>Цвет карточки при наведении</span><span class="admin-color-controls"><input type="color" data-overlay-swatch value="#2a2e35" aria-label="Выбрать цвет карточки" /><input data-case-input="overlayColor" value="#2a2e35" maxlength="7" pattern="#[0-9a-fA-F]{6}" aria-label="HEX-код цвета" spellcheck="false" /></span></label>');
  overlay.querySelector(".admin-workspace").insertAdjacentHTML("beforeend", '<div class="admin-leave-confirm" data-leave-confirm hidden><div role="alertdialog" aria-modal="true" aria-labelledby="leave-title"><h3 id="leave-title">Закрыть без сохранения?</h3><div><button class="admin-primary" type="button" data-confirm-leave>Закрыть</button><button class="admin-secondary" type="button" data-cancel-leave>Отмена</button></div></div></div>');
  setAdminTab("order");
}

function openAdmin() {
  createAdminOverlay();
  const overlay = document.querySelector(".admin-overlay");
  document.body.classList.add("admin-open");
  document.body.classList.toggle("admin-authed", !overlay.querySelector("[data-admin-editor]")?.hidden);
  setDialogVisible(overlay, true);
  renderDropdownOptions("categories");
  renderDropdownOptions("tags");
  renderBlocks();
  renderCoverPreview();
  if (!editorSession) authenticateEditor(overlay);
}

function closeAdmin() {
  const overlay = document.querySelector(".admin-overlay");
  document.body.classList.remove("admin-open", "admin-authed");
  setDialogVisible(overlay, false, caseAdminTrigger);
}

let catalogNoticeTimer;
function catalogNotice(message) {
  clearTimeout(catalogNoticeTimer);
  const overlay = document.querySelector(".admin-overlay");
  const target = overlay.querySelector(editorSession ? ".catalog-status" : "[data-admin-status]");
  target.textContent = message;
  if (editorSession && message) {
    catalogNoticeTimer = setTimeout(() => { target.textContent = ""; }, 3000);
  }
}

function updateAdminIntro() {
  const overlay = document.querySelector(".admin-overlay");
  if (!overlay) return;
  const isAuthed = !overlay.querySelector("[data-admin-editor]")?.hidden;
  const browsing = isAuthed && !overlay.querySelector('[data-admin-pane="order"]')?.hidden;
  overlay.querySelector(".admin-intro").classList.toggle("is-editing", isAuthed && editingCaseIndex !== null);
  overlay.querySelector("#admin-title").textContent = browsing ? "Проекты" : isAuthed ? (editingCaseIndex !== null ? "Редактирование проекта" : "Добавление проекта") : "Добавить проект";
  overlay.querySelector("[data-admin-subtitle]").textContent = browsing ? "Меняйте порядок выдачи или создайте новый кейс." : isAuthed
    ? (editingCaseIndex !== null ? "Внесите изменения в карточку проекта, структуру и изображения." : "Заполните карточку проекта, метрики, теги, и загрузите нужные изображения.")
    : "Если Вы имеете доступ в панель добавления проектов - введите авторизационные данные";
}

function setAdminMode(isAuthed) {
  const overlay = document.querySelector(".admin-overlay");
  overlay.querySelector("[data-admin-auth]").hidden = isAuthed;
  overlay.querySelector("[data-admin-editor]").hidden = !isAuthed;
  document.body.classList.toggle("admin-authed", isAuthed && document.body.classList.contains("admin-open"));
  updateAdminIntro();
  if (isAuthed) {
    renderDropdownOptions("categories");
    renderDropdownOptions("tags");
    renderAdminOrder();
    setAdminTab("order");
  }
}

function addBlock(type) {
  const label = blockTypes.find((item) => item[0] === type)?.[1] || type;
  const base = { id: Date.now() + "-" + Math.random().toString(16).slice(2), type, label, title: label, content: "" };
  if (type === "image") Object.assign(base, { title: "", image: "", imageWidth: "wide" });
  else base.chapter = type === "heading" ? "" : defaultChapter(base);
  if (type === "problem") Object.assign(base, { problem: "", goal: "", title: "Какую задачу нужно было решить?" });
  if (type === "tasks") base.tasks = ["", "", ""];
  if (type === "issues") Object.assign(base, { title: "Проблемы существующего решения", issues: [newProblem(0)] });
  if (type === "results") base.results = [{ value: "", label: "" }, { value: "", label: "" }, { value: "", label: "" }];
  if (type === "team") base.content = "UX-исследователь\nПродуктовый дизайнер\nFrontend инженер";
  draftCase.blocks.push(base);
  renderBlocks();
}

function renderTaskRows(block, index) {
  return normalizeTasks(block).map((task, row) => {
    const number = String(row + 1).padStart(2, "0");
    return `<div class="admin-task-row">
      <label class="admin-field">
        <span>${number}</span>
        <textarea data-task-input="${index}" data-task-index="${row}">${escapeHtml(task)}</textarea>
      </label>
      <button class="admin-icon-danger" type="button" data-remove-task-row="${row}"
        aria-label="Удалить строку ${number}" title="Удалить строку"><span></span><span></span></button>
    </div>`;
  }).join("");
}

function renderBlockFields(block, index) {
  if (block.type === "image") {
    return `<fieldset class="admin-image-width">
      <legend>Расположение изображения</legend>
      <div>${[["wide", "На всю ширину"], ["column", "В правой колонке"]].map(([value, name]) =>
        `<label><input type="radio" name="image-width-${index}" data-image-width="${index}" value="${value}" ${block.imageWidth === value ? "checked" : ""}>
          <span>${name}</span></label>`).join("")}</div>
    </fieldset>` + imageField(block, index);
  }
  if (block.type === "problem") {
    const column = (key, name, position) => `<div class="admin-description">
      <label class="admin-field"><span>Заголовок ${position} колонки</span>
        <input data-block-prop="${key}Title" data-block-index-input="${index}" placeholder="${name}" value="${escapeHtml(block[key + "Title"] ?? name)}"></label>
      <label class="admin-field"><span>Текст ${position} колонки</span>
        <textarea data-block-prop="${key}" data-block-index-input="${index}">${escapeHtml(block[key] ?? (key === "problem" ? block.content : ""))}</textarea></label>
    </div>`;
    return `<label class="admin-field"><span>Подзаголовок</span>
      <textarea data-block-prop="subtitle" data-block-index-input="${index}">${escapeHtml(block.subtitle)}</textarea></label>
      <div class="admin-split-fields">${column("problem", "Проблема", "первой")}${column("goal", "Цель", "второй")}</div>`;
  }
  if (block.type === "issues") {
    return `<label class="admin-field"><span>Введение</span><textarea data-block-content="${index}">${escapeHtml(block.content)}</textarea></label>
      <div data-issue-list>${problemRows(block)}</div>
      <button class="admin-text-button" type="button" data-add-issue>Добавить проблему</button>`;
  }
  if (block.type === "tasks") {
    return `<div class="admin-repeat-list" data-task-list>${renderTaskRows(block, index)}</div>
      <button class="admin-text-button" type="button" data-add-task-row="${index}">Добавить еще одну строку</button>`;
  }
  if (block.type === "results") {
    const results = normalizeResults(block).slice(0, 3);
    while (results.length < 3) results.push({ value: "", label: "" });
    return '<div class="admin-result-editor">' + results.slice(0, 3).map((result, resultIndex) => '<div class="admin-result-row"><label class="admin-field"><span>Цифра ' + String(resultIndex + 1).padStart(2, "0") + '</span><input data-result-value="' + index + '" data-result-index="' + resultIndex + '" value="' + escapeHtml(result.value) + '" /></label><label class="admin-field"><span>Описание ' + String(resultIndex + 1).padStart(2, "0") + '</span><input data-result-label="' + index + '" data-result-index="' + resultIndex + '" value="' + escapeHtml(result.label) + '" /></label></div>').join("") + '</div>';
  }
  return '<label class="admin-field"><span>Содержание</span><textarea data-block-content="' + index + '">' + escapeHtml(block.content || "") + '</textarea></label>';
}

function renderBlocks() {
  const list = document.querySelector("[data-block-list]");
  if (!list) return;
  if (!draftCase.blocks.length) { list.innerHTML = '<li class="admin-empty">Структура пока пустая. Добавьте первый блок ниже.</li>'; return; }
  list.innerHTML = draftCase.blocks.map((block, index) => {
    const image = block.type === "image";
    const chapter = image ? "" : `<label class="admin-field"><span>Название в содержании</span>
      <input data-block-prop="chapter" data-block-index-input="${index}" value="${escapeHtml(block.chapter)}" placeholder="${block.type === "heading" ? "Как в заголовке" : "Продолжение главы"}"></label>`;
    return `<li class="admin-block-item" draggable="true" data-block-index="${index}">
      <div class="admin-row-actions"><span class="admin-drag">☰</span>
        <strong>${image ? "Изображение" : escapeHtml(block.label)}</strong>
        <button class="admin-secondary admin-duplicate" type="button" data-duplicate-block="${index}">${copyIcon}Дублировать</button>
        <button class="admin-danger" type="button" data-remove-block="${index}">Удалить</button>
      </div>
      ${chapter}
      <label class="admin-field"><span>${image ? "Подпись к изображению" : "Заголовок блока"}</span>
        <input data-block-title="${index}" value="${escapeHtml(block.title)}"></label>
      ${renderBlockFields(block, index)}
    </li>`;
  }).join("");
}

function renderAdminOrder() {
  const list = document.querySelector("[data-order-list]");
  if (!list) return;
  list.innerHTML = adminCases.map((item, index) => '<li class="admin-order-item" draggable="true" data-order-index="' + index + '"><span class="admin-drag">☰</span><div><strong>' + escapeHtml(item.title) + '</strong><p class="admin-status">' + escapeHtml(item.client) + '</p></div><div class="admin-order-actions"><button class="admin-secondary" type="button" data-edit-case="' + index + '">Редактировать</button><button class="admin-icon-danger" type="button" data-delete-case="' + index + '" aria-label="Удалить кейс"><span></span><span></span></button></div></li>').join("");
}

function getCropFrameStyle(crop) {
  const normalized = normalizeCoverCrop(crop);
  return 'left:' + (normalized.x * 100).toFixed(2) + '%;top:' + (normalized.y * 100).toFixed(2) + '%;width:' + (normalized.w * 100).toFixed(2) + '%;height:' + (normalized.h * 100).toFixed(2) + '%;';
}

function renderCoverPreview() {
  const preview = document.querySelector("[data-cover-preview]");
  if (!preview) return;
  preview.classList.toggle("is-cropper", Boolean(draftCase.cover));
  if (draftCase.cover) {
    draftCase.coverCrop = normalizeCoverCrop(draftCase.coverCrop);
    preview.innerHTML = '<div class="admin-cover-cropper" data-cover-cropper><img src="' + escapeHtml(draftCase.cover) + '" alt="" draggable="false" /><div class="admin-crop-frame" data-cover-crop-frame style="' + getCropFrameStyle(draftCase.coverCrop) + '"><span class="admin-crop-handle admin-crop-handle-nw" data-crop-handle></span><span class="admin-crop-handle admin-crop-handle-ne" data-crop-handle></span><span class="admin-crop-handle admin-crop-handle-sw" data-crop-handle></span><span class="admin-crop-handle admin-crop-handle-se" data-crop-handle></span><span class="admin-crop-handle admin-crop-handle-n" data-crop-handle></span><span class="admin-crop-handle admin-crop-handle-e" data-crop-handle></span><span class="admin-crop-handle admin-crop-handle-s" data-crop-handle></span><span class="admin-crop-handle admin-crop-handle-w" data-crop-handle></span></div></div><div class="admin-cover-help"><span>Перетащите рамку, чтобы выбрать кадр обложки.</span><button type="button" data-cover-reset>Сбросить кадр</button></div>';
    preview.querySelector("[data-cover-cropper]")?.addEventListener("pointerdown", handleCoverCropPointerDown);
  } else {
    preview.innerHTML = '<span>Загрузить изображение</span>';
  }
}

async function publishCatalog(orderOnly = false) {
  if (savingCases || !editorSession || catalogVersion === null) return;
  if (pendingImages) return catalogNotice("Подождите, пока загрузятся изображения.");
  if (!orderOnly) {
    if (!validWebsiteField() || !validOverlayColor()) return;
    const saved = getWorkingCases();
    if (saved.length !== adminCases.length || saved.some((item, i) => item.id !== adminCases[i].id)) {
      return catalogNotice("Сначала сохраните изменения на вкладке «Порядок выдачи».");
    }
  }
  const editor = document.querySelector("[data-admin-editor]");
  const sticky = document.querySelector(".admin-sticky-actions");
  savingCases = true;
  editor.inert = true;
  if (sticky) sticky.inert = true;
  catalogNotice("Сохраняем изменения…");
  try {
    let next = [...adminCases];
    let index = editingCaseIndex;
    if (!orderOnly) {
      const item = buildDraftCase(true);
      item.cover = await uploadCaseImage(item.cover);
      for (const block of item.blocks) {
        if (block.image) block.image = await uploadCaseImage(block.image);
      }
      if (index === null) { next.unshift(item); index = 0; }
      else next[index] = item;
    }
    next = caseLinks(next);
    const result = await caseRequest("/cases", "PUT", { version: catalogVersion, cases: next });
    catalogVersion = result.version;
    publishedCases = next;
    adminCases = [...next];
    if (!orderOnly) {
      editingCaseIndex = index;
      draftCase = createDraftFromCase(next[index]);
      hydrateDraftInputs();
    }
    renderPublishedCases();
    renderAdminOrder();
    updateAdminIntro();
    catalogNotice(orderOnly ? "Порядок сохранён." : "Кейс опубликован.");
  } catch (error) {
    catalogNotice(error.message);
  } finally {
    editor.inert = false;
    if (sticky) sticky.inert = false;
    savingCases = false;
  }
}

function previewDraftCase() {
  if (pendingImages) return catalogNotice("Подождите, пока загрузятся изображения.");
  if (!validWebsiteField() || !validOverlayColor()) return;
  const item = buildDraftCase(false);
  try {
    localStorage.setItem(casePreviewKey, JSON.stringify(item));
  } catch {
    catalogNotice("Недостаточно места для превью. Уменьшите изображения.");
    return;
  }
  window.open("/works/generated-case.html?preview=1", "_blank", "noopener,noreferrer");
}

function hydrateDraftInputs() {
  const overlay = document.querySelector(".admin-overlay");
  if (!overlay) return;
  updateDraftPath();
  overlay.querySelector('[data-case-input="title"]') && (overlay.querySelector('[data-case-input="title"]').value = draftCase.title || "");
  overlay.querySelector('[data-case-input="client"]') && (overlay.querySelector('[data-case-input="client"]').value = draftCase.client || "");
  overlay.querySelector('[data-case-input="description"]') && (overlay.querySelector('[data-case-input="description"]').value = draftCase.description || "");
  const website = overlay.querySelector('[data-case-input="website"]');
  website.value = draftCase.website || "";
  website.setCustomValidity("");
  renderDropdownOptions("categories");
  renderDropdownOptions("tags");
  renderBlocks();
  renderCoverPreview();
  const color = overlay.querySelector('[data-case-input="overlayColor"]');
  color.value = draftCase.overlayColor || "#2a2e35";
  overlay.querySelector("[data-overlay-swatch]").value = /^#[0-9a-f]{6}$/i.test(color.value) ? color.value : "#2a2e35";
}

function setAdminTab(tab) {
  const overlay = document.querySelector(".admin-overlay");
  if (!overlay) return;
  overlay.querySelectorAll("[data-admin-tab]").forEach((item) => item.classList.toggle("is-active", item.dataset.adminTab === tab));
  overlay.querySelectorAll("[data-admin-pane]").forEach((pane) => pane.hidden = pane.dataset.adminPane !== tab);
  overlay.querySelector(".admin-tabs-browse").hidden = tab !== "order";
  overlay.querySelector(".admin-tabs-edit").hidden = tab === "order";
  overlay.querySelector("[data-create-case]").hidden = tab !== "order";
  overlay.querySelector("[data-admin-logout]").hidden = tab !== "order";
  overlay.querySelector("[data-close-editor]").hidden = tab === "order";
  updateAdminIntro();
  if (tab === "order") renderAdminOrder();
}

function createDraftFromCase(caseItem) {
  return {
    title: caseItem.title || "",
    client: caseItem.client || "",
    description: caseItem.description || "",
    website: caseItem.website || "",
    categories: Array.isArray(caseItem.categories) ? [...caseItem.categories] : [],
    tags: Array.isArray(caseItem.tags) ? [...caseItem.tags] : [],
    cover: caseItem.cover || "",
    coverCrop: caseItem.coverCrop ? normalizeCoverCrop(caseItem.coverCrop) : null,
    overlayColor: caseItem.overlayColor || "#2a2e35",
    blocks: storyBlocks(structuredClone(caseItem.blocks || [])),
  };
}

// Original projects have separate HTML pages, not editor blocks.
async function loadOriginalCase(item) {
  const response = await fetch(item.href, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error();
  const doc = new DOMParser().parseFromString(await response.text(), "text/html");
  return { ...item, ...originalStoryData(doc) };
}

function originalStoryData(doc) {
  const values = selector => Array.from(doc.querySelectorAll(selector), el => el.textContent.trim());
  const title = selector => doc.querySelector(selector).closest("section").querySelector("h2").textContent.trim();
  const [problem, goal] = values(".case-brief-grid p");
  const blocks = [
    { type: "problem", label: "Проблема и цель", title: "Проблема и цель", problem, goal },
    { type: "tasks", label: "Задачи", title: title(".case-task-list"), tasks: values(".case-task-list p") },
    { type: "heading", label: "Реализация", title: title(".case-module-grid"), content: "" },
    ...Array.from(doc.querySelectorAll(".case-module-grid article"), article => ({
      type: "text", label: "Текст", title: article.querySelector("h3").textContent.trim(),
      content: article.querySelector("p").textContent.trim()
    })),
    { type: "results", label: "Результаты", title: title(".case-result-grid"),
      results: Array.from(doc.querySelectorAll(".case-result-grid article"), article => ({
        value: article.querySelector("strong").textContent.trim(), label: article.querySelector("span").textContent.trim()
      })) },
    { type: "team", label: "Команда", title: "Команда", content: values(".case-team-list span").join("\n") }
  ];
  return { description: values(".case-hero-grid p")[0], blocks };
}

async function startEditCase(index) {
  const overlay = document.querySelector(".admin-overlay");
  const caseItem = adminCases[index];
  if (!overlay || !caseItem) return;
  let source = caseItem;
  if (!caseItem.edited && /^\/?works\/[a-z0-9-]+\/$/.test(caseItem.href)) {
    const editor = overlay.querySelector("[data-admin-editor]");
    editor.inert = true;
    catalogNotice("Загружаем блоки проекта…");
    try { source = await loadOriginalCase(caseItem); }
    catch { return catalogNotice("Не удалось загрузить исходный кейс. Повторите попытку."); }
    finally { editor.inert = false; }
  }
  editingCaseIndex = index;
  draftCase = createDraftFromCase(source);
  hydrateDraftInputs();
  setAdminTab("info");
  updateAdminIntro();
  catalogNotice("");
}

function clearDraft() {
  document.querySelectorAll("[data-case-input]").forEach((input) => input.value = "");
  editingCaseIndex = null;
  draftCase = createDraft();
  hydrateDraftInputs();
  updateAdminIntro();
}

let pendingImages = 0;
async function loadCover(file) {
  const draft = draftCase;
  pendingImages++;
  try {
    const src = await readImageFile(file);
    if (draft !== draftCase) return;
    draft.cover = src;
    draft.coverCrop = { x: 0.08, y: 0.08, w: 0.84, h: 0.84 };
    renderCoverPreview();
  } catch (error) {
    if (draft === draftCase) catalogNotice(error.message);
  } finally { pendingImages--; }
}

function setCoverCrop(crop) {
  draftCase.coverCrop = normalizeCoverCrop(crop);
  const frame = document.querySelector("[data-cover-crop-frame]");
  if (frame) frame.setAttribute("style", getCropFrameStyle(draftCase.coverCrop));
}

function handleCoverCropPointerDown(event) {
  const cropper = event.target.closest("[data-cover-cropper]");
  if (!cropper || !draftCase.cover) return;
  event.preventDefault();
  event.stopPropagation();
  const rect = cropper.getBoundingClientRect();
  const initial = normalizeCoverCrop(draftCase.coverCrop);
  const isHandle = Boolean(event.target.closest("[data-crop-handle]"));
  const startX = event.clientX;
  const startY = event.clientY;
  const startCenterX = initial.x + initial.w / 2;
  const startCenterY = initial.y + initial.h / 2;
  cropper.setPointerCapture?.(event.pointerId);

  const moveCrop = (moveEvent) => {
    moveEvent.preventDefault();
    if (isHandle) {
      const pointerX = (moveEvent.clientX - rect.left) / rect.width;
      const pointerY = (moveEvent.clientY - rect.top) / rect.height;
      const maxWidth = Math.max(0.24, Math.min(1, startCenterX * 2, (1 - startCenterX) * 2, startCenterY * 2, (1 - startCenterY) * 2));
      const nextWidth = Math.max(0.24, Math.min(maxWidth, Math.max(Math.abs(pointerX - startCenterX), Math.abs(pointerY - startCenterY)) * 2));
      setCoverCrop({ x: startCenterX - nextWidth / 2, y: startCenterY - nextWidth / 2, w: nextWidth, h: nextWidth });
      return;
    }
    const dx = (moveEvent.clientX - startX) / rect.width;
    const dy = (moveEvent.clientY - startY) / rect.height;
    setCoverCrop({ ...initial, x: initial.x + dx, y: initial.y + dy });
  };

  const stopCrop = (upEvent) => {
    cropper.releasePointerCapture?.(upEvent.pointerId);
    window.removeEventListener("pointermove", moveCrop);
    window.removeEventListener("pointerup", stopCrop);
  };

  window.addEventListener("pointermove", moveCrop, { passive: false });
  window.addEventListener("pointerup", stopCrop, { once: true });
}

async function authenticateEditor(overlay, credentials) {
  const form = overlay.querySelector("[data-admin-auth]");
  const status = overlay.querySelector("[data-admin-status]");
  if (form.inert) return;
  form.inert = true;
  status.textContent = "Проверяем доступ…";
  try {
    let session = credentials && await caseRequest("/login", "POST", credentials);
    if (!session?.token) {
      try {
        session = await caseRequest("/session", "POST");
      } catch (error) {
        // Some browsers reject cross-site cookies. Keep a short session in memory only.
        if (!credentials || error.status !== 401) throw error;
        session = await caseRequest("/login", "POST", credentials, false);
      }
    }
    form.reset();
    await catalogReady;
    const previousVersion = catalogVersion;
    await getPublishedCases();
    if (!adminCases.length || previousVersion !== catalogVersion) {
      adminCases = [...getWorkingCases()];
      if (editingCaseIndex !== null) clearDraft();
    }
    editorSession = session;
    status.textContent = "";
    setAdminMode(true);
    catalogNotice(session.token ? "Браузер не сохранил вход. Сеанс действует в этой вкладке до 8 часов." : "");
  } catch (error) {
    status.textContent = !credentials && error.status === 401 ? "" : error.message;
  } finally {
    form.inert = false;
    if (!editorSession && !coarsePointerQuery.matches && window.innerWidth > 1180) {
      form.querySelector("input").focus({ preventScroll: true });
    }
  }
}

function initAdminEvents() {
  createAdminOverlay();
  const overlay = document.querySelector(".admin-overlay");
  caseAdminTrigger?.addEventListener("click", openAdmin);
  overlay.querySelector(".admin-close")?.addEventListener("click", closeAdmin);
  overlay.querySelector("[data-admin-auth]").addEventListener("submit", event => {
    event.preventDefault();
    const form = event.currentTarget;
    authenticateEditor(overlay, { login: form.login.value.trim(), password: form.password.value });
  });
  overlay.querySelectorAll("[data-admin-tab]").forEach((button) => button.addEventListener("click", () => setAdminTab(button.dataset.adminTab)));
  overlay.addEventListener("click", async (event) => {
    if (event.target.closest("[data-create-case]")) { clearDraft(); setAdminTab("info"); return; }
    if (event.target.closest("[data-close-editor]")) { overlay.querySelector("[data-leave-confirm]").hidden = false; overlay.querySelector("[data-cancel-leave]").focus(); return; }
    if (event.target.closest("[data-cancel-leave]")) { overlay.querySelector("[data-leave-confirm]").hidden = true; return; }
    if (event.target.closest("[data-confirm-leave]")) { overlay.querySelector("[data-leave-confirm]").hidden = true; clearDraft(); setAdminTab("order"); return; }
    const toggle = event.target.closest("[data-admin-select-toggle]");
    if (toggle) {
      const type = toggle.dataset.adminSelectToggle;
      overlay.querySelectorAll(".admin-select").forEach((select) => select.classList.toggle("is-open", select.dataset.adminSelect === type && !select.classList.contains("is-open")));
    } else if (!event.target.closest(".admin-select")) {
      overlay.querySelectorAll(".admin-select").forEach((select) => select.classList.remove("is-open"));
    }
    const add = event.target.closest("[data-add-block]");
    if (add) addBlock(add.dataset.addBlock);
    const preview = event.target.closest("[data-block-image-preview]");
    if (preview) {
      const field = preview.closest(".admin-block-cover");
      const block = draftCase.blocks[preview.dataset.blockImagePreview];
      if (block.image) showBlockImage(field, block);
      else field.querySelector("[data-block-image-input]").click();
      return;
    }
    const duplicate = event.target.closest("[data-duplicate-block]");
    if (duplicate) {
      const index = Number(duplicate.dataset.duplicateBlock);
      const copy = structuredClone(draftCase.blocks[index]);
      copy.id = crypto.randomUUID();
      draftCase.blocks.splice(index + 1, 0, copy);
      renderBlocks();
      overlay.querySelector(`[data-block-title="${index + 1}"]`).focus();
      return;
    }
    const issueAction = event.target.closest("[data-add-issue], [data-remove-issue], [data-pick-icon]");
    if (issueAction) {
      const item = issueAction.closest("[data-block-index]");
      const block = draftCase.blocks[item.dataset.blockIndex];
      const row = issueAction.closest("[data-issue]");
      const index = row ? Number(row.dataset.issue) : block.issues.length;
      if (issueAction.matches("[data-pick-icon]")) return pickProblemIcon(issueAction, block.issues[index]);
      if (row) block.issues.splice(index, 1);
      else block.issues.push(newProblem(index));
      const list = item.querySelector("[data-issue-list]");
      list.innerHTML = problemRows(block);
      const next = list.children[Math.min(index, block.issues.length - 1)];
      (next?.querySelector("input") || item.querySelector("[data-add-issue]")).focus();
      return;
    }
    const remove = event.target.closest("[data-remove-block]");
    if (remove) { draftCase.blocks.splice(Number(remove.dataset.removeBlock), 1); renderBlocks(); }
    const taskAction = event.target.closest("[data-add-task-row], [data-remove-task-row]");
    if (taskAction) {
      const item = taskAction.closest("[data-block-index]");
      const index = Number(item.dataset.blockIndex);
      const block = draftCase.blocks[index];
      block.tasks = normalizeTasks(block);
      const adding = taskAction.hasAttribute("data-add-task-row");
      const row = adding ? block.tasks.length : Number(taskAction.dataset.removeTaskRow);
      if (adding) block.tasks.push("");
      else block.tasks.splice(row, 1);
      const list = item.querySelector("[data-task-list]");
      list.innerHTML = renderTaskRows(block, index);
      const next = list.children[Math.min(row, block.tasks.length - 1)];
      const target = next?.querySelector(adding ? "textarea" : "button") || item.querySelector("[data-add-task-row]");
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "nearest" });
    }
    const logout = event.target.closest("[data-admin-logout]");
    if (logout) {
      logout.disabled = true;
      try { await caseRequest("/logout", "POST"); }
      catch (error) {
        if (error.status !== 401) return catalogNotice("Не удалось выйти. " + error.message);
      } finally { logout.disabled = false; }
      editorSession = null;
      adminCases = [];
      clearDraft();
      const authForm = overlay.querySelector("[data-admin-auth]");
      authForm?.reset();
      overlay.querySelectorAll(".admin-select").forEach((select) => select.classList.remove("is-open"));
      setAdminMode(false);
      overlay.querySelector("[data-admin-status]").textContent = "";
      window.setTimeout(() => authForm?.querySelector("input")?.focus({ preventScroll: true }), 80);
      return;
    }
    const edit = event.target.closest("[data-edit-case]");
    if (edit) { startEditCase(Number(edit.dataset.editCase)); return; }
    const del = event.target.closest("[data-delete-case]");
    if (del && window.confirm("Удалить этот кейс из списка?")) {
      const index = Number(del.dataset.deleteCase);
      adminCases.splice(index, 1);
      if (editingCaseIndex === index) { editingCaseIndex = null; draftCase = createDraft(); hydrateDraftInputs(); updateAdminIntro(); }
      else if (editingCaseIndex !== null && editingCaseIndex > index) editingCaseIndex -= 1;
      renderAdminOrder();
    }
    const newTagToggle = event.target.closest("[data-new-tag-toggle]");
    if (newTagToggle) overlay.querySelector(".admin-new-tag-form").hidden = false;
    const newTagSave = event.target.closest("[data-new-tag-save]");
    if (newTagSave) {
      const input = overlay.querySelector("[data-new-tag-input]");
      const value = input.value.trim();
      if (value) { saveCustomTag(value); draftCase.tags = uniqueValues([...(draftCase.tags || []), value]); renderDropdownOptions("tags"); }
    }
    const coverReset = event.target.closest("[data-cover-reset]");
    if (coverReset) { event.preventDefault(); setCoverCrop({ x: 0, y: 0, w: 1, h: 1 }); }
    if (event.target.closest("[data-preview-case]")) previewDraftCase();
    if (event.target.closest("[data-save-case]")) publishCatalog();
    if (event.target.closest("[data-reset-case]")) clearDraft();
    if (event.target.closest("[data-save-order]")) publishCatalog(true);
  });
  overlay.addEventListener("change", (event) => {
    const width = event.target.closest("[data-image-width]");
    if (width) draftCase.blocks[Number(width.dataset.imageWidth)].imageWidth = width.value;
    const choice = event.target.closest("[data-admin-choice]");
    if (choice) {
      const type = choice.dataset.adminChoice;
      const current = new Set(draftCase[type] || []);
      if (choice.checked) current.add(choice.value); else current.delete(choice.value);
      draftCase[type] = Array.from(current);
      updateDropdownLabel(type);
    }
    const coverInput = event.target.closest("[data-cover-input]");
    if (coverInput && coverInput.files?.[0]) loadCover(coverInput.files[0]);
    const blockImageInput = event.target.closest("[data-block-image-input]");
    if (blockImageInput && blockImageInput.files?.[0]) {
      const index = Number(blockImageInput.dataset.blockImageInput);
      const block = draftCase.blocks[index];
      const file = blockImageInput.files[0];
      blockImageInput.value = "";
      showBlockImage(blockImageInput.closest(".admin-block-cover"), block, file);
    }
  });
  overlay.addEventListener("input", (event) => {
    if (event.target.matches('[data-case-input="overlayColor"]')) event.target.setCustomValidity("");
    if (event.target.matches("[data-overlay-swatch]")) {
      overlay.querySelector('[data-case-input="overlayColor"]').value = event.target.value;
      draftCase.overlayColor = event.target.value;
      return;
    }
    if (event.target.matches('[data-case-input="overlayColor"]') && /^#[0-9a-f]{6}$/i.test(event.target.value)) overlay.querySelector("[data-overlay-swatch]").value = event.target.value;
    if (event.target.dataset.caseInput === "website") event.target.setCustomValidity("");
    syncDraftFromInputs();
    if (["client", "title"].includes(event.target.dataset.caseInput)) updateDraftPath();
    const title = event.target.closest("[data-block-title]");
    const content = event.target.closest("[data-block-content]");
    const prop = event.target.closest("[data-block-prop]");
    const task = event.target.closest("[data-task-input]");
    const resultValue = event.target.closest("[data-result-value]");
    const resultLabel = event.target.closest("[data-result-label]");
    const issue = event.target.closest("[data-issue-field]");
    if (issue) {
      const block = draftCase.blocks[issue.closest("[data-block-index]").dataset.blockIndex];
      block.issues[issue.closest("[data-issue]").dataset.issue][issue.dataset.issueField] = issue.value;
    }
    if (title) draftCase.blocks[Number(title.dataset.blockTitle)].title = title.value;
    if (content) draftCase.blocks[Number(content.dataset.blockContent)].content = content.value;
    if (prop) draftCase.blocks[Number(prop.dataset.blockIndexInput)][prop.dataset.blockProp] = prop.value;
    if (task) { const block = draftCase.blocks[Number(task.dataset.taskInput)]; block.tasks = normalizeTasks(block); block.tasks[Number(task.dataset.taskIndex)] = task.value; }
    if (resultValue) { const block = draftCase.blocks[Number(resultValue.dataset.resultValue)]; block.results = normalizeResults(block); block.results[Number(resultValue.dataset.resultIndex)].value = resultValue.value; }
    if (resultLabel) { const block = draftCase.blocks[Number(resultLabel.dataset.resultLabel)]; block.results = normalizeResults(block); block.results[Number(resultLabel.dataset.resultIndex)].label = resultLabel.value; }
  });
  overlay.addEventListener("pointerdown", handleCoverCropPointerDown);
  setupTextHistory(overlay.querySelector("[data-admin-editor]"), () => draftCase);
  setupBlockDrag(overlay, (from, to) => {
    const [moved] = draftCase.blocks.splice(from, 1);
    draftCase.blocks.splice(to, 0, moved);
    renderBlocks();
  });
  overlay.addEventListener("dragstart", (event) => {
    const order = event.target.closest("[data-order-index]");
    if (!order) return;
    draggedOrderIndex = Number(order.dataset.orderIndex);
    order.classList.add("is-dragging");
  });
  overlay.addEventListener("dragend", (event) => { event.target.classList.remove("is-dragging"); overlay.querySelectorAll(".is-drop-target").forEach(node => node.classList.remove("is-drop-target")); draggedOrderIndex = null; });
  overlay.addEventListener("dragover", (event) => {
    if (draggedOrderIndex === null) return;
    event.preventDefault();
    const target = event.target.closest("[data-order-index]");
    overlay.querySelectorAll(".is-drop-target").forEach(node => node.classList.remove("is-drop-target"));
    if (target && Number(target.dataset.orderIndex) !== draggedOrderIndex) target.classList.add("is-drop-target");
  });
  overlay.addEventListener("drop", (event) => {
    if (draggedOrderIndex === null) return;
    event.preventDefault();
    if (draggedOrderIndex !== null && event.target.closest("[data-order-list]")) {
      const editing = adminCases[editingCaseIndex];
      const target = event.target.closest("[data-order-index]");
      if (target && Number(target.dataset.orderIndex) !== draggedOrderIndex) {
        const [moved] = adminCases.splice(draggedOrderIndex, 1);
        adminCases.splice(Number(target.dataset.orderIndex), 0, moved);
      }
      if (editing) editingCaseIndex = adminCases.indexOf(editing);
      draggedOrderIndex = null;
      renderAdminOrder();
    }
  });
  renderBlocks();
}

const casePage = document.querySelector("main.case-page");
const isPreview = casePage?.hasAttribute("data-generated-case") && new URLSearchParams(location.search).get("preview") === "1";
const catalogReady = !isPreview && (casesGrid || homeCasesGrid || casePage)
  ? getPublishedCases().then(renderGeneratedCasePage).catch(() => {
      const container = casePage || casesGrid || homeCasesGrid;
      container.innerHTML = '<section class="section catalog-error" role="status">Не удалось загрузить ' +
        (casePage ? 'кейс' : 'кейсы') + '. <button type="button" class="admin-secondary">Повторить</button></section>';
      container.querySelector("button").addEventListener("click", () => location.reload());
      caseFilterButtons.forEach(button => { button.querySelector("span").textContent = ""; });
      productPreviewLinks.forEach(link => { if (link.__servicePreview) link.__servicePreview.hidden = true; });
    })
  : Promise.resolve();
if (isPreview) renderGeneratedCasePage();
catalogReady.then(() => document.documentElement.classList.add("catalog-settled"));
if (caseAdminTrigger) initAdminEvents();

function setupAdminStickyActions() {
  if (!caseAdminTrigger) return;
  const overlay = document.querySelector(".admin-overlay");
  const workspace = overlay?.querySelector(".admin-workspace");
  if (!overlay || !workspace || overlay.querySelector("[data-admin-sticky-actions]")) return;

  const sticky = document.createElement("div");
  sticky.className = "admin-sticky-actions";
  sticky.setAttribute("data-admin-sticky-actions", "");
  sticky.setAttribute("aria-hidden", "true");
  sticky.innerHTML = '<button class="admin-secondary" type="button" data-sticky-preview>Превью</button><button class="admin-primary" type="button" data-sticky-save>Сохранить</button><button class="admin-secondary" type="button" data-sticky-reset>Очистить</button>';
  workspace.insertBefore(sticky, workspace.firstElementChild?.nextSibling || workspace.firstChild);

  const getActivePane = () => overlay.querySelector('[data-admin-pane]:not([hidden])');
  const updateStickyVisibility = () => {
    const activePane = getActivePane();
    const actions = activePane?.querySelector(".admin-actions");
    const isStructure = activePane?.dataset.adminPane === "structure";
    if (!document.body.classList.contains("admin-authed") || !isStructure || !actions) {
      sticky.classList.remove("is-visible");
      sticky.setAttribute("aria-hidden", "true");
      return;
    }
    const actionsRect = actions.getBoundingClientRect();
    const inset = window.innerWidth > 1180 ? 12 : 0;
    sticky.style.setProperty("--admin-sticky-left", (actionsRect.left - inset) + "px");
    sticky.style.setProperty("--admin-sticky-width", (actionsRect.width + inset * 2) + "px");
    const visible = actionsRect.bottom <= window.innerHeight && actionsRect.top >= 0;
    sticky.classList.toggle("is-visible", !visible);
    sticky.setAttribute("aria-hidden", String(visible));
  };
  const requestUpdate = () => window.requestAnimationFrame(updateStickyVisibility);

  overlay.addEventListener("scroll", requestUpdate, { passive: true, capture: true });
  new ResizeObserver(requestUpdate).observe(overlay.querySelector(".admin-editor"));
  window.addEventListener("resize", requestUpdate);
  overlay.addEventListener("click", (event) => {
    if (event.target.closest("[data-sticky-save]")) publishCatalog();
    if (event.target.closest("[data-sticky-reset]")) clearDraft();
    if (event.target.closest("[data-sticky-preview]")) previewDraftCase();
    requestUpdate();
    window.setTimeout(updateStickyVisibility, 120);
  });
  overlay.addEventListener("input", requestUpdate);
  overlay.addEventListener("change", requestUpdate);
  updateStickyVisibility();
}

setupAdminStickyActions();
