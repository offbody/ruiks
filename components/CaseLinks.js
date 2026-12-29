import catalog from "./catalog.json" with { type: "json" };

const letters = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "zh", з: "z", и: "i", й: "y",
  к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f",
  х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya"
};

function slug(value) {
  return String(value || "").toLowerCase().replace(/[а-яё]/g, c => letters[c])
    .normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-")
    .slice(0, 80).replace(/^-|-$/g, "");
}

export function casePath(item) {
  const name = item.href?.match(/^\/?works\/([a-z0-9-]+)\/$/)?.[1];
  return name ? "/works/" + name + "/" : null;
}

const originalPaths = catalog.map(casePath);
const aliases = item => Array.isArray(item.previousPaths)
  ? item.previousPaths.filter(p => typeof p === "string" && /^\/works\/[a-z0-9-]+\/$/.test(p)) : [];

// Keep existing addresses reserved even when the editor changes the display order.
export function caseLinks(items) {
  const used = new Set([...originalPaths, ...items.flatMap(item => [casePath(item), ...aliases(item)])]);
  return items.map(item => {
    const current = casePath(item);
    if (!item.edited && current) return item;
    const base = slug(item.client) || slug(item.title) || "project";
    const path = "/works/" + base;
    if (current && !originalPaths.includes(current) &&
        (current === path + "/" || new RegExp("^" + path + "-[0-9]+/$").test(current))) return item;
    const previous = aliases(item);
    let href = path + "/";
    let n = 2;
    while (used.has(href) && (!previous.includes(href) || originalPaths.includes(href))) {
      href = path + "-" + n++ + "/";
    }
    used.add(href);
    if (current) previous.push(current);
    return { ...item, href, previousPaths: previous.filter(p => p !== href) };
  });
}

export function findCase(items, pathname, id) {
  if (pathname === "/works/generated-case.html") return items.find(item => item.id === id);
  const path = pathname.replace(/index\.html$/, "").replace(/\/?$/, "/");
  return items.find(item => casePath(item) === path) || items.find(item => aliases(item).includes(path));
}

export function nextCase(items, current) {
  const index = items.indexOf(current);
  return index < 0 || items.length < 2 ? null : items[(index + 1) % items.length];
}
