// Сборщик payload для renderWorld (этап 92: перенесено из main.js без
// изменения поведения). Только читает состояние; изменяемые величины
// (zoom/W/H/search/highlight/debugSolids) приходят геттерами.
import {
  mainQuest,
  currentStage,
  goalDone,
  questProgress,
} from "../systems/quests.js";
import { ALL_QUESTS } from "../data/quests.js";

export function buildRenderPayload(deps, aim, night, t) {
  const {
    ctx,
    R,
    city,
    player,
    groundSet,
    SPR,
    cam,
    L,
    ashP,
    combat,
    loot,
    ui,
    campaign,
    veh,
    npcs,
    survivors,
    equipment,
    visibility,
    weather,
    interactions,
    frameState,
    story,
    siege,
    camps,
    base,
    levelFx,
    comic,
    quests,
    getZoom,
    getW,
    getH,
    getSearch,
    getHighlight,
    getDebugSolids,
    getShake,
  } = deps;
  return {
    ctx,
    R,
    city,
    player,
    zombies: city.zombies,
    groundSet,
    SPR,
    cam,
    zoom: getZoom(),
    night,
    L,
    W: getW(),
    H: getH(),
    ashP,
    combat,
    loot,
    aim,
    now: t / 1000,
    lootNearest: loot.nearest,
    uiOpen: ui.isOpen(),
    questTarget: campaign.target(),
    sideQuestTarget: campaign.target(true),
    questNpcId: campaign.target()?.npc || null,
    inCar: !!veh.inCar,
    npcs,
    survivors,
    equipment,
    visibility,
    weather,
    interactions,
    interactionTarget: frameState.interaction,
    story,
    siege,
    stairsNear: frameState.stairsNear,
    windowNear: frameState.windowNear,
    search: getSearch(),
    camps,
    base,
    levelFx,
    comic,
    car: veh.inCar,
    questLootId: (() => {
      const q = mainQuest(quests, ALL_QUESTS);
      if (!q) return null;
      const g = currentStage(quests, q)?.goals.find(
        (goal) =>
          goal.type === "collect" &&
          !goalDone(goal, questProgress(quests, q.id)),
      );
      return g?.id || null;
    })(),
    questSearchIds: (() => {
      const q = mainQuest(quests, ALL_QUESTS);
      if (!q) return [];
      const prog = questProgress(quests, q.id);
      return (currentStage(quests, q)?.goals || [])
        .filter((g) => g.type === "search" && g.target && !goalDone(g, prog))
        .map((g) => g.target);
    })(),
    highlight: getHighlight(),
    showSolids: getDebugSolids(),
    shakeEnabled: getShake?.() !== false,
  };
}
