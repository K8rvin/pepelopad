import { PUBLICATIONS } from "../data/publications.js";
import { RECIPES } from "../data/recipes.js";

const SKILL_PUBLICATIONS = Object.values(PUBLICATIONS).filter(
  (publication) => publication.type === "skill",
);
const KNOWN_RECIPE_IDS = new Set(RECIPES.map((recipe) => recipe.id));

export function createLearning(saved = null) {
  const learning = {
    pages: {},
    boosts: {},
    knownRecipes: new Set(),
    active: null,
  };
  if (saved) restoreLearning(learning, saved);
  return learning;
}

export function startReading(learning, id, safe = false) {
  const publication = PUBLICATIONS[id];
  if (!publication || learning.active) return null;
  if (
    publication.type === "skill" &&
    (learning.pages[id] || 0) >= publication.pageCount
  )
    return { type: "alreadyRead", id };
  const secondsPage = publication.secondsPage * (safe ? 1 : 2);
  learning.active = { id, safe: !!safe, secondsPage, paused: false };
  return {
    type: "readingStarted",
    id,
    safe: !!safe,
    secondsPage,
    warning: safe ? null : "unsafe",
  };
}

export function pauseReading(learning, reason = "manual") {
  const active = learning.active;
  if (!active || active.paused) return null;
  active.paused = true;
  active.reason = reason;
  return { type: "readingInterrupted", id: active.id, reason };
}

export function resumeReading(learning) {
  const active = learning.active;
  if (!active || !active.paused) return null;
  active.paused = false;
  delete active.reason;
  return { type: "readingResumed", id: active.id };
}

function interruptionReason(context) {
  if (context.cancel || context.manualCancel) return "manual";
  if (context.threat) return "threat";
  if (context.pain) return "pain";
  if (context.hunger || context.hungry) return "hunger";
  if (context.movement || context.moving) return "movement";
  return null;
}

function completeReading(learning, publication) {
  const { id } = learning.active;
  learning.pages[id] = publication.pageCount;
  learning.active = null;
  if (publication.type === "skill") {
    const boost = {
      multiplier: publication.multiplier,
      xpBudget: publication.xpBudget,
      minLevel: publication.minLevel,
      maxLevel: publication.maxLevel,
    };
    learning.boosts[publication.skillId] = boost;
    return {
      type: "skillBookCompleted",
      id,
      skillId: publication.skillId,
      boost: { ...boost },
      consume: false,
    };
  }

  const recipeId = publication.recipeId;
  if (learning.knownRecipes.has(recipeId))
    return {
      type: "recipeDuplicate",
      id,
      recipeId,
      xp: { skill: "crafting", amount: 5 },
      consume: true,
    };
  learning.knownRecipes.add(recipeId);
  return { type: "recipeLearned", id, recipeId, consume: true };
}

export function updateReading(learning, dt, context = {}) {
  const active = learning.active;
  if (!active || active.paused) return null;
  const reason = interruptionReason(context);
  if (reason) return pauseReading(learning, reason);
  if (!(dt > 0)) return null;
  const publication = PUBLICATIONS[active.id];
  if (!publication) {
    learning.active = null;
    return null;
  }
  const pages = Math.min(
    publication.pageCount,
    (learning.pages[active.id] || 0) + dt / active.secondsPage,
  );
  learning.pages[active.id] = pages;
  if (pages < publication.pageCount) return null;
  return completeReading(learning, publication);
}

export function serializeLearning(learning) {
  const pages = {};
  for (const [id, publication] of Object.entries(PUBLICATIONS)) {
    const value = learning.pages[id];
    if (Number.isFinite(value) && value > 0)
      pages[id] = Math.min(publication.pageCount, value);
  }
  const boosts = {};
  for (const publication of SKILL_PUBLICATIONS) {
    const boost = learning.boosts[publication.skillId];
    if (!boost || !Number.isFinite(boost.xpBudget) || boost.xpBudget <= 0)
      continue;
    boosts[publication.skillId] = {
      multiplier: publication.multiplier,
      xpBudget: Math.min(publication.xpBudget, boost.xpBudget),
      minLevel: publication.minLevel,
      maxLevel: publication.maxLevel,
    };
  }
  return {
    pages,
    boosts,
    knownRecipes: [...learning.knownRecipes].filter((id) =>
      KNOWN_RECIPE_IDS.has(id),
    ),
  };
}

export function restoreLearning(learning, data) {
  learning.pages = {};
  learning.boosts = {};
  learning.knownRecipes = new Set();
  learning.active = null;
  if (!data || typeof data !== "object") return learning;

  if (data.pages && typeof data.pages === "object") {
    for (const [id, publication] of Object.entries(PUBLICATIONS)) {
      const value = data.pages[id];
      if (Number.isFinite(value) && value > 0)
        learning.pages[id] = Math.max(
          0,
          Math.min(publication.pageCount, value),
        );
    }
  }

  if (data.boosts && typeof data.boosts === "object") {
    for (const publication of SKILL_PUBLICATIONS) {
      const boost = data.boosts[publication.skillId];
      if (!boost || !Number.isFinite(boost.xpBudget) || boost.xpBudget <= 0)
        continue;
      learning.boosts[publication.skillId] = {
        multiplier: publication.multiplier,
        xpBudget: Math.min(publication.xpBudget, boost.xpBudget),
        minLevel: publication.minLevel,
        maxLevel: publication.maxLevel,
      };
    }
  }

  if (Array.isArray(data.knownRecipes)) {
    for (const id of data.knownRecipes)
      if (KNOWN_RECIPE_IDS.has(id)) learning.knownRecipes.add(id);
  }
  return learning;
}
