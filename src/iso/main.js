// Точка входа: город, рендер, актёры, цикл + слой презентации (этап 20).
// HUD/меню/карта/журнал/звук/статистика подключены здесь; механики — в systems/.
import { mulberry32 } from "./core/rng.js";
import { createAudio } from "./core/audio.js";
import { attachInput, attachMouse, aimPointFrom } from "./core/input.js";
import { createLoop } from "./loop.js";
import { buildRenderPayload } from "./render/payload.js";
import { initVehicles, updateVehicle, exitCar } from "./systems/vehicles.js";
import { PITCH, GEN_VERSION } from "./world/cityGen.js";
import {
  createCity,
  buildSolidIndex,
  solidRectAt,
  tileAt,
} from "./world/cityGen.js";
import {
  loadAssets,
  SPRTEX,
  ensureAssetGroup,
  scheduleAssetWarmup,
  assetGroupStatus,
} from "./render/assets.js";
import { makeGroundSet, T_ASPHALT } from "./render/tiles.js";
import { prewarmTextureTiles } from "./render/chunks.js";
import {
  makeTree,
  makeLamp,
  makeBench,
  makeContainer,
  makeTires,
  makeFence,
  makeActor,
} from "./render/sprites.js";
import {
  createRenderer,
  bakeVignette,
  renderWorld,
} from "./render/renderer.js";
import { createLighting, fitLighting } from "./render/lighting.js";
import { litQueueSize, buildingLitCanvas } from "./render/buildings.js";
import {
  initActors,
  updatePlayer,
  updateZombies,
  spawnZombie,
  alertNear,
} from "./systems/actors.js";
import { createBarks, updateBarks } from "./systems/barks.js";
import {
  createCombat,
  initCombat,
  updateCombat,
  respawn,
} from "./systems/combat.js";
import { WEAPONS } from "./data/weapons.js";
import { upgradeWeapon, weaponStats } from "./systems/weaponUpgrades.js";
import {
  createInventory,
  addItem,
  countItem,
  removeItem,
  resizeInventory,
  splitStack,
} from "./systems/inventory.js";
import {
  createLoot,
  nearestContainer,
  openContainer,
  containerItems,
  takeFrom,
  takeAll,
  registerInterior,
} from "./systems/loot.js";
import { createUI } from "./ui/panels.js";
import {
  createLevelUp,
  pushLevelUp,
  updateLevelUp,
  showLevelUpBanner,
  showQuestBanner,
} from "./ui/levelup.js";
import { createComic, say, lootFloat, updateComic } from "./ui/comic.js";
import { createHud, buildHudState } from "./ui/hud.js";
import { createMap } from "./ui/map.js";
import { createMenu } from "./ui/menu.js";
import { ITEMS } from "./data/items.js";
import { RECIPES } from "./data/recipes.js";
import { canCraft, craft } from "./systems/craft.js";
import { createNpcs, npcNear } from "./systems/npcs.js";
import { playerInside } from "./render/renderer.js";
import {
  getInterior,
  groundWindows,
  buildingAtPoint,
} from "./world/interiors.js";
import {
  createQuests,
  goalText,
  currentStage,
  questProgress,
  trackedQuest,
} from "./systems/quests.js";
import { ALL_QUESTS } from "./data/quests.js";
import {
  saveGame,
  loadGameData,
  hasSave,
  deleteSave,
  applySave,
  normalizeSaveData,
} from "./persistence/save.js";
import {
  loadSettings,
  saveSettings,
  mergeSettings,
} from "./persistence/settings.js";
import {
  createSurvival,
  darknessFor,
  updateSurvival,
  nightInflux,
  useConsumable,
} from "./systems/survival.js";
import {
  createSkills,
  gainXp,
  modifiers,
  NEUTRAL_MODS,
} from "./systems/skills.js";
import {
  createCamps,
  campDef,
  newDay as campsNewDay,
  buy as campBuy,
  donate as campDonate,
  deliver as campDeliver,
  build as campBuild,
  service as campService,
} from "./systems/camps.js";
import {
  createBase,
  foundBase,
  buildStructure as baseBuild,
  baseNewDay,
  baseRaid,
} from "./systems/base.js";
import { createStory, storyHud } from "./systems/story.js";
import {
  createSurvivors,
  survivorNear,
  activeCompanion,
  healSurvivor,
  ridingSurvivor,
} from "./systems/survivors.js";
import {
  createGameplayReporter,
  isSimulationPaused,
  isTutorialCraft,
} from "./systems/pause.js";
import { chooseNewestSave, createYandexPlatform } from "./platform/yandex.js";
import {
  createInteractions,
  lookVectorFrom,
  collectInteractionTarget,
} from "./systems/interactions.js";
import { createSiege } from "./systems/siege.js";
import { createCampaignRuntime } from "./systems/campaignRuntime.js";
import { createDialogueUI } from "./ui/dialogue.js";
import { createDocumentReader } from "./ui/documentReader.js";
import { createLoading } from "./ui/loading.js";
import { createHighlightLab, HIGHLIGHT_VARIANTS } from "./ui/highlightlab.js";
import {
  createObjective,
  objectiveState,
  buildObjectiveHint,
} from "./ui/objective.js";
import { showEpilogueScreen } from "./ui/epilogue.js";
import { storyPoint } from "./world/storyLocations.js";
import { createStats, deathPenalty, applyPenalty } from "./systems/stats.js";
import {
  createEquipment,
  equip,
  unequip,
  equipmentMods,
} from "./systems/equipment.js";
import {
  createLearning,
  serializeLearning,
  restoreLearning,
  startReading,
  pauseReading,
  resumeReading,
  updateReading,
} from "./systems/learning.js";
import { STARTER_RECIPE_IDS } from "./data/recipes.js";
import { createReadingPanel } from "./ui/reading.js";
import { createEncounters } from "./systems/encounters.js";
import { openDialogue } from "./systems/dialogue.js";
import { ENCOUNTER_CARD_MAP } from "./data/encounters.js";
import { createVisibility } from "./world/visibility.js";
import { stationAt } from "./world/stations.js";
import {
  createWeather,
  updateWeather,
  restWeather,
  weatherModifiers,
} from "./systems/weather.js";
import { PROFESSIONS } from "./data/professions.js";
import { applyProfessionMods, professionDef } from "./systems/professions.js";

// фатальная ошибка: показываем отчёт вместо чёрного экрана, цикл останавливаем
function fatal(err) {
  const el = document.getElementById("fatal");
  if (!el) return;
  el.style.display = "flex";
  el.innerHTML = `<div class="fatal-panel">
    <h2>Ошибка игры</h2>
    <pre>${String(err && err.stack ? err.stack : err).replace(/</g, "&lt;")}</pre>
    <button onclick="location.reload()">Перезагрузить</button>
  </div>`;
  document.getElementById("loading")?.remove();
}

