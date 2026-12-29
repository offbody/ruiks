import { build } from "esbuild";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { escapeHtml, renderCaseCards } from "./components/CaseCard.js";
import catalog from "./components/catalog.json" with { type: "json" };

const check = process.argv.includes("--check");
const version = bytes => createHash("sha256").update(bytes).digest("hex").slice(0, 12);
const read = file => readFileSync(file, "utf8").trimEnd();
const files = dir => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile() && entry.name !== ".DS_Store")
  .map(entry => join(entry.parentPath, entry.name));

function emit(path, content) {
  const target = join("dist", path);
  const bytes = Buffer.from(content);
  if (existsSync(target) && readFileSync(target).equals(bytes)) return;
  if (check) throw new Error(`Обновите ${target}: npm run build`);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, bytes);
}

const bundle = await build({
  entryPoints: ["script.js"], bundle: true, write: false, charset: "utf8", target: "es2022",
});
const script = bundle.outputFiles[0].contents;
const style = readFileSync("styles.css");
emit("script.js", script);
emit("styles.css", style);
for (const path of ["theme.js", "hero-globe.js", "ai-eye.js", "ai-layer-points.js", "services-digital-object.js", ...files("assets")]) {
  emit(path, readFileSync(path));
}
for (const path of files("public")) emit(path.slice("public/".length), readFileSync(path));

const layout = read("components/Layout.html");
const shared = {
  Header: read("components/Header.html"),
  BurgerMenu: read("components/BurgerMenu.html"),
  ProjectForm: read("components/ProjectForm.html"),
  Footer: read("components/Footer.html"),
  CookieNotice: read("components/CookieNotice.html"),
  scriptVersion: version(script),
  styleVersion: version(style),
};

function fill(template, slots) {
  return template.replace(/( *)\{\{(\w+)\}\}/g, (_, indent, key) => {
    if (!Object.hasOwn(slots, key)) throw new Error(`Unknown slot: ${key}`);
    return slots[key].split("\n").map(line => line && indent + line).join("\n");
  });
}

const pages = files("pages").filter(path => path.endsWith(".html"));
for (const path of pages) {
  const source = read(path);
  const separator = source.indexOf("\n\n");
  const { title, description, bodyClass } = JSON.parse(source.slice(0, separator));
  const home = path === "pages/index.html";
  const main = fill(source.slice(separator + 2), {
    CaseCards: renderCaseCards(catalog, { home }),
    AiStack: home ? read("components/AiStack.html") : "",
  });
  const html = fill(layout, {
    ...shared, title: path.startsWith("pages/works/") ? "Кейс РУИКС" : escapeHtml(title),
    description: escapeHtml(description), main,
    bodyClass: bodyClass ? ` class="${escapeHtml(bodyClass)}"` : "",
    pageScripts: home ? [
      `<script type="module">
        if (document.querySelector("[data-hero-globe]")) {
          import("/hero-globe.js?v=theme-20261218");
          import("/ai-eye.js?v=${version(read("ai-eye.js"))}");
        }
      </script>`,
      // `<script type="module" src="/ai-layer-points.js?v=${version(read("ai-layer-points.js"))}"></script>`,
    ].join("\n") : "",
  });
  emit(path.slice("pages/".length), html + "\n");
}
console.log(`${check ? "Проверено" : "Собрано"} страниц: ${pages.length}`);
