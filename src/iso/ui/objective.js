// Постоянная панель «что делать сейчас»: текущий этап главной миссии,
// прогресс целей и контекстная подсказка действия. Работает для всех квестов.
import {
  mainQuest,
  currentStage,
  questProgress,
  goalDone,
  goalText,
} from "../systems/quests.js";
import { ALL_QUESTS } from "../data/quests.js";
import { CONTAINER_NAMES } from "../systems/loot.js";
import { ITEMS } from "../data/items.js";
import { WEAPONS } from "../data/weapons.js";

// Контекстная подсказка действия для текущего этапа миссии (этап 91:
// перенесено из main.js без изменения поведения).
// ctx: quests, player, npcs, interactions, frameState.
export function buildObjectiveHint(ctx) {
  const { quests, player, npcs, interactions, frameState } = ctx;
  const q = mainQuest(quests, ALL_QUESTS);
  if (!q) return "";
  const stage = currentStage(quests, q);
  const prog = questProgress(quests, q.id);
  const g = (stage?.goals || []).find((k) => !goalDone(k, prog));
  if (!g) return "";
  const label = g.label || goalText(g, prog);
  if (g.type === "search") {
    const target = frameState.interaction;
    return target?.kind === "loot"
      ? `E — обыскать: ${CONTAINER_NAMES[target.value.kind] || "ящик"}`
      : `Обыщи: ${label} (маркер ведёт)`;
  }
  if (g.type === "craft")
    return `C — крафт: ${g.label || ITEMS[g.target]?.name || g.target}`;
  if (g.type === "talk") {
    const target = frameState.interaction;
    return target?.kind === "npc"
      ? `E — говорить: ${target.value.name}`
      : `Найди: ${label} (маркер ведёт)`;
  }
  if (g.type === "interact" || g.type === "repair")
    return interactions.nearest
      ? `E — ${interactions.nearest.name}`
      : `Найди: ${label} (маркер ведёт)`;
  if (g.type === "visit") return `Иди к маркеру: ${label}`;
  if (g.type === "deliver")
    return `Отнеси: ${label}${
      g.npc ? ` → ${npcs.find((n) => n.id === g.npc)?.name || g.npc}` : ""
    }`;
  if (g.type === "practice") {
    const key = { bow: 1, bat: 2, knife: 3 }[g.target];
    const wn = WEAPONS[g.target]?.name || g.target;
    const act = g.target === "bow" ? "зажми ЛКМ и отпусти" : "ЛКМ — удар";
    return player.weapon === g.target
      ? `${act} по мишени`
      : `${key} — ${wn}, затем ${act} по мишени`;
  }
  return label;
}

export function objectiveState(quests, defs, hint) {
  const q = mainQuest(quests, defs);
  if (!q) return null;
  const stage = currentStage(quests, q);
  const prog = questProgress(quests, q.id);
  return {
    name: q.name,
    desc: stage?.desc || q.desc,
    goals: (stage?.goals || []).map((g) => ({
      label: goalText(g, prog),
      done: goalDone(g, prog),
    })),
    hint: hint || "",
  };
}

export function createObjective({ root }) {
  root.innerHTML =
    `<div class="obj-quest"></div>` +
    `<div class="obj-desc"></div>` +
    `<div class="obj-goals"></div>` +
    `<div class="obj-hint"></div>`;
  const qEl = root.querySelector(".obj-quest");
  const dEl = root.querySelector(".obj-desc");
  const gEl = root.querySelector(".obj-goals");
  const hEl = root.querySelector(".obj-hint");
  let last = "";
  function update(s) {
    if (!s) {
      root.hidden = true;
      last = "";
      return;
    }
    root.hidden = false;
    const key = JSON.stringify(s);
    if (key === last) return;
    last = key;
    qEl.textContent = s.name.toUpperCase();
    dEl.textContent = s.desc;
    gEl.innerHTML = s.goals
      .map(
        (g) =>
          `<span class="obj-goal${g.done ? " done" : ""}">${
            g.done ? "✓" : "•"
          } ${g.label}</span>`,
      )
      .join("");
    hEl.textContent = s.hint;
    hEl.hidden = !s.hint;
  }
  return { update };
}
