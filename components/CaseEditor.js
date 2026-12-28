// Bind history to the data, not DOM nodes: reordering recreates all block fields.
export function setupTextHistory(editor, getDraft) {
  const histories = new WeakMap();
  function historyFor(input) {
    if (!input.matches('textarea, input:not([type]), input[type="text"], input[type="url"]')) return;
    const draft = getDraft();
    const block = draft.blocks[input.closest("[data-block-index]")?.dataset.blockIndex];
    const d = input.dataset;
    const owner = block?.issues?.[input.closest("[data-issue]")?.dataset.issue] || block || draft;
    const field = d.caseInput || d.issueField || d.blockProp ||
      (d.blockTitle != null && "title") || (d.blockContent != null && "content") ||
      (d.taskIndex != null && "task:" + d.taskIndex) ||
      (d.resultIndex != null && (d.resultValue != null ? "value:" : "label:") + d.resultIndex);
    if (!field) return;
    if (!histories.has(owner)) histories.set(owner, new Map());
    const fields = histories.get(owner);
    if (!fields.has(field)) fields.set(field, { undo: [], redo: [] });
    return fields.get(field);
  }

  const snapshot = el => ({ value: el.value, start: el.selectionStart, end: el.selectionEnd });
  editor.addEventListener("beforeinput", event => {
    const history = historyFor(event.target);
    if (history) history.before = snapshot(event.target);
  });
  editor.addEventListener("input", event => {
    const h = historyFor(event.target);
    if (!h?.before) return;
    const before = h.before;
    h.before = null;
    if (before.value === event.target.value) return;
    if (h.after && h.after.value !== before.value) h.undo.length = 0;
    const typing = ["insertText", "deleteContentBackward", "deleteContentForward"].includes(event.inputType);
    if (!typing || event.inputType !== h.type || event.timeStamp - h.time > 700 ||
        before.start !== before.end || before.start !== h.after?.end || !h.undo.length) {
      h.undo.push(before);
      if (h.undo.length > 80) h.undo.shift();
    }
    h.redo.length = 0;
    h.time = event.timeStamp;
    h.type = event.inputType;
    h.after = snapshot(event.target);
  });

  editor.addEventListener("keydown", event => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.isComposing) return;
    if (!["KeyZ", "KeyY"].includes(event.code)) return;
    const input = event.target;
    const h = historyFor(input);
    if (!h) return;
    event.preventDefault();
    if (h.after?.value !== input.value) return;
    const redo = event.shiftKey || event.code === "KeyY";
    const state = (redo ? h.redo : h.undo).pop();
    if (!state) return;
    (redo ? h.undo : h.redo).push(snapshot(input));
    h.before = h.type = null;
    h.after = state;
    input.value = state.value;
    input.setSelectionRange(state.start, state.end);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

export function setupBlockDrag(overlay, move) {
  const list = overlay.querySelector("[data-block-list]");
  const workspace = overlay.querySelector(".admin-workspace");
  // Keep the native drop target stationary as the list scrolls underneath it.
  const surface = document.createElement("div");
  surface.className = "admin-drop-surface";
  let source, target, scroller, pointerY, frame;
  function reset() {
    cancelAnimationFrame(frame);
    surface.remove();
    target?.classList.remove("is-drop-target");
    source?.classList.remove("is-dragging");
    target = source = null;
  }

  function updateTarget() {
    // At the viewport edges the pointer may be over the toolbar or a gap.
    const next = Array.from(list.children).find(el => el.getBoundingClientRect().bottom >= pointerY)
      || list.lastElementChild;
    if (target === next) return;
    target?.classList.remove("is-drop-target");
    target = next;
    if (source !== target) target.classList.add("is-drop-target");
  }

  function tick() {
    const { top, bottom } = scroller.getBoundingClientRect();
    const edge = Math.min(110, scroller.clientHeight / 5);
    const speed = Math.max(0, pointerY - bottom + edge) - Math.max(0, top + edge - pointerY);
    if (speed) scroller.scrollTop += Math.sign(speed) * Math.min(22, Math.ceil(Math.abs(speed) / 5));
    updateTarget();
    if (speed) frame = requestAnimationFrame(tick);
  }

  list.addEventListener("dragstart", event => {
    if (!event.target.matches("[data-block-index]")) return;
    source = event.target;
    overlay.append(surface);
    source.classList.add("is-dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", source.dataset.blockIndex);
    scroller = getComputedStyle(workspace).overflowY === "auto" ? workspace : overlay.querySelector(".admin-panel");
  });
  function track(event) {
    if (!source) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    pointerY = event.clientY;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(tick);
  }
  overlay.addEventListener("dragenter", track);
  overlay.addEventListener("dragover", track);
  overlay.addEventListener("drop", event => {
    if (!source) return;
    event.preventDefault();
    pointerY = event.clientY;
    updateTarget();
    const from = Number(source.dataset.blockIndex);
    const to = Number(target.dataset.blockIndex);
    reset();
    if (from !== to) move(from, to);
  });
  overlay.addEventListener("dragleave", event => {
    if (!overlay.contains(event.relatedTarget)) cancelAnimationFrame(frame);
  });
  list.addEventListener("dragend", reset);
  window.addEventListener("blur", reset);
}
