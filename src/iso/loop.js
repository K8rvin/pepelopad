import { ensureHeldWeapon } from "./systems/weaponOwnership.js";

// Игровой цикл (этап 91): tick/frame перенесены из main.js без изменения
// поведения. Состояние, принадлежащее только циклу (таймеры, EMA fps/ms,
// флаги ночи/погони, автосейв), живёт здесь; разделяемое изменяемое состояние
// main (mods/search/lootOpen/deathShown/deathLost/paused/W/H) доступно через
// геттеры/сеттеры. Стабильные объекты и функции передаются один раз.
export function createLoop(deps) {
  const {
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
    // разделяемое изменяемое состояние
    getMods,
    setMods,
    getSearch,
    setSearch,
    setLootOpen,
    getDeathShown,
    setDeathShown,
    getDeathLost,
    setDeathLost,
    isPaused,
    getW,
    getH,
    // функции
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
    modifiers,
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
  } = deps;

  // состояние цикла
  let lastT = performance.now();
  let fpsE = 60,
    msE = 16,
    msLast = 0;
  let prevNight = null;
  let prevNightSay = null;
  let hungerSayT = 0;
  let alertSayT = 0;
  let wasChased = false;
  let saveT = 15;
  let streamT = 0;
  let visibilityT = 0;

  function tick(t) {
    const dt = Math.min(0.05, (t - lastT) / 1000);
    lastT = t;
    const dark = darknessFor(survival.tod);
    const night = dark > 0.4;
    // эмбиент переключается на границе дня/ночи (после разблокировки звука)
    if (audio.ready && night !== prevNight) {
      prevNight = night;
      audio.ambience(night ? "night" : "day");
    }
    if (night !== prevNightSay) {
      prevNightSay = night;
      if (night && !combat.dead)
        say(comic, player.x, player.y, "Тихо…", "think", 2.2);
    }
    const simulationPaused = isSimulationPaused({
      paused: isPaused(),
      menuOpen: menu.isOpen(),
      dialogueOpen: !!campaign.dialogue.conversation,
      tutorialModal: isTutorialCraft(quests) && ui.isOpen(),
      documentOpen: documentReader.isOpen(),
    });
    reportGameplay(simulationPaused);
    if (ensureHeldWeapon(player, inv))
      toast("Оружие отсутствует. В руках кулаки.");
    if (simulationPaused) {
      const aim0 = aimPoint();
      renderWorld(renderPayload(aim0, night, t));
      hud.update(hudState());
      objectiveUI.update(objectiveState(quests, ALL_QUESTS, objectiveHint()));
      map.update(dt, mapState());
      return;
    }
    const t0 = performance.now();
    updateWeatherRuntime(dt);
    setMods(modifiers(skills));
    const mods = getMods();
    if (player.torch) {
      player.torchT = (player.torchT ?? 120) - dt;
      if (player.torchT <= 0) {
        removeItem(inv, "torch", 1);
        if (countItem(inv, "torch") > 0) player.torchT = 120;
        else {
          player.torch = false;
          toast("Факел догорел.");
        }
      }
    }
    combat.playerMaxHp = mods.maxHp;
    if (combat.playerHp > combat.playerMaxHp)
      combat.playerHp = combat.playerMaxHp;
    const searching = getSearch();
    if (searching) {
      const moving = keys.KeyW || keys.KeyA || keys.KeyS || keys.KeyD;
      if (moving || combat.dead || combat.hurtFlash > 0) setSearch(null);
      else {
        searching.t += dt;
        if (searching.t >= searching.dur) {
          const c = searching.c;
          setSearch(null);
          if (searching.storyObject) {
            campaign.interact(c);
            audio.play(
              c.action === "repair" || c.action === "build"
                ? "craft"
                : "uiOpen",
            );
          } else {
            openContainer(loot, c, mods.lootBonus);
            questEvent("search", { target: c.id });
            skillXp("scavenging", 6);
            setLootOpen({ c, taken: {} });
            ui.openLoot(c);
            audio.play("uiOpen");
          }
        }
      }
    }
    updateLearning(dt);
    const canMove =
      !ui.isOpen() &&
      !campaign.dialogue.conversation &&
      !getSearch() &&
      !map.isOpen() &&
      !combat.dead;
    if (canMove) {
      if (veh.inCar)
        updateVehicle(
          city,
          veh.inCar,
          keys,
          player,
          combat,
          dt,
          mods,
          (m) => {
            skillXp("driving", m / 100);
            stats.distance += m;
          },
          () => exitCar(city, veh, player),
        );
      else
        updatePlayer(city, player, keys, dt, mods, (m, run) => {
          skillXp("athletics", (m * (run ? 1.5 : 1)) / 40);
          stats.distance += m;
        });
    } else keys.KeyW = keys.KeyA = keys.KeyS = keys.KeyD = false;
    if (veh.inCar) audio.engineUpdate(Math.abs(veh.inCar.v) / 22);
    const dayBefore = survival.day;
    updateSurvival(survival, combat, player, city, inv, dt, mods);
    if (survival.day > dayBefore) {
      skillXp("survival", 20);
      campsNewDay(camps, survival.day);
      baseNewDay(base, survival.day);
      campaign.newDay();
      platform.submitScores({ day: survival.day, kills: combat.kills });
    }
    if (survival.tod >= 21 && survival.tod < 21.1) {
      const n = baseRaid(base, city, survival.day);
      if (n > 0) {
        toast(`Рейд на базу: ${n} зомби!`, true);
        audio.play("raid");
      }
    }
    if (survival.pendingBoss) {
      const p = survival.pendingBoss;
      survival.pendingBoss = null;
      spawnZombie(city, p.x, p.y, "boss");
      toast("Матка пришла к больнице. Она зовёт подкрепление...", true);
      audio.play("boss");
    }
    campaign.update(dt, veh.inCar);
    updateEncounterRuntime(dt);
    visibilityT -= dt;
    if (visibilityT <= 0) {
      visibilityT = 0.2;
      visibility.update(player);
    }
    if (city.stream) {
      streamT -= dt;
      if (streamT <= 0) {
        streamT = 0.25;
        city.stream.sync(
          player.x,
          player.y,
          siege.active && siege.gate
            ? [{ x: siege.gate.x + siege.gate.w / 2, y: siege.gate.y }]
            : [],
        );
      }
    }
    updateZombies(
      city,
      city.zombies,
      player,
      dt,
      night ? 1.35 : 1,
      !!veh.inCar,
      survivors,
      npcs,
    );
    if (frameState.insideB && !loot.interior.has(frameState.insideB.id))
      registerInterior(
        loot,
        frameState.insideB,
        getInterior(city, frameState.insideB),
      );
    const nearC = nearestContainer(
      loot,
      player.x,
      player.y,
      1.6,
      frameState.insideB,
    );
    const nearItems = nearC
      ? loot.opened.has(nearC.id)
        ? loot.opened.get(nearC.id)
        : containerItems(nearC, mods.lootBonus)
      : null;
    loot.nearest = nearC && nearItems.some((s) => s) ? nearC : null;
    updateInteractionTarget(nearC);
    const luStarted = updateLevelUp(levelFx, dt);
    if (luStarted) {
      showLevelUpBanner(luStarted);
      audio.play("levelup");
    }
    updateComic(comic, dt);
    // комикс-подсказки состояний: голод и тревога погони (с кулдауном)
    hungerSayT -= dt;
    alertSayT -= dt;
    if (survival.hunger < 25 && !combat.dead && hungerSayT <= 0) {
      say(comic, player.x, player.y, "Хочу есть…", "think", 2);
      hungerSayT = 8;
    }
    const chased = city.zombies.some(
      (z) =>
        !z.dead &&
        z.alertT > 0 &&
        (z.floor || 0) === (player.floor || 0) &&
        Math.hypot(z.x - player.x, z.y - player.y) < 12,
    );
    if (chased && !wasChased && alertSayT <= 0 && !combat.dead) {
      say(comic, player.x, player.y, "Они идут!", "alert", 1.6);
      audio.play("growl");
      alertSayT = 8;
    }
    wasChased = chased;
    const aim = aimPoint();
    updateCombat(
      combat,
      city,
      player,
      aim,
      dt,
      t / 1000,
      !!veh.inCar || player.floor > 0,
      mods,
      survivors,
      npcs,
      equipment,
    );
    updateBarks(
      barks,
      comic,
      { zombies: city.zombies, npcs, survivors, player },
      dt,
    );
    frameState.insideB = playerInside(city, player);
    frameState.stairsNear = false;
    frameState.windowNear = null;
    if (player.floor === 0) {
      const bcx = Math.floor(player.x / 16),
        bcy = Math.floor(player.y / 16);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const cell = city.buildingGrid?.get(bcx + dx + "," + (bcy + dy));
          if (!cell) continue;
          for (const b of cell) {
            if (!b.floors) continue;
            const broken = city.brokenWindows.get(b.id);
            for (const w of groundWindows(b)) {
              const key = w.face + ":" + w.u;
              if (Math.hypot(player.x - w.x, player.y - w.y) < 1.5) {
                frameState.windowNear = {
                  bid: b.id,
                  key,
                  face: w.face,
                  x: w.x,
                  y: w.y,
                  broken: !!broken?.has(key),
                };
              }
            }
          }
        }
    }
    if (frameState.insideB) {
      const ib = frameState.insideB,
        it = getInterior(city, ib);
      if (it.stairs) {
        const sx = ib.x + it.stairs.x + it.stairs.w / 2,
          sy = ib.y + it.stairs.y + it.stairs.h / 2;
        frameState.stairsNear = Math.hypot(player.x - sx, player.y - sy) < 2.2;
      }
    }
    cam.x += (player.x - cam.x) * Math.min(1, dt * 6);
    cam.y += (player.y - cam.y) * Math.min(1, dt * 6);
    renderWorld(renderPayload(aim, night, t));
    for (const a of ashP) {
      a.x -= (3 + a.layer * 5) * dt * (1 + 0.3 * Math.sin(t / 900 + a.p));
      a.y += (9 + a.layer * 7) * dt;
      if (a.y > getH() + 4 || a.x < -4) {
        a.x = Math.random() * (getW() + 40);
        a.y = -4;
      }
    }
    // экран смерти
    if (combat.dead && !getDeathShown()) {
      setDeathShown(true);
      stats.deaths++;
      platform.submitScores({ day: survival.day, kills: combat.kills });
      setDeathLost(deathPenalty(inv.slots));
      audio.play("death");
      audio.engineStop();
      hud.showDeath({
        day: survival.day,
        kills: combat.kills,
        distance: stats.distance,
        arrowsFired: stats.arrowsFired,
        itemsLooted: stats.itemsLooted,
        deaths: stats.deaths,
        lost: getDeathLost(),
        home: story.home.unlocked,
        onRespawn: doRespawn,
      });
    }
    const ms = performance.now() - t0;
    msLast = ms;
    msE += (ms - msE) * 0.06;
    fpsE += (1 / Math.max(dt, 1e-4) - fpsE) * 0.06;
    saveT -= dt;
    if (saveT <= 0 && !combat.dead) {
      saveT = 15;
      doSave();
    }
    hud.update(hudState());
    objectiveUI.update(objectiveState(quests, ALL_QUESTS, objectiveHint()));
    map.update(dt, mapState());
    if (settings.debug)
      hud.updateDebug({
        fps: fpsE,
        ms: msE,
        draws: R.drawCalls,
        chunks: R.chunkCache.size,
        seed,
        size: city.SIZE,
        buildings: city.buildings.length,
        zombies: city.zombies.length,
      });
  }

  function frame(t) {
    try {
      tick(t);
    } catch (err) {
      fatal(err);
      return;
    }
    requestAnimationFrame(frame);
  }

  return { frame, getFrameMs: () => msLast };
}
