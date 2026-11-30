// Слой ввода (этап 89): клавиатура, колесико оружия, кнопки меню паузы.
// Обработчики перенесены из main.js без изменения поведения; изменяемое
// состояние main доступно через геттеры/сеттеры (часть переменных присваивается
// после регистрации обработчиков или из тика), стабильные объекты и функции
// передаются один раз при подключении.
import {
  nearestCar,
  enterCar,
  exitCar,
  refuelCar,
  repairCar,
  fuelText,
  openTrunk,
} from "../systems/vehicles.js";
import { countItem, removeItem } from "../systems/inventory.js";
import { alertNear } from "../systems/actors.js";
import { darknessFor } from "../systems/survival.js";
import { followingSurvivor, toggleSurvivor } from "../systems/survivors.js";
import { foundBase } from "../systems/base.js";
import { nearestContainer } from "../systems/loot.js";
import {
  getInterior,
  buildingAtPoint,
  windowCrossingTarget,
} from "../world/interiors.js";
import { buildSolidIndex } from "../world/cityGen.js";
import { mainQuest } from "../systems/quests.js";
import { ALL_QUESTS } from "../data/quests.js";
import { say } from "../ui/comic.js";
import { saveSettings } from "../persistence/settings.js";

// колесико оружия: циклический перебор только имеющегося (чистая функция)
export function nextWeaponIndex(owned, current, direction) {
  return current < 0
    ? direction > 0
      ? 0
      : owned.length - 1
    : (current + direction + owned.length) % owned.length;
}

