import { createElement, X } from "lucide";
import { escapeHtml } from "./CaseCard.js";

const formats = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];

export function readImageFile(file, signal) {
  return new Promise((resolve, reject) => {
    if (file.size > 10 * 1024 * 1024 || !formats.includes(file.type)) {
      reject(new Error("Нужен файл JPEG, PNG, GIF, WebP или AVIF до 10 МБ."));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Не удалось прочитать изображение."));
    reader.onabort = () => reject(signal.reason);
    signal?.addEventListener("abort", () => reader.abort(), { once: true });
    reader.readAsDataURL(file);
  });
}

export function imageField(block, index) {
  return `<div class="admin-cover admin-block-cover">
    <div class="admin-cover-head"><span>Изображение</span>
      <label class="admin-cover-upload">
        <input type="file" accept="${formats.join(",")}" data-block-image-input="${index}">
        <span>${block.image ? "Заменить изображение" : "Загрузить изображение"}</span>
      </label>
    </div>
    <button class="admin-cover-preview admin-block-image-preview" type="button" data-block-image-preview="${index}"
      aria-label="${block.image ? "Открыть превью изображения" : "Выбрать изображение"}">
      ${block.image ? `<img src="${escapeHtml(block.image)}" alt="" draggable="false">` : "<span>Выбрать файл</span>"}
    </button>
  </div>`;
}

export async function showBlockImage(field, block, file) {
  const dialog = document.createElement("dialog");
  dialog.className = "admin-image-dialog";
  dialog.setAttribute("aria-labelledby", "image-dialog-title");
  dialog.innerHTML = `<header><h3 id="image-dialog-title">Изображение</h3>
    <button type="button" aria-label="Закрыть превью"></button></header>
    <p role="status">Загружаем изображение…</p>
    <footer><button type="button" class="admin-primary">Готово</button></footer>`;
  const close = dialog.querySelector("header button");
  close.append(createElement(X));
  const status = dialog.querySelector("p");
  const done = dialog.querySelector("footer button");
  const controller = new AbortController();
  done.disabled = true;
  dialog.addEventListener("keydown", event => event.stopPropagation());
  dialog.addEventListener("click", event => {
    if (event.target === dialog || event.target.closest("button")) dialog.close();
  });
  dialog.addEventListener("close", () => {
    controller.abort();
    dialog.remove();
    const preview = field.querySelector("[data-block-image-preview]");
    preview.focus({ preventScroll: true });
    preview.scrollIntoView({ block: "nearest" });
  });
  document.body.append(dialog);
  dialog.showModal();

  try {
    const src = file ? await readImageFile(file, controller.signal) : block.image;
    const image = new Image();
    image.alt = block.title || "Превью изображения";
    image.src = src;
    await image.decode();
    if (!dialog.open || !field.isConnected) return;
    status.replaceWith(image);
    if (file) {
      block.image = src;
      const preview = field.querySelector("[data-block-image-preview]");
      const thumbnail = image.cloneNode();
      thumbnail.draggable = false;
      thumbnail.alt = "";
      preview.replaceChildren(thumbnail);
      preview.setAttribute("aria-label", "Открыть превью изображения");
      field.querySelector(".admin-cover-upload span").textContent = "Заменить изображение";
    }
  } catch (error) {
    status.textContent = error instanceof DOMException ? "Не удалось открыть изображение. Проверьте файл." : error.message;
    done.textContent = "Закрыть";
  } finally {
    done.disabled = false;
  }
}