export async function boot() {
  const loading = createLoading({
    root: document.getElementById("loading"),
    sub: document.getElementById("loadSub"),
    fill: document.getElementById("loadFill"),
    pct: document.getElementById("loadPct"),
  });
  // уступить событийному циклу, чтобы браузер успел отрисовать этап
  const step = async (frac, label) => {
    loading.set(frac, label);
    await new Promise((r) => setTimeout(r, 0));
  };

  const platformPromise = createYandexPlatform();
  // подсветка цели (F6): свечение силуэта — дефолт, уголки рамки — альтернатива
  let highlightVariant = "outline";
  const hlLab = createHighlightLab({ onPick: (id) => setHighlight(id) });
  function setHighlight(id) {
    if (!HIGHLIGHT_VARIANTS.some(([v]) => v === id)) return;
    highlightVariant = id;
    hlLab.mark(id);
  }
  hlLab.mark(highlightVariant);

  const cv = document.getElementById("cv");
  const ctx = cv.getContext("2d");
  const params = new URLSearchParams(location.search);
  const seed = Number(params.get("seed")) || 11;
  const nb = Number(params.get("nb")) || 19;

  const assetStage = {
    textures: "Красим асфальт и стены…",
    sprites: "Поднимаем мертвецов из могил…",
    portraits: "Фотографируем выживших…",
  };
  await step(0.02, assetStage.textures);
  await loadAssets((f, kind) => loading.set(0.02 + f * 0.62, assetStage[kind]));
  await step(0.66, "Строим здания и дороги…");
  const city = createCity(seed, nb, { stream: true });
  initActors(seed);

  await step(0.76, "Сажаем деревья и зажигаем фонари…");
  const groundSet = makeGroundSet();
  prewarmTextureTiles();
  const SPR = {
    trees: [0, 1, 2].map((v) => makeTree(false, v)),
    deadTrees: [0, 1, 2].map((v) => makeTree(true, v)),
    lamp: makeLamp(),
    bench: makeBench(),
    container: makeContainer(),
    tires: makeTires(),
    fenceX: makeFence("x"),
    fenceY: makeFence("y"),
    player: [makeActor("player", 0), makeActor("player", 1)],
    zombie: [makeActor("zombie", 0), makeActor("zombie", 1)],
  };

  await step(0.86, "Пишем сценарий выживания…");
  const R = createRenderer();
  const L = createLighting();

  let W = 1280,
    H = 720;
  function fit() {
    W = innerWidth;
    H = innerHeight;
    cv.width = W;
    cv.height = H;
    ctx.imageSmoothingEnabled = false;
    fitLighting(L, W, H);
    R.vignette = bakeVignette(W, H);
  }
  fit();
  addEventListener("resize", fit);

  // состояние; старт у АЗС: ящики у колонок видны сразу, до двери ~20 м
  const gasB = city.buildings.find((b) => b.poi === "АЗС");
  const startX = gasB ? gasB.x + gasB.w / 2 : PITCH + 11 + 31;
  const startY = gasB ? gasB.y + gasB.h + 20 : PITCH + 11 + 31;
  const player = {
    x: startX,
    y: startY,
    r: 0.35,
    pose: 0,
    animT: 0,
    floor: 0,
    weapon: "bow",
    stamina: 100,
    exhausted: false,
    infected: false,
    infectionStage: 0,
    infectionT: 0,
    wear: { bat: 100, knife: 100, pistol: 100 },
    crouched: false,
    profession: professionDef(params.get("profession")).id,
    weaponUpgrades: {},
  };
  const spawn = { x: player.x, y: player.y };
  // стартовая зона спокойна: зомби ближе 10 м отодвигаем вместе с якорем
  for (const z of city.stream ? city.stream.catalog.values() : city.zombies) {
    if (z.dead || Math.hypot(z.x - spawn.x, z.y - spawn.y) >= 10) continue;
    const a = Math.atan2(z.y - spawn.y, z.x - spawn.x);
    z.x = z.tx = z.homeX = spawn.x + Math.cos(a) * 14;
    z.y = z.ty = z.homeY = spawn.y + Math.sin(a) * 14;
  }
  city.stream?.sync(player.x, player.y);
  const visibility = createVisibility(city);
  visibility.update(player);
  const cam = { x: player.x, y: player.y };
  const keys = {};
  // состояние кадра для обработчиков ввода и тика (объявлено до attachInput)
  const frameState = { insideB: null, stairsNear: false, windowNear: null };
  const combat = createCombat();
  initCombat(seed);
  const survival = createSurvival();
  const weather = createWeather(seed);
  const skills = createSkills();
  const equipment = createEquipment();
  const learning = createLearning();
  for (const id of STARTER_RECIPE_IDS) learning.knownRecipes.add(id);
  const craftRng = mulberry32(seed * 31 + 11);
  function combinedModifiers() {
    const base = modifiers(skills);
    const gear = equipmentMods(equipment);
    const climate = weatherModifiers(weather);
    return applyProfessionMods(
      {
        ...base,
        speedK: base.speedK * gear.speedK * climate.speedK,
        staminaK: climate.staminaK,
        carrySlots: base.carrySlots + gear.carrySlots,
        defense: gear.defense,
      },
      player.profession,
    );
  }
  let mods = NEUTRAL_MODS;
  const inv = createInventory(24);
  const loot = createLoot(city);
  const quests = createQuests();
  const veh = { inCar: null };
  let trunkCar = null;
  let search = null;
  initVehicles(city);
  const camps = createCamps(city);
  let campTarget = null;
  const base = createBase();
  const story = createStory();
  const survivors = createSurvivors(city);
  const interactions = createInteractions(city);
  city.camps = camps;
  city.base = base;
  city.storyObjects = interactions.objects;
  buildSolidIndex(city);
  const npcs = createNpcs(city, PITCH, camps, survivors, story);
  const siege = createSiege();
  const stats = createStats();
  const encounters = createEncounters(seed);
  const levelFx = createLevelUp();
  const comic = createComic();
  const barks = createBarks(seed);
  let lootOpen = null; // {c, taken:{id:n}} — сессия обыска для фидбека при закрытии

  // слой презентации: настройки, звук, HUD, карта, меню
  const settings = loadSettings(localStorage);
  function applyPresentationSettings() {
    document.documentElement.style.setProperty(
      "--text-scale",
      settings.textScale,
    );
    document.body.classList.toggle("high-contrast", settings.contrast);
    visibility.setEnhanced(settings.fogAssist);
  }
  applyPresentationSettings();
  const audio = createAudio();
  audio.setVolumes(settings);
  const hud = createHud({
    hudRoot: document.getElementById("hud"),
    toastsRoot: document.getElementById("toasts"),
    debugRoot: document.getElementById("debug"),
    deathRoot: document.getElementById("death"),
  });
  hud.setDebug(settings.debug);
  // постоянная панель «что делать сейчас» — слева сверху под статусом HUD
  const objectiveUI = createObjective({
    root: document.getElementById("objective"),
  });
  const map = createMap({
    minimapCanvas: document.getElementById("minimap"),
    bigRoot: document.getElementById("bigmap"),
    city,
  });
  let professionChoice = player.profession;
  const menu = createMenu({
    menuRoot: document.getElementById("menu"),
    settingsRoot: document.getElementById("settings"),
    confirmRoot: document.getElementById("confirm"),
    getSettings: () => settings,
    onSettingsChange: (s) => {
      Object.assign(settings, mergeSettings(s));
      saveSettings(settings, localStorage);
      audio.setVolumes(settings);
      hud.setDebug(settings.debug);
      applyPresentationSettings();
    },
    initialProfession: professionChoice,
    onProfessionChange: (id) => {
      professionChoice = professionDef(id).id;
    },
    onStartFresh: () => chooseProfession(professionChoice, true),
    onContinue: () => {},
    onNewGame: () => {
      deleteSave();
      const query = new URLSearchParams(location.search);
      query.set("new", "1");
      query.set("profession", professionChoice);
      location.search = query.toString();
    },
    hasSave,
  });

  // загрузка сохранения
  const wantNew = params.get("new") === "1";
  const platform = await platformPromise;
  if (wantNew) platform.clearCloud();
  await step(
    0.92,
    hasSave() && !wantNew
      ? "Вспоминаем прошлую жизнь…"
      : "Прячем консервы по тайникам…",
  );
  let loaded = false;
  if (!wantNew) {
    const data = chooseNewestSave(
      hasSave() ? loadGameData() : null,
      normalizeSaveData(await platform.loadCloud()),
    );
    if (data && data.seed === seed && data.nb === nb) {
      applySave(data, {
        city,
        player,
        combat,
        survival,
        inv,
        loot,
        quests,
        skills,
        equipment,
        learning,
        camps,
        base,
        story,
        stats,
        interactions,
        survivors,
        siege,
        map,
        veh,
        weather,
      });
      // раскладка мира изменилась: дельты сброшены, игрок возвращается к спавну
      if (data.genVersion !== GEN_VERSION) {
        player.x = startX;
        player.y = startY;
        player.floor = 0;
      }
      buildSolidIndex(city);
      cam.x = player.x;
      cam.y = player.y;
      visibility.update(player);
      city.stream?.sync(player.x, player.y);
      if (data.encounters)
        for (const event of encounters.restore(data.encounters))
          handleEncounterEvent(event);
      loaded = true;
    }
  }
  function chooseProfession(id, withKit = false) {
    player.profession = professionDef(id).id;
    if (withKit && player.kitProfession !== player.profession) {
      for (const [item, count] of professionDef(player.profession).kit)
        addItem(inv, item, count);
      player.kitProfession = player.profession;
    }
    mods = combinedModifiers();
    resizeInventory(inv, mods.carrySlots);
    combat.playerMaxHp = mods.maxHp;
    combat.playerHp = Math.min(combat.playerHp, combat.playerMaxHp);
  }
  if (!loaded) {
    addItem(inv, "arrow", 12);
    addItem(inv, "can", 2);
    addItem(inv, "meds", 1);
    chooseProfession(player.profession, true);
  }
  mods = combinedModifiers();
  resizeInventory(inv, mods.carrySlots);
  combat.playerMaxHp = mods.maxHp;

  const toast = (msg) => hud.toast(msg);
  const skillXp = (id, n) => {
    for (const ev of gainXp(skills, id, n, learning)) {
      pushLevelUp(levelFx, ev, player.x, player.y);
      if (ev.kind === "attr" && ev.id === "strength")
        resizeInventory(inv, combinedModifiers().carrySlots);
    }
  };
  let dialogueUI;
  const documentReader = createDocumentReader({
    root: document.getElementById("reader"),
  });
  const readingPanel = createReadingPanel({
    root: document.getElementById("reading"),
    onResume: () => {
      resumeReading(learning);
      readingPanel.render(learning, true);
    },
    onStop: () => {
      pauseReading(learning, "manual");
      readingPanel.hide();
    },
  });
  function safeReadingSpot() {
    if (frameState.insideB?.playerBase) return true;
    return interactions.objects.some(
      (object) =>
        object.action === "sleep" &&
        Math.hypot(player.x - object.x, player.y - object.y) < 3,
    );
  }
  function updateWeatherRuntime(dt) {
    updateWeather(weather, survival, player, combat, dt, {
      inside: !!frameState.insideB,
      insulation: equipmentMods(equipment).insulation,
    });
  }
  function updateLearning(dt) {
    if (learning.active?.safe && !learning.active.paused)
      restWeather(weather, false, dt);
    const event = updateReading(learning, dt, {
      threat: city.zombies.some(
        (z) =>
          !z.dead &&
          z.alertT > 0 &&
          (z.floor || 0) === (player.floor || 0) &&
          Math.hypot(z.x - player.x, z.y - player.y) < 8,
      ),
      pain: combat.dead || combat.hurtFlash > 0,
      hunger: survival.hunger <= 25,
      moving: keys.KeyW || keys.KeyA || keys.KeyS || keys.KeyD,
    });
    if (event) {
      if (event.type === "readingInterrupted") {
        const reasons = {
          threat: "Зомби рядом. Чтение прервано, страница сохранена.",
          pain: "Боль мешает читать. Прогресс сохранён.",
          hunger: "Слишком голодно для чтения. Прогресс сохранён.",
          movement: "Шаг остановил чтение. Прогресс сохранён.",
        };
        toast(reasons[event.reason] || "Чтение отложено.");
      } else if (event.type === "skillBookCompleted") {
        toast(
          `Книга изучена: ×${event.boost.multiplier} к XP практики, ещё ${event.boost.xpBudget} базового XP.`,
          true,
        );
      } else if (event.type === "recipeLearned") {
        removeItem(inv, event.id, 1);
        toast(`Рецепт изучен: ${event.recipeId}.`, true);
      } else if (event.type === "recipeDuplicate") {
        removeItem(inv, event.id, 1);
        skillXp(event.xp.skill, event.xp.amount);
        toast("Повторный журнал: +5 XP крафта.");
      }
    }
    readingPanel.render(learning);
  }
  const campaign = createCampaignRuntime(
    {
      city,
      player,
      inv,
      quests,
      story,
      camps,
      survivors,
      interactions,
      npcs,
      survival,
      combat,
      siege,
      loot,
    },
    {
      notify: (msg, big = false) => hud.toast(msg, big),
      banner: (q, kind, desc) => showQuestBanner(q, kind, desc),
      sound: (id) => audio.play(id),
      dialogue: (d) => dialogueUI?.render(d),
      openCamp: (id) => {
        const camp = camps.find((c) => c.id === id);
        if (!camp) return;
        campTarget = camp;
        ui.openCamp(camp);
      },
      openHome: () => ui.openHome(),
      sleep: () => sleepAtHome(),
      readDocument: (id) => documentReader.open(id),
      ending: (id) => showEpilogue(id),
      noise: (radius) => alertNear(city, player.x, player.y, radius, 8),
      encounterTalk: openEncounterDialogue,
      encounterChoice: chooseEncounterOption,
      rebuild: () => buildSolidIndex(city),
    },
  );
  function encounterContext() {
    const building = buildingAtPoint(city, player.x, player.y);
    let district = building ? "residential" : "suburb";
    if (["workshop", "gas"].includes(building?.locationId))
      district = "industrial";
    else if (["market", "police"].includes(building?.locationId))
      district = "commercial";
    else if (!building && tileAt(city, player.x, player.y) === T_ASPHALT)
      district = "road";
    return {
      player,
      district,
      tod: survival.tod,
      survival,
      noise: player.crouched ? 0 : player.sprinting ? 1 : 0.5,
      story,
      inv,
      quests,
      questDefs: ALL_QUESTS,
      camps,
      camera: {
        visibleBounds: {
          minX: cam.x - W / (48 * zoom) - 8,
          maxX: cam.x + W / (48 * zoom) + 8,
          minY: cam.y - H / (24 * zoom) - 8,
          maxY: cam.y + H / (24 * zoom) + 8,
        },
      },
      canSpawnAt: (point) =>
        point.x > 2 &&
        point.y > 2 &&
        point.x < city.SIZE - 2 &&
        point.y < city.SIZE - 2 &&
        !solidRectAt(city, point.x, point.y, 0.7),
    };
  }

  function removeEncounterEntities(encounterId, entityIds = null) {
    const matches = (entity) =>
      entity.encounterId === encounterId &&
      (!entityIds || entityIds.has(entity.id));
    for (let i = npcs.length - 1; i >= 0; i--)
      if (matches(npcs[i])) npcs.splice(i, 1);
    for (let i = interactions.objects.length - 1; i >= 0; i--)
      if (matches(interactions.objects[i])) interactions.objects.splice(i, 1);
    for (let i = loot.containers.length - 1; i >= 0; i--)
      if (matches(loot.containers[i])) loot.containers.splice(i, 1);
  }

  function spawnEncounterEntities(encounterId, spawns, consequence = false) {
    for (const spawn of spawns || []) {
      if (spawn.kind === "npc") {
        if (consequence) {
          if (survivors.some((survivor) => survivor.id === spawn.id)) continue;
          survivors.push({
            ...spawn,
            r: 0.32,
            hp: 60,
            maxHp: 60,
            sprite: "survivor",
            state: "waiting",
            hidden: false,
          });
          continue;
        }
        if (npcs.some((npc) => npc.id === spawn.id)) continue;
        npcs.push({
          ...spawn,
          r: 0.32,
          hp: 60,
          maxHp: 60,
          sprite: "survivor",
          hidden: !!spawn.hidden,
        });
      } else if (spawn.kind === "object") {
        if (interactions.objects.some((object) => object.id === spawn.id))
          continue;
        interactions.objects.push({
          ...spawn,
          kind:
            spawn.objectType === "encounter_radio"
              ? "radio"
              : spawn.objectType === "encounter_car"
                ? "vehicle"
                : "cache",
          action: "encounter",
          visible: true,
          uses: 0,
        });
      } else if (spawn.kind === "loot") {
        if (loot.containers.some((container) => container.id === spawn.id))
          continue;
        loot.containers.push({
          ...spawn,
          kind: "crate",
          fixedItems: spawn.items,
          src: null,
        });
      } else if (spawn.kind === "car") {
        if (city.cars.some((car) => car.uid === spawn.id)) continue;
        city.cars.push({
          uid: spawn.id,
          vid: spawn.id,
          name: spawn.name || "Машина",
          x: spawn.x,
          y: spawn.y,
          axis: "x",
          heading: 0,
          v: 0,
          fuel: 8,
          hp: 100,
          wreck: false,
          trunk: null,
        });
        buildSolidIndex(city);
      } else if (spawn.kind === "zombie") {
        const exists = city.stream
          ? city.stream.some(
              (z) =>
                z.questGroup === encounterId &&
                Math.hypot(z.x - spawn.x, z.y - spawn.y) < 1,
            )
          : city.zombies.some(
              (z) =>
                z.questGroup === encounterId &&
                Math.hypot(z.x - spawn.x, z.y - spawn.y) < 1,
            );
        if (exists) continue;
        const zombie = spawnZombie(
          city,
          spawn.x,
          spawn.y,
          spawn.zombieType || "walker",
        );
        if (zombie) zombie.questGroup = encounterId;
      }
    }
  }

  function handleEncounterEvent(event) {
    if (!event) return;
    if (event.type === "spawn")
      spawnEncounterEntities(
        event.encounter?.id || event.encounterId,
        event.spawns,
        event.cause === "choice",
      );
    else if (event.type === "cancel")
      removeEncounterEntities(event.encounterId);
    else if (event.type === "scheduled") {
      campaign.executeEffects(event.effects);
      spawnEncounterEntities(event.id, event.spawns, true);
      if (event.marker) map.setMarker(event.marker);
      if (event.message) toast(event.message, true);
    }
  }

  function openEncounterDialogue() {
    const active = encounters.active;
    if (!active) return false;
    const card = ENCOUNTER_CARD_MAP[active.cardId];
    openDialogue(campaign.dialogue, {
      id: active.id,
      npc: "survivor",
      title: card.dialogue.title,
      lines: card.dialogue.lines,
      choices: card.dialogue.choices,
      critical: true,
      encounter: true,
    });
    dialogueUI?.render(campaign.dialogue);
    return true;
  }

  function chooseEncounterOption(choice) {
    const location = encounters.active
      ? { x: encounters.active.x, y: encounters.active.y }
      : null;
    const initialEntityIds = new Set(
      (encounters.active?.spawns || []).map((spawn) => spawn.id),
    );
    const result = encounters.choose(choice.id, encounterContext());
    if (!result.ok) {
      const reasons = {
        missing_items: "Не хватает предметов для этого решения.",
        inventory_full: "Сначала освободи место в рюкзаке.",
      };
      toast(reasons[result.reason] || "Это решение сейчас недоступно.");
      dialogueUI?.render(campaign.dialogue);
      return false;
    }
    campaign.close(true);
    for (const event of result.events) handleEncounterEvent(event);
    for (const command of result.commands) {
      if (command.type !== "follow") continue;
      const index = npcs.findIndex((npc) => npc.id === command.id);
      if (index < 0) continue;
      const npc = npcs[index];
      npcs.splice(index, 1);
      survivors.push({
        ...npc,
        state: "following",
        hidden: false,
        hp: npc.hp || 60,
        maxHp: npc.maxHp || 60,
      });
      toast(`${npc.name} идёт с тобой. G — следовать или ждать.`);
    }
    removeEncounterEntities(result.encounterId, initialEntityIds);
    if (location && ["radio_call", "false_safety"].includes(result.cardId)) {
      map.setMarker({
        ...location,
        name:
          result.cardId === "radio_call"
            ? "Источник радиосигнала"
            : "Подозрительный тайник",
      });
    }
    if (result.outcome.message) toast(result.outcome.message, true);
    return true;
  }

  function updateEncounterRuntime(dt) {
    for (const event of encounters.update(dt, encounterContext()))
      handleEncounterEvent(event);
  }

  const questEvent = (type, data) => campaign.event(type, data);
  combat.onKill = (source, z) => {
    questEvent("kill", { group: z?.questGroup, zombieType: z?.type });
    if (source === "ram") skillXp("driving", 10);
    else if (source === "melee") skillXp("melee", 15);
    else if (source === "arrow") skillXp("archery", 15);
    audio.play("kill");
    if (z?.type === "boss") {
      addItem(inv, "meds", 3);
      addItem(inv, "part", 2);
      toast("Матка мертва. Награда: бинты ×3, детали ×2.");
      audio.play("boss");
    }
  };
  combat.onHit = () => {
    skillXp("archery", 6);
    audio.play("hit");
  };
  combat.onHurt = () => {
    audio.play("hurt");
    say(comic, player.x, player.y, "Ай!", "alert", 0.9);
  };
  combat.onInfect = () => {
    audio.play("hurt");
    say(comic, player.x, player.y, "Заражён!", "alert", 2);
    toast("Заражение! Сними инфекцию бинтом (H).");
  };
  combat.onKnock = () => audio.play("knock");
  combat.onCarHit = () => audio.play("carHit");
  combat.onExplode = (fire) => {
    audio.play("glass");
    audio.play("fire");
    say(comic, fire.x, fire.y, "ВЖУХ!", "alert", 1.1);
  };
  combat.onPractice = (weapon, target, damage) => {
    questEvent("practice", { target: weapon });
    say(comic, target.x, target.y, `−${damage}`, "alert", 0.9);
    audio.play("hit");
  };
  combat.onSurvivorHurt = (s) => say(comic, s.x, s.y, "Ай!", "alert", 0.9);
  combat.onSurvivorDead = (s) => campaign.onSurvivorDead(s);

  const craftContext = () => ({
    station: stationAt(city, player, "stove")?.kind || null,
    workbench: !!stationAt(city, player, "workbench"),
  });
  const useItem = (id) => {
    if (id === "torch") {
      if (player.torch) {
        player.torch = false;
        toast("Факел погашен.");
      } else if (countItem(inv, "torch") > 0) {
        player.torch = true;
        player.torchT = 120;
        toast("Факел зажжён. Горит ~2 минуты.");
        audio.play("torch");
      } else toast("Нет факела.");
      ui.render();
      return;
    }
    const hpBefore = combat.playerHp;
    const hungry = survival.hunger < 60;
    const msg = useConsumable(
      survival,
      combat,
      inv,
      id,
      (i, n) => removeItem(inv, i, n),
      player,
      mods,
      weather,
    );
    if (msg) {
      toast(msg);
      const medical = id === "meds" || id === "medkit" || id === "antibiotics";
      audio.play(medical ? "bandage" : "eat");
      if (medical && (combat.playerHp > hpBefore || id === "antibiotics")) {
        skillXp("medicine", 10);
        say(comic, player.x, player.y, "+HP", "heal", 1.2);
      }
      if (id === "can" && hungry) skillXp("survival", 5);
    }
    ui.render();
  };

  const equipWeapon = (id) => {
    if (id !== "bow" && countItem(inv, id) < 1) {
      toast(`Нет предмета: ${WEAPONS[id]?.name || id}`);
      return;
    }
    player.weapon = id;
    toast(`В руках: ${weaponStats(player, id).name}`);
    audio.play("uiClick");
    ui.render();
  };

  // лечение спутника бинтом/аптечкой (этап 104, клавиша L)
  const healCompanion = () => {
    const s = activeCompanion(survivors, player);
    if (!s) {
      toast("Рядом нет спутника.");
      return;
    }
    if (s.hp >= s.maxHp) {
      toast(`${s.name} здоров.`);
      return;
    }
    let amount = 0,
      item = null;
    if (countItem(inv, "medkit") > 0) {
      amount = 60;
      item = "medkit";
    } else if (countItem(inv, "meds") > 0) {
      amount = 30;
      item = "meds";
    } else {
      toast("Нужен бинт или аптечка.");
      return;
    }
    removeItem(inv, item, 1);
    healSurvivor(s, amount);
    skillXp("medicine", 10);
    toast(`${s.name} подлечен (+${amount} HP).`);
    audio.play("bandage");
  };

  const ui = createUI({
    getInventory: () => inv,
    getPlayer: () => player,
    getLootState: (c) => loot.opened.get(c.id),
    onTake: (c, i) => {
      const { id, took } = takeFrom(loot, c, i, (id2, n, source) =>
        addItem(inv, id2, n, source),
      );
      if (took > 0) {
        questEvent("loot", { id, n: took });
        skillXp("scavenging", took);
        stats.itemsLooted += took;
        audio.play("pickup");
        if (lootOpen) lootOpen.taken[id] = (lootOpen.taken[id] || 0) + took;
      }
      if ((loot.opened.get(c.id) || []).every((s) => !s)) ui.close();
    },
    onTakeAll: (c) => {
      for (const [id, took] of takeAll(loot, c, (id2, n, source) =>
        addItem(inv, id2, n, source),
      )) {
        questEvent("loot", { id, n: took });
        skillXp("scavenging", took);
        stats.itemsLooted += took;
        if (lootOpen) lootOpen.taken[id] = (lootOpen.taken[id] || 0) + took;
      }
      audio.play("pickup");
      if ((loot.opened.get(c.id) || []).every((s) => !s)) ui.close();
    },
    onUse: (id) => useItem(id),
    onEquip: (id) => equipWeapon(id),
    getWeapon: () => player.weapon,
    getEquipment: () => equipment,
    getLearning: () => learning,
    onWear: (slotIndex) => {
      if (equip(inv, equipment, slotIndex, modifiers(skills).carrySlots)) {
        mods = combinedModifiers();
        audio.play("equip");
      } else toast("Нельзя надеть: проверь место и занятые слоты рюкзака.");
    },
    onUnwear: (slot) => {
      if (unequip(inv, equipment, slot, modifiers(skills).carrySlots)) {
        mods = combinedModifiers();
        audio.play("equip");
      } else toast("Нельзя снять: освободи место в рюкзаке.");
    },
    onRead: (slotIndex) => {
      const stack = inv.slots[slotIndex];
      if (!stack) return;
      const event = startReading(learning, stack.id, safeReadingSpot());
      if (!event) return;
      if (event.type === "alreadyRead") {
        toast("Эта книга уже изучена. Теперь нужен практический опыт.");
        return;
      }
      ui.close();
      readingPanel.render(learning, true);
      if (event.warning) toast("Чтение на улице рискованно и идёт медленнее.");
    },
    onSplit: (slotIndex) => {
      if (splitStack(inv, slotIndex) < 0)
        toast("Нужен свободный слот для второй половины стака.");
    },
    onRepair: (id) => {
      // ремонт оружия металлоломом (этап 102)
      if (!(id in player.wear)) return;
      if (player.wear[id] >= 100) {
        toast("Оружие исправно.");
        return;
      }
      if (countItem(inv, "scrap") < 1) {
        toast("Нужен металлолом для ремонта.");
        return;
      }
      removeItem(inv, "scrap", 1);
      player.wear[id] = 100;
      skillXp("crafting", 5);
      toast("Оружие починено.");
      audio.play("craft");
    },
    onUpgrade: (id) => {
      const result = upgradeWeapon(player, id, inv, craftContext());
      if (!result.ok) {
        toast(result.reason);
        return;
      }
      skillXp("crafting", 10);
      toast(`Установлено: ${result.upgrade.name}. ${result.upgrade.desc}`);
      audio.play("craft");
    },
    onDrop: (slotIndex) => {
      const s = inv.slots[slotIndex];
      if (s) {
        if (ITEMS[s.id].unique) {
          toast("Это пригодится выжившим. Нельзя просто выбросить.");
          return;
        }
        toast(`Выброшено: ${ITEMS[s.id].name} ×${s.n}`);
        inv.slots[slotIndex] = null;
      }
    },
    onCraft: (id) => {
      const r = RECIPES.find((r) => r.id === id);
      if (
        r &&
        craft(
          inv,
          r,
          mods.craftBonus,
          craftRng,
          learning.knownRecipes,
          craftContext(),
        )
      ) {
        toast(`Создано: ${r.name}`);
        skillXp("crafting", 8);
        stats.crafts++;
        questEvent("craft", { target: r.id });
        audio.play("craft");
      }
    },
    canCraft: (r) => canCraft(inv, r, learning.knownRecipes, craftContext()),
    getCraftContext: craftContext,
    getKnownRecipes: () => learning.knownRecipes,
    getTutorialRecipes: () =>
      isTutorialCraft(quests) ? ["arrows", "knife", "medkit"] : [],
    onClose: () => {
      // закрыл обыск — всплывающие «+N предмет» над контейнером и звук лутания
      if (lootOpen) {
        const items = Object.entries(lootOpen.taken).map(([id, n]) => ({
          id,
          n,
          name: ITEMS[id]?.name || id,
        }));
        if (items.length) {
          lootFloat(comic, lootOpen.c.x, lootOpen.c.y, items);
          audio.play("loot");
        }
        lootOpen = null;
      }
    },
    getSkills: () => skills,
    getMods: () => mods,
    onTrunkTake: (i) => {
      const tr = trunkCar?.trunk;
      const s = tr?.slots[i];
      if (!s) return;
      const left = addItem(inv, s.id, s.n, s);
      s.n = left;
      if (!left) tr.slots[i] = null;
      audio.play("pickup");
    },
    onTrunkPut: (i) => {
      const tr = trunkCar?.trunk;
      const s = inv.slots[i];
      if (!tr || !s) return;
      const left = addItem(tr, s.id, s.n, s);
      inv.slots[i] = left ? { ...s, n: left } : null;
      audio.play("pickup");
    },
    onCampBuy: (i) => {
      if (campTarget && campBuy(campTarget, inv, i)) {
        toast(`Куплено: ${ITEMS[campTarget.stock[i]?.id]?.name || "предмет"}`);
        audio.play("pickup");
      }
    },
    onCampDonate: (id) => {
      if (!campTarget) return;
      const g = campDonate(campTarget, inv, id, 1);
      if (g) toast(`Пожертвовано: +${g} доверия лагерю`);
    },
    onCampDeliver: () => {
      if (campTarget && campDeliver(campTarget, inv)) {
        toast("Поручение выполнено. Доверие и награда получены.");
        audio.play("quest");
      }
    },
    onCampBuild: (i) => {
      if (campTarget && campBuild(campTarget, inv, i)) {
        toast(`Построено: ${campDef(campTarget).upgrades[i].name}`);
        audio.play("craft");
      }
    },
    onCampService: () => {
      if (campTarget && campService(campTarget, combat, survival.day)) {
        toast("Лазарет: перевязка +30 HP.");
        audio.play("bandage");
        say(comic, player.x, player.y, "+HP", "heal", 1.2);
      }
    },
    getBase: () => base,
    onBaseFound: () => {
      if (foundBase(base, city, player)) {
        buildSolidIndex(city);
        toast("База основана в ближайшем доме. Строй и набирай жителей.");
        audio.play("craft");
      } else toast("Нужен газон рядом с обычным жилым домом.");
    },
    onBaseBuild: (i) => {
      if (baseBuild(base, inv, i)) {
        buildSolidIndex(city);
        toast("Построено на базе.");
        audio.play("craft");
      }
    },
    onBaseTake: (i) => {
      const s = base.storage.slots[i];
      if (!s) return;
      const left = addItem(inv, s.id, s.n, s);
      s.n = left;
      if (!left) base.storage.slots[i] = null;
      audio.play("pickup");
    },
    onBasePut: (i) => {
      const s = inv.slots[i];
      if (!s) return;
      const left = addItem(base.storage, s.id, s.n, s);
      inv.slots[i] = left ? { ...s, n: left } : null;
      audio.play("pickup");
    },
    getHome: () => story.home,
    onHomeTake: (i) => {
      const slots = story.home.storage;
      const s = slots[i];
      if (!s) return;
      const left = addItem(inv, s.id, s.n, s);
      s.n = left;
      if (!left) slots[i] = null;
      audio.play("pickup");
    },
    onHomePut: (i) => {
      const s = inv.slots[i];
      if (!s) return;
      const homeInv = {
        slots: story.home.storage,
        size: story.home.storage.length,
      };
      const left = addItem(homeInv, s.id, s.n, s);
      inv.slots[i] = left ? { ...s, n: left } : null;
      audio.play("pickup");
    },
    getJournal: () => ({ quests, story, stats, survival, combat }),
    onTrack: (id) => campaign.track(id),
    onReadDocument: (id) => documentReader.open(id),
    onOpenMap: () => map.open(),
  });

  const doSave = () => {
    const data = saveGame({
      city,
      player,
      combat,
      survival,
      inv,
      loot,
      quests,
      skills,
      equipment,
      learning,
      camps,
      base,
      story,
      stats,
      interactions,
      survivors,
      siege,
      map,
      veh,
      encounters,
      weather,
    });
    platform.saveCloud(data);
    return data;
  };
  const reportGameplay = createGameplayReporter({
    onStart: () => platform.gameplayStart(),
    onStop: () => platform.gameplayStop(),
  });

  // смерть и возрождение с ценой (четверть стаков, сытость снижается)
  let deathShown = false;
  let deathLost = [];
  function doRespawn() {
    applyPenalty(inv, deathLost);
    survival.hunger = Math.min(survival.hunger, 40);
    const home = story.home.unlocked
      ? storyPoint(city, { site: "motel", x: 3, y: 13 })
      : spawn;
    respawn(combat, player, home.x, home.y);
    if (siege.active) campaign.retrySiegeWave();
    hud.hideDeath();
    deathShown = false;
    audio.play("respawn");
    doSave();
  }

  let zoom = 2; // старт в приближенном виде (по playtest пользователя)
  let debugSolids = false;
  const mouse = { x: 0, y: 0, active: false };
  function aimPoint() {
    return aimPointFrom({
      cam,
      player,
      mouse,
      getW: () => W,
      getH: () => H,
      getZoom: () => zoom,
    });
  }
  attachMouse({
    canvas: cv,
    mouse,
    cam,
    player,
    city,
    audio,
    combat,
    ui,
    map,
    campaign,
    documentReader,
    inv,
    comic,
    stats,
    getW: () => W,
    getH: () => H,
    getZoom: () => zoom,
    getMods: () => mods,
    skillXp,
  });

  // слой ввода (этап 89): обработчики живут в core/input.js; изменяемое
  // состояние передаётся геттерами/сеттерами, стабильное — ссылками
  attachInput({
    canvas: cv,
    keys,
    player,
    city,
    combat,
    veh,
    inv,
    loot,
    skills,
    quests,
    base,
    survivors,
    survival,
    ui,
    hud,
    menu,
    map,
    campaign,
    audio,
    settings,
    documentReader,
    comic,
    cam,
    hlLab,
    frameState,
    isLoaded: () => loaded,
    getDialogueUI: () => dialogueUI,
    getZoom: () => zoom,
    setZoom: (v) => (zoom = v),
    getDebugSolids: () => debugSolids,
    setDebugSolids: (v) => (debugSolids = v),
    getSearch: () => search,
    setSearch: (v) => (search = v),
    setTrunkCar: (v) => (trunkCar = v),
    setCampTarget: (v) => (campTarget = v),
    isPaused: () => paused,
    setPaused,
    toast,
    useItem,
    equipWeapon,
    healCompanion,
    doRespawn,
    doSave,
    updateInteractionTarget,
    beginStoryInteraction,
  });

  // меню паузы
  const pauseEl = document.getElementById("pause");
  let paused = false;
  function setPaused(v) {
    paused = v;
    pauseEl.style.display = v ? "flex" : "none";
  }

  // пепел (screen-space)
  const ashP = [];
  const arng = mulberry32(4242);
  for (let i = 0; i < 160; i++)
    ashP.push({
      x: arng() * W,
      y: arng() * H,
      s: 0.6 + arng() * 1.8,
      p: arng() * 7,
      layer: i % 2,
    });

  // отладочный доступ (dev)
  window.__city = {
    city,
    player,
    cam,
    R,
    combat,
    survival,
    inv,
    loot,
    ui,
    teleport: (x, y) => {
      player.x = x;
      player.y = y;
      cam.x = x;
      cam.y = y;
      visibility.update(player);
      if (buildingAtPoint(city, x, y)) ensureAssetGroup("furniture");
      city.stream?.sync(
        x,
        y,
        siege.active && siege.gate
          ? [{ x: siege.gate.x + siege.gate.w / 2, y: siege.gate.y }]
          : [],
      );
    },
    setTod: (v) => (survival.tod = v),
    setHighlight,
    getHighlight: () => highlightVariant,
    skills,
    equipment,
    learning,
    encounters,
    assets: { ensureGroup: ensureAssetGroup, status: assetGroupStatus },
    visibility,
    weather,
    veh,
    gainXp: skillXp,
    give: (id, n = 1) => addItem(inv, id, n),
    combat,
    spawn: (x, y, type) => spawnZombie(city, x, y, type),
    alertNear: (x, y, r) => alertNear(city, x, y, r),
    search: () => search,
    peek: (c) => containerItems(c, mods.lootBonus),
    camps,
    base,
    story,
    quests,
    survivors,
    interactions,
    siege,
    npcs,
    campaign,
    levelFx,
    SPRTEX,
    frameMs: () => loop.getFrameMs(),
    view: () => ({ W, H, zoom }),
    bakeQueueSize: () => R.bakeQueue.size + R.bldQueue.size + R.phQueue.size,
    litQueueSize,
    hasLit: (id) => {
      const b = city.buildings.find((k) => k.id === id);
      return b ? !!buildingLitCanvas(b) : false;
    },
    stats,
    audio,
    hud,
    map,
    menu,
    settings,
    comic,
    say: (text, kind) => say(comic, player.x, player.y, text, kind),
    die: () => {
      combat.playerHp = 0;
      combat.dead = true;
      combat.deadT = 0;
    },
    save: doSave,
  };

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      platform.gameplayStop();
      doSave();
    }
  });

  // контекстная подсказка действия для первой незавершённой цели этапа
  function objectiveHint() {
    return buildObjectiveHint({
      quests,
      player,
      npcs,
      interactions,
      frameState,
    });
  }

  function sideHudText() {
    const q = trackedQuest(quests, ALL_QUESTS);
    if (!q) return storyHud(story);
    const stage = currentStage(quests, q);
    return `◇ ${q.name}: ${(stage?.goals || []).map((g) => goalText(g, questProgress(quests, q.id))).join(" · ")}`;
  }

  dialogueUI = createDialogueUI({
    root: document.getElementById("dlg"),
    getContext: campaign.context,
    onChoice: (choice) => campaign.choose(choice),
    onAdvance: () => campaign.advance(),
  });

  // направление для E — курсор после первого движения мыши; до него — курс персонажа
  // таргетинг живёт в systems/interactions.js (этап 90); ctx собирается на
  // каждый вызов — W/H/zoom/mods изменяемые
  function targetingCtx() {
    return {
      player,
      cam,
      W,
      H,
      zoom,
      mouse,
      city,
      loot,
      mods,
      visibility,
      veh,
      npcs,
      survivors,
      camps,
      interactions,
      frameState,
      campaign,
    };
  }
  function lookVector() {
    return lookVectorFrom(targetingCtx());
  }
  function updateInteractionTarget(nearC) {
    return collectInteractionTarget(targetingCtx(), nearC);
  }

  function beginStoryInteraction(object) {
    if (object.encounterId) {
      openEncounterDialogue();
      return;
    }
    if (["homeStorage", "sleep", "toggleGenerator"].includes(object.action)) {
      campaign.interact(object);
      return;
    }
    search = {
      c: object,
      storyObject: true,
      t: 0,
      dur: ["repair", "build", "loadVehicle"].includes(object.action)
        ? 1.5
        : 0.8,
    };
    say(comic, object.x, object.y, "…", "think", search.dur + 0.4);
  }

  function sleepAtHome() {
    if (survivors.some((s) => s.state === "following") || siege.active) {
      toast("Сейчас нельзя спать: кто-то идёт за тобой или идёт осада.");
      return;
    }
    // сон не пропускает ночные угрозы (этап 97): если окно 21:00 текущего дня
    // ещё не сработало, прогоняем приток/рейд/Матку — просыпаемся к последствиям
    if (survival.lastSiegeDay < survival.day) {
      nightInflux(survival, city, player);
      const n = baseRaid(base, city, survival.day);
      if (n > 0) toast(`Рейд на базу: ${n} зомби!`, true);
      if (survival.pendingBoss) {
        const p = survival.pendingBoss;
        survival.pendingBoss = null;
        spawnZombie(city, p.x, p.y, "boss");
        toast("Матка пришла к больнице. Она зовёт подкрепление...", true);
      }
    }
    const nextDay = survival.tod >= 6;
    if (nextDay) {
      survival.day++;
      campsNewDay(camps, survival.day);
      baseNewDay(base, survival.day);
      campaign.newDay();
    }
    survival.tod = 6;
    survival.hunger = Math.max(10, survival.hunger - 18);
    combat.playerHp = Math.min(combat.playerMaxHp, combat.playerHp + 25);
    restWeather(weather, true);
    toast("Ты проспал до утра. В мотеле слышны голоса.", true);
    doSave();
  }

  function showEpilogue(id) {
    paused = true;
    showEpilogueScreen({
      root: document.getElementById("epilogue"),
      ending: id,
      story,
      survivors,
      onClose: () => {
        paused = false;
        doSave();
      },
    });
  }

  // титульный экран для нового игрока; сейв совместимый — сразу в игру
  if (!loaded && !wantNew && !hasSave()) menu.showTitle(false);

  function mapState() {
    return {
      player,
      questTarget: campaign.target(),
      sideQuestTarget: campaign.target(true),
      camps,
      base,
      zombies: city.zombies,
      visibility,
      companion: activeCompanion(survivors, player),
      car: veh.inCar || veh.lastCar || null,
    };
  }
  function hudState() {
    return buildHudState({
      combat,
      survival,
      weather,
      inv,
      player,
      veh,
      camps,
      survivors,
      sideHudText,
    });
  }
  function renderPayload(aim, night, t) {
    return buildRenderPayload(
      {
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
        getZoom: () => zoom,
        getW: () => W,
        getH: () => H,
        getSearch: () => search,
        getHighlight: () => highlightVariant,
        getDebugSolids: () => debugSolids,
        getShake: () => settings.shake,
      },
      aim,
      night,
      t,
    );
  }

  // игровой цикл (этап 91): tick/frame живут в loop.js; разделяемое
  // изменяемое состояние — через геттеры/сеттеры, остальное — ссылками
  const loop = createLoop({
    audio,
    combat,
    survival,
    player,
    city,
    inv,
    loot,
    skills,
    quests,
    camps,
    base,
    story,
    stats,
    npcs,
    survivors,
    siege,
    equipment,
    visibility,
    weather,
    veh,
    comic,
    barks,
    levelFx,
    cam,
    keys,
    frameState,
    interactions,
    ui,
    hud,
    menu,
    map,
    campaign,
    documentReader,
    objectiveUI,
    settings,
    platform,
    ashP,
    R,
    seed,
    ALL_QUESTS,
    getMods: () => mods,
    setMods: (v) => (mods = v),
    getSearch: () => search,
    setSearch: (v) => (search = v),
    setLootOpen: (v) => (lootOpen = v),
    getDeathShown: () => deathShown,
    setDeathShown: (v) => (deathShown = v),
    getDeathLost: () => deathLost,
    setDeathLost: (v) => (deathLost = v),
    isPaused: () => paused,
    getW: () => W,
    getH: () => H,
    darknessFor,
    say,
    isSimulationPaused,
    isTutorialCraft,
    reportGameplay,
    aimPoint,
    renderWorld,
    renderPayload,
    hudState,
    objectiveState,
    objectiveHint,
    mapState,
    modifiers: combinedModifiers,
    removeItem,
    countItem,
    toast,
    openContainer,
    questEvent,
    skillXp,
    updateVehicle,
    exitCar,
    updatePlayer,
    updateSurvival,
    updateLearning,
    updateWeatherRuntime,
    updateEncounterRuntime,
    campsNewDay,
    baseNewDay,
    spawnZombie,
    baseRaid,
    updateZombies,
    registerInterior,
    nearestContainer,
    containerItems,
    updateInteractionTarget,
    updateLevelUp,
    showLevelUpBanner,
    updateComic,
    updateCombat,
    updateBarks,
    playerInside,
    getInterior,
    groundWindows,
    deathPenalty,
    doSave,
    doRespawn,
    fatal,
  });

  // вступление только для новой игры: монолог Дэна с портретом, мир на паузе;
  // intro=0 — служебный флаг для e2e, где вступление не нужно
  if (!loaded && params.get("intro") !== "0") campaign.talk("gg");

  if (playerInside(city, player)) await ensureAssetGroup("furniture");
  await step(1, "Район проснулся. Удачи!");
  scheduleAssetWarmup();
  loading.done();
  platform.loadingReady();
  requestAnimationFrame(loop.frame);
}

boot().catch(fatal);
