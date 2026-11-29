import { DOCUMENTS } from "../data/documents.js";

export function createDocumentReader({ root, onClose }) {
  let current = null;

  function close() {
    if (!current) return;
    current = null;
    root.style.display = "none";
    root.innerHTML = "";
    onClose?.();
  }

  function open(id) {
    const def = DOCUMENTS[id];
    if (!def) return false;
    current = id;
    root.innerHTML = `<section class="reader-paper" aria-label="${def.title}">
      <h2>${def.title}</h2>
      <div class="reader-text">${def.paragraphs.map((text) => `<p>${text}</p>`).join("")}</div>
      <button type="button" class="reader-close">Закрыть</button>
      <div class="reader-hint">E / Escape — закрыть · колесо — прокрутить</div>
    </section>`;
    root.style.display = "flex";
    root.querySelector(".reader-close").addEventListener("click", close);
    root.querySelector(".reader-close").focus();
    return true;
  }

  return {
    open,
    close,
    isOpen: () => current !== null,
  };
}