export function attachInput(deps) {
  const {
    canvas,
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
    isLoaded,
    getDialogueUI,
    getZoom,
    setZoom,
    getDebugSolids,
    setDebugSolids,
    getSearch,
    setSearch,
    setTrunkCar,
    setCampTarget,
    isPaused,
    setPaused,
    getMeleeStyle,
    setMeleeStyle,
    toast,
    useItem,
    equipWeapon,
    doRespawn,
    doSave,
    updateInteractionTarget,
    beginStoryInteraction,
  } = deps;

  addEventListener("keydown", (e) => {
    keys[e.code] = true;
    audio.unlock();
    // отладка доступна всегда
    if (e.code === "F3") {
      e.preventDefault();
      settings.debug = !settings.debug;
      saveSettings(settings, localStorage);
      hud.setDebug(settings.debug);
      return;
    }
    if (documentReader.isOpen()) {
      e.preventDefault();
      keys[e.code] = false;
      if (["KeyE", "Escape"].includes(e.code)) documentReader.close();
      return;
    }
    // экран смерти: только возрождение
    if (hud.isDeathOpen()) {
      if (e.code === "KeyR") doRespawn();
      return;
    }
    // меню/настройки: Esc закрывает верхний слой
    if (menu.isOpen()) {
      if (e.code === "Escape") {
        if (menu.confirmVisible()) menu.hideConfirm();
        else if (menu.settingsVisible()) menu.hideSettings();
        else if (menu.titleVisible() && isLoaded()) menu.hideTitle();
      }
      return;
    }
    // большая карта: M/Esc закрыть, остальные клавиши не проходят
    if (map.isOpen()) {
      if (e.code === "KeyM" || e.code === "Escape") map.close();
      return;
    }
    if (campaign.dialogue.conversation) {
      if (["KeyE", "Space", "Enter"].includes(e.code)) {
        e.preventDefault();
        campaign.advance();
        audio.play("uiClick");
      } else if (["Digit1", "Digit2", "Digit3"].includes(e.code)) {
        e.preventDefault();
        getDialogueUI()?.chooseByNumber(Number(e.code.slice(-1)) - 1);
      } else if (e.code === "Escape") campaign.close();
      return;
    }
    if (e.code === "KeyR" && !combat.dead && !veh.inCar) {
      player.crouched = !player.crouched;
      audio.play("uiClick");
    }
    if (e.code === "KeyG" && !combat.dead) {
      const active = followingSurvivor(survivors);
      const waiting = survivors
        .filter(
          (s) =>
            s.state === "waiting" &&
            !s.hidden &&
            Math.hypot(s.x - player.x, s.y - player.y) < 4,
        )
        .sort(
          (a, b) =>
            Math.hypot(a.x - player.x, a.y - player.y) -
            Math.hypot(b.x - player.x, b.y - player.y),
        )[0];
      const companion = active || waiting;
      if (companion) {
        const mode = toggleSurvivor(companion);
        toast(
          mode === "following"
            ? `${companion.name} идёт за тобой.`
            : `${companion.name} ждёт на месте.`,
        );
      } else toast("Нет спутника, который мог бы ответить.");
      return;
    }
    if (e.code === "KeyN")
      survival.tod = darknessFor(survival.tod) > 0.4 ? 7 : 20.9;
    if (e.code === "KeyZ") setZoom(getZoom() === 1 ? 2 : 1);
    if (e.code === "KeyR" && combat.dead) doRespawn();
    if (e.code === "KeyQ") useItem("can");
    if (e.code === "KeyH") useItem("meds");
    if (e.code === "F6") {
      hlLab.toggle();
      e.preventDefault();
    }
    if (e.code === "F8") {
      setDebugSolids(!getDebugSolids());
      e.preventDefault();
    }
    if (e.code === "F7") {
      const s = setMeleeStyle(getMeleeStyle() === "weapon" ? "arc" : "weapon");
      toast(
        `Анимация удара: ${s === "weapon" ? "оружие в руке + след" : "дуга-индикатор"}`,
      );
      e.preventDefault();
    }
    if (e.code === "Digit1") equipWeapon("bow");
    if (e.code === "Digit2") equipWeapon("bat");
    if (e.code === "Digit3") equipWeapon("knife");
    if (e.code === "Digit4") equipWeapon("molotov");
    if (e.code === "KeyM") {
      if (ui.isOpen()) ui.close();
      map.open();
      audio.play("uiOpen");
      return;
    }
    if (e.code === "KeyJ") {
      if (ui.isOpen()) ui.close();
      else {
        ui.openJournal();
        audio.play("uiOpen");
      }
      return;
    }
    // лестница вниз
    if (e.code === "KeyX" && !combat.dead) {
      const ib = frameState.insideB;
      if (ib && player.level > 0) {
        const it = getInterior(city, ib);
        if (it.stairs) {
          const sx = ib.x + it.stairs.x + it.stairs.w / 2,
            sy = ib.y + it.stairs.y + it.stairs.h / 2;
          if (Math.hypot(player.x - sx, player.y - sy) < 2.2) {
            player.level--;
            toast(`Спустился на этаж ${player.level + 1}`);
          }
        }
      }
    }
    // разбить окно
    if (e.code === "KeyB" && !combat.dead) {
      const w = frameState.windowNear;
      if (w && !w.broken) {
        const set = city.brokenWindows.get(w.bid) || new Set();
        set.add(w.key);
        city.brokenWindows.set(w.bid, set);
        toast("Окно разбито. Шум слышен далеко...");
        audio.play("glass");
        audio.play("growl");
        alertNear(city, player.x, player.y, 12, 8);
      }
    }
    // заправка
    if (e.code === "KeyF") {
      const car = veh.inCar || nearestCar(city, player.x, player.y);
      if (car && !car.wreck) {
        const lit = refuelCar(
          car,
          (id) => countItem(inv, id),
          (id, n) => removeItem(inv, id, n),
        );
        toast(
          lit > 0
            ? `Заправлено: +${lit} л (${fuelText(car)})`
            : "Нет бензина или бак полон",
        );
        if (lit > 0) audio.play("refuel");
      }
    }
    // ремонт машины деталью (Y): чинит остов и повреждённые
    if (e.code === "KeyY") {
      const car = veh.inCar || nearestCar(city, player.x, player.y, 3);
      if (!car) toast("Рядом нет машины");
      else if (
        repairCar(
          car,
          (id) => countItem(inv, id),
          (id, n) => removeItem(inv, id, n),
        )
      ) {
        toast("Машина починена: +40 ресурса.");
        audio.play("craft");
      } else toast("Нужна деталь, или машина исправна");
    }
    if (e.code === "KeyT" && !combat.dead) {
      if (ui.isOpen()) ui.close();
      else {
        const car = veh.inCar || nearestCar(city, player.x, player.y, 3);
        if (!car) toast("Рядом нет машины");
        else if (!openTrunk(car)) toast("У остова нет багажника");
        else {
          setTrunkCar(car);
          ui.openTrunk(car);
          audio.play("uiOpen");
        }
      }
    }
    if (e.code === "KeyC") {
      if (ui.isOpen()) ui.close();
      else {
        ui.openCraft();
        audio.play("uiOpen");
      }
    }
    if (e.code === "KeyP") {
      if (ui.isOpen()) ui.close();
      else {
        ui.openCharacter();
        audio.play("uiOpen");
      }
    }
    if (e.code === "KeyV" && !combat.dead) {
      if (ui.isOpen()) ui.close();
      else if (!base.founded) {
        if (foundBase(base, city, player)) {
          buildSolidIndex(city);
          toast("База основана в ближайшем доме. Строй и набирай жителей.");
          audio.play("craft");
        } else toast("Нужен газон рядом с обычным жилым домом.");
      } else {
        ui.openBase();
        audio.play("uiOpen");
      }
    }
    if (e.code === "KeyI") {
      e.preventDefault();
      if (ui.isOpen()) ui.close();
      else {
        ui.openInventory();
        audio.play("uiOpen");
      }
    }
    // TAB — единая панель с вкладками (помнит последнюю)
    if (e.code === "Tab") {
      e.preventDefault();
      if (ui.isOpen()) ui.close();
      else {
        ui.openTabLast();
        audio.play("uiOpen");
      }
    }
    // быстрый лут в открытом окне: Space — взять всё
    if (e.code === "Space" && ui.isLoot()) {
      e.preventDefault();
      ui.quickAll();
      return;
    }
    if (e.code === "KeyE") {
      if (e.repeat || getSearch()) return;
      // быстрый лут: E — взять верхнюю вещь
      if (ui.isLoot()) {
        ui.quickTake();
        return;
      }
      if (ui.isOpen()) {
        ui.close();
        audio.play("uiClose");
      } else if (!combat.dead) {
        const nearC = nearestContainer(
          loot,
          player.x,
          player.y,
          1.6,
          frameState.insideB,
        );
        const target = updateInteractionTarget(nearC);
        if (target?.kind === "stairs") {
          const ib = target.value.building;
          if (player.level < ib.floors - 1) {
            player.level++;
            toast(`Поднялся на этаж ${player.level + 1}`);
          } else toast("Выше некуда");
        } else if (target?.kind === "object") {
          beginStoryInteraction(target.value);
        } else if (target?.kind === "npc") {
          combat.bowDrawing = false;
          combat.bowCharge = 0;
          campaign.talk(target.value.id);
          audio.play("uiClick");
        } else if (target?.kind === "survivor") {
          const s = target.value;
          if (
            s.id === "nina" &&
            mainQuest(quests, ALL_QUESTS)?.id === "m02" &&
            !(quests.stages.m02 || 0)
          ) {
            combat.bowDrawing = false;
            combat.bowCharge = 0;
            campaign.talk("nina");
          } else {
            const mode = toggleSurvivor(s);
            toast(
              mode === "following"
                ? `${s.name} следует за тобой.`
                : `${s.name} ждёт на месте.`,
            );
          }
        } else if (target?.kind === "loot") {
          const c = target.value;
          const s = {
            c,
            t: 0,
            dur: Math.max(0.5, 1.5 - 0.06 * skills.skills.scavenging.level),
          };
          setSearch(s);
          say(comic, c.x, c.y, "…", "think", s.dur + 0.4);
        } else if (target?.kind === "window") {
          const window = target.value;
          const inside =
            buildingAtPoint(city, player.x, player.y)?.id === window.bid;
          const point = windowCrossingTarget(city, window, inside);
          if (point) {
            player.x = point.x;
            player.y = point.y;
            cam.x = point.x;
            cam.y = point.y;
            toast(inside ? "Вылез наружу." : "Забрался внутрь.");
            audio.play("door");
          } else toast("Нет свободного места для перехода.");
        } else if (target?.kind === "car") {
          const car = target.value;
          if (!car.wreck) {
            enterCar(veh, car, player);
            audio.play("door");
            audio.engineStart();
          } else toast("Машина разбита");
        } else if (target?.kind === "camp") {
          setCampTarget(target.value);
          ui.openCamp(target.value);
          audio.play("uiOpen");
        } else if (veh.inCar) {
          exitCar(city, veh, player);
          audio.engineStop();
          audio.play("door");
        }
      }
    }
    if (e.code === "Escape") {
      if (ui.isOpen()) {
        if (!ui.closeSlotActions()) {
          ui.close();
          audio.play("uiClose");
        }
      } else if (!campaign.close()) {
      } else setPaused(!isPaused());
    }
  });

  canvas.addEventListener(
    "wheel",
    (e) => {
      if (
        combat.dead ||
        veh.inCar ||
        isPaused() ||
        ui.isOpen() ||
        map.isOpen() ||
        campaign.dialogue.conversation ||
        documentReader.isOpen()
      )
        return;
      e.preventDefault();
      const owned = ["bow", "bat", "knife", "molotov"].filter(
        (id) => id === "bow" || countItem(inv, id) > 0,
      );
      if (!owned.length) return;
      const current = owned.indexOf(player.weapon);
      const direction = e.deltaY > 0 ? 1 : -1;
      equipWeapon(owned[nextWeaponIndex(owned, current, direction)]);
    },
    { passive: false },
  );
  document
    .getElementById("pContinue")
    .addEventListener("click", () => setPaused(false));
  document.getElementById("pSave").addEventListener("click", () => {
    doSave();
    toast("Сохранено");
    setPaused(false);
  });
  document.getElementById("pJournal").addEventListener("click", () => {
    setPaused(false);
    ui.openJournal();
  });
  document.getElementById("pMap").addEventListener("click", () => {
    setPaused(false);
    map.open();
  });
  document.getElementById("pSettings").addEventListener("click", () => {
    menu.showSettings();
  });
  document.getElementById("pMenu").addEventListener("click", () => {
    setPaused(false);
    menu.showTitle(true);
  });
  const pZoom = document.getElementById("pZoom");
  pZoom.textContent = "Зум: ×" + getZoom();
  pZoom.addEventListener("click", () => {
    setZoom(getZoom() === 1 ? 2 : 1);
    pZoom.textContent = "Зум: ×" + getZoom();
  });
  document.getElementById("pNew").addEventListener("click", () => {
    menu.askNewGame();
  });
  addEventListener("keyup", (e) => (keys[e.code] = false));
}
