import { PUBLICATIONS } from "../data/publications.js";

export function createReadingPanel({ root, onResume, onStop }) {
  let signature = "";
  root.addEventListener("click", (event) => {
    if (event.target.closest("[data-reading='resume']")) onResume?.();
    if (event.target.closest("[data-reading='stop']")) onStop?.();
  });

  function hide() {
    signature = "";
    root.style.display = "none";
    root.innerHTML = "";
  }

  function render(learning, force = false) {
    const active = learning.active;
    if (!active) return hide();
    const publication = PUBLICATIONS[active.id];
    if (!publication) return hide();
    const page = learning.pages[active.id] || 0;
    const current = Math.min(publication.pageCount, Math.floor(page) + 1);
    const nextSignature = `${active.id}:${current}:${active.paused}:${active.safe}`;
    if (!force && signature === nextSignature) return;
    signature = nextSignature;
    const percent = Math.min(100, (page / publication.pageCount) * 100);
    root.innerHTML = `<section class="reading-panel" aria-label="Чтение">
      <h3>${publication.name}</h3>
      <div>Страница ${current}/${publication.pageCount}</div>
      <div class="reading-progress"><i style="width:${percent}%"></i></div>
      <div class="reading-status">${
        active.paused
          ? "Чтение прервано. Прогресс сохранён."
          : active.safe
            ? "Спокойное место: чтение идёт с обычной скоростью."
            : "На улице чтение вдвое медленнее. Угроза прервёт его."
      }</div>
      <div class="reading-actions">${
        active.paused ? '<button data-reading="resume">Продолжить</button>' : ""
      }<button data-reading="stop">Отложить книгу</button></div>
    </section>`;
    root.style.display = "block";
  }

  return { render, hide };
}
