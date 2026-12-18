(() => {
  const key = "ruiks.theme";
  const root = document.documentElement;
  const url = new URL(location.href);
  let toggle;

  function apply(theme) {
    const dark = theme === "dark";
    if (root.dataset.theme !== theme) {
      root.dataset.theme = theme;
      window.dispatchEvent(new CustomEvent("ruiks:theme", { detail: { dark } }));
    }
    if (toggle) {
      toggle.setAttribute("aria-pressed", String(dark));
      toggle.title = dark ? "Включить светлую тему" : "Включить тёмную тему";
    }
  }

  // Restore before first paint, including when returning from the browser cache.
  function restore() {
    let theme = root.dataset.theme || "light";
    try {
      theme = localStorage.getItem(key) === "dark" ? "dark" : "light";
    } catch { /* Storage is optional. */ }
    apply(url.searchParams.get("globe") === "dark" ? "dark" : theme);
  }

  restore();
  document.addEventListener("DOMContentLoaded", () => {
    toggle = document.querySelector(".theme-toggle");
    if (!toggle) return;
    apply(root.dataset.theme);
    toggle.addEventListener("click", () => {
      const theme = root.dataset.theme === "dark" ? "light" : "dark";
      apply(theme);
      if (url.searchParams.get("globe") === "dark") {
        const current = new URL(location.href);
        url.searchParams.delete("globe");
        current.searchParams.delete("globe");
        history.replaceState(history.state, "", current);
      }
      try {
        localStorage.setItem(key, theme);
      } catch { /* Keep the choice for this page when storage is disabled. */ }
    });
  });
  window.addEventListener("pageshow", event => { if (event.persisted) restore(); });
  window.addEventListener("storage", event => { if (event.key === key || event.key === null) restore(); });
})();
