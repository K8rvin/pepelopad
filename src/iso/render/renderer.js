// Основной проход: земля-чанки → высокий слой (z-сортировка по max(x+y)) →
// ночное освещение → пепел → виньетка. Рендер только читает состояние.
import { w2s, mkCanvas, PAL } from "../core/geo.js";
import { CH, getChunk, bakeChunk, evictIfNeeded } from "./chunks.js";
import {
  buildingSprite,
  hasBuildingSprite,
  drainLitQueue,
} from "./buildings.js";
import { renderNight } from "./lighting.js";
import { SPRTEX, MATKA_WALK_FRAMES } from "./assets.js";
import { reconcileStreetDepths } from "./streetDepth.js";
import { GAITS } from "./gait.js";
import { drawMeleeSwing, PLAYER_ATTACK_FRAMES } from "./melee.js";
import { drawDoorLeaf } from "./door.js";
import { getGlowSprite } from "./glow.js";
import { drawArrowSprite } from "./arrows.js";
import { drawFuelPump, drawGasCanopy, drawGasPillar } from "./gasStation.js";
import {
  drawThrowable,
  drawFirePatch,
  drawBurningActor,
  drawThrowAim,
} from "./throwables.js";
import {
  getInterior,
  wallWithGaps,
  buildingAtPoint,
} from "../world/interiors.js";
import { carDims, carCenter, tileAt } from "../world/cityGen.js";
import { T_ASPHALT, T_SIDEWALK } from "./tiles.js";
import { CAR_SHAPES } from "../data/carShapes.js";
import { FURNITURE } from "../data/furniture.js";
import { ZTYPES } from "../data/zombies.js";
import { MELEE_SWING_TIME } from "../data/weapons.js";
import { campDef } from "../systems/camps.js";
import { containerHasLoot } from "../systems/loot.js";
import { FLIGHT_H } from "../systems/combat.js";
import { noiseProfile } from "../systems/stealth.js";
import { queryBuildings, queryObjects } from "../world/staticIndex.js";
import { drawEquipment } from "./equipment.js";
import { VISIBILITY_CELL, VISIBILITY_RANGE } from "../world/visibility.js";

const RENDER_STATIC_TYPES = [
  "trees",
  "containers",
  "tires",
  "barrels",
  "bushes",
  "stumps",
  "branches",
  "busStops",
  "mailboxes",
  "shoppingCarts",
  "roadSigns",
  "electricCabinets",
  "barriers",
  "trashPiles",
  "billboards",
  "lamps",
  "benches",
];

export function createRenderer() {
  return {
    chunkCache: new Map(),
    drawCalls: 0,
    interiorSkipped: 0,
    vignette: null,
    bFade: new Map(), // buildingId → текущая альфа фейда (состояние рендера, не игры)
    bakeQueue: new Set(), // ключи чанков, ждущих полной запечки по бюджету
    phQueue: new Set(), // ключи чанков, ждущих lite-запечки placeholder'а
    phCache: new Map(), // lite-placeholder'ы (дешёвая земля без текстур/теней)
    glowCache: new Map(), // Image → размеры → предрасчитанное свечение
    bldQueue: new Map(), // buildingId → здание, ждущее запечки фасада
    gait: "standstep", // вариант походки по умолчанию (G, решение пользователя 21.11.2026)
  };
}

// дешёвая «коробка» здания на время бюджетной запечки фасада: стены + крыша
function drawBuildingMassing(ctx, b, toX, toY, alpha) {
  const H = b.floors * 3;
  const c = [
    [b.x, b.y],
    [b.x + b.w, b.y],
    [b.x + b.w, b.y + b.h],
    [b.x, b.y + b.h],
  ].map(([x, y]) => ({ g: w2s(x, y), t: w2s(x, y, H) }));
  const quad = (i, j, col) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(toX(c[i].g.x), toY(c[i].g.y));
    ctx.lineTo(toX(c[j].g.x), toY(c[j].g.y));
    ctx.lineTo(toX(c[j].t.x), toY(c[j].t.y));
    ctx.lineTo(toX(c[i].t.x), toY(c[i].t.y));
    ctx.closePath();
    ctx.fill();
  };
  ctx.globalAlpha = alpha;
  quad(3, 2, "#8a8378"); // южная стена
  quad(2, 1, "#767065"); // восточная стена
  ctx.fillStyle = "#7c786e";
  ctx.beginPath();
  ctx.moveTo(toX(c[0].t.x), toY(c[0].t.y));
  for (let i = 1; i < 4; i++) ctx.lineTo(toX(c[i].t.x), toY(c[i].t.y));
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
}

// здание перекрывает игрока на экране: игрок севернее/западнее юго-восточного
// угла (иначе актёр рисуется поверх) и его силуэт попадает в bbox спрайта.
// Чистая функция в экранных координатах w2s (без cam/zoom — они общие).
export function occludesPlayer(b, px, py) {
  if (px > b.x + b.w - 0.2 || py > b.y + b.h - 0.2) return false;
  const sx = (px - py) * 32,
    sy = (px + py) * 16;
  const sx0 = (b.x - b.y - b.h) * 32,
    sx1 = (b.x + b.w - b.y) * 32;
  const sy0 = (b.x + b.y) * 16 - b.floors * 96 - 20,
    sy1 = (b.x + b.w + b.y + b.h) * 16;
  return sx > sx0 && sx < sx1 && sy - 60 < sy1 && sy > sy0;
}

export function bakeVignette(W, H) {
  const c = mkCanvas(W, H);
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(
    W / 2,
    H / 2,
    H * 0.42,
    W / 2,
    H / 2,
    H * 0.78,
  );
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(1, "rgba(108,106,98,1)");
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  return c;
}

// Земляной проход (этап 93): чанки с бюджетом запечки, кровь и обломки.
// Плоский слой до высокого; вынесено из renderWorld без изменения поведения.
function drawGroundPass({
  ctx,
  R,
  city,
  groundSet,
  cam,
  camS,
  zoom,
  W,
  H,
  combat,
  toX,
  toY,
  renderStart,
  cameraJump,
}) {
  // земля-чанки: сначала отсев по видимости, потом bake
  const nCh = Math.ceil(city.SIZE / CH);
  const cw = (CH * 64 + 4) * zoom,
    chh = (CH * 32 + 4) * zoom;
  const camCx = Math.floor(cam.x / CH),
    camCy = Math.floor(cam.y / CH);
  // упреждающая очередь вокруг камеры: при ходьбе чанки запекаются до входа
  // в кадр, плоские ромбы остаются только для резких телепортов
  for (let cy = camCy - 4; cy <= camCy + 4; cy++)
    for (let cx = camCx - 4; cx <= camCx + 4; cx++) {
      const k = cx + "," + cy;
      if (R.chunkCache.has(k)) continue;
      if (R.phCache.has(k)) R.bakeQueue.add(k);
      else R.phQueue.add(k);
    }
  for (let cy = -2; cy < nCh + 2; cy++)
    for (let cx = -2; cx < nCh + 2; cx++) {
      const sx = (cx - cy - 1) * 256 - 2,
        sy = (cx + cy) * 128 - 2;
      const dx = (sx - camS.x) * zoom + W / 2,
        dy = (sy - camS.y) * zoom + H / 2;
      if (dx > W || dy > H || dx + cw < 0 || dy + chh < 0) continue;
      const k = cx + "," + cy;
      const ch = R.chunkCache.get(k);
      if (ch) {
        ctx.drawImage(ch.canvas, dx, dy, cw, chh);
        R.drawCalls++;
        continue;
      }
      // под камерой — полная запечка сразу; периферия — lite-placeholder и
      // очередь полной запечки с бюджетом кадра: телепорт не фризит на
      // синхронной запечке десятков чанков
      const ph = R.phCache.get(k);
      if (ph) {
        ctx.drawImage(ph.canvas, dx, dy, cw, chh);
        R.bakeQueue.add(k);
      } else {
        // плоский ромб (1 путь) до lite-запечки; lite и полная — в очередях
        R.phQueue.add(k);
        const t = tileAt(city, cx * CH + 4, cy * CH + 4);
        ctx.fillStyle =
          t === T_ASPHALT
            ? PAL.asphalt
            : t === T_SIDEWALK
              ? PAL.concrete
              : PAL.grass;
        const ax = cx * CH,
          ay = cy * CH;
        const q = [
          [ax, ay],
          [ax + CH, ay],
          [ax + CH, ay + CH],
          [ax, ay + CH],
        ].map(([x, y]) => w2s(x, y));
        ctx.beginPath();
        ctx.moveTo(toX(q[0].x), toY(q[0].y));
        for (let i = 1; i < 4; i++) ctx.lineTo(toX(q[i].x), toY(q[i].y));
        ctx.closePath();
        ctx.fill();
      }
      R.drawCalls++;
    }
  // В кадр скачка камеры только placeholder'ы; запечка начинается со следующего.
  const bakeT0 = performance.now();
  const bakeOver = () =>
    cameraJump || bakeT0 - renderStart > 8 || performance.now() - bakeT0 > 6;
  for (const [id, b] of [...R.bldQueue]) {
    if (bakeOver()) break;
    buildingSprite(b);
    R.bldQueue.delete(id);
  }
  drainLitQueue(bakeOver);
  for (const k of [...R.phQueue]) {
    if (bakeOver()) break;
    const [qx, qy] = k.split(",").map(Number);
    if (Math.abs(qx - camCx) > 6 || Math.abs(qy - camCy) > 6) {
      R.phQueue.delete(k);
      continue;
    }
    const ph = bakeChunk(city, groundSet, qx, qy, true);
    if (R.phCache.size > 900) R.phCache.clear();
    R.phCache.set(k, ph);
    R.phQueue.delete(k);
    R.bakeQueue.add(k);
  }
  if (R.bakeQueue.size && !R.phQueue.size && !R.bldQueue.size) {
    for (const k of [...R.bakeQueue]) {
      const [qx, qy] = k.split(",").map(Number);
      if (Math.abs(qx - camCx) > 6 || Math.abs(qy - camCy) > 6)
        R.bakeQueue.delete(k);
    }
    const keys = [...R.bakeQueue]
      .map((k) => k.split(",").map(Number))
      .sort(
        (a, b) =>
          Math.hypot(a[0] - camCx, a[1] - camCy) -
          Math.hypot(b[0] - camCx, b[1] - camCy),
      );
    for (const [qx, qy] of keys) {
      if (bakeOver()) break;
      getChunk(city, groundSet, R.chunkCache, qx, qy);
      R.bakeQueue.delete(qx + "," + qy);
      break;
    }
  }
  evictIfNeeded(R.chunkCache, camS.x, camS.y);

  // кровь на земле (плоская, до высокого слоя)
  if (combat)
    for (const b of combat.blood) {
      const p = w2s(b.x, b.y);
      const dx = toX(p.x),
        dy = toY(p.y);
      if (dx < -60 || dx > W + 60 || dy < -60 || dy > H + 60) continue;
      ctx.fillStyle = `rgba(109,43,37,${0.55 * Math.max(0, 1 - b.t / 60)})`;
      ctx.beginPath();
      ctx.ellipse(dx, dy, b.r * 32 * zoom, b.r * 16 * zoom, 0, 0, 7);
      ctx.fill();
      R.drawCalls++;
    }
  // обломки снесённых машиной объектов
  if (combat)
    for (const d of combat.debris) {
      const p = w2s(d.x, d.y, 0.3);
      ctx.globalAlpha = Math.max(0, 1 - d.t / 0.8);
      ctx.fillStyle = d.col;
      ctx.fillRect(
        toX(p.x) - 2 * zoom,
        toY(p.y) - 2 * zoom,
        4 * zoom,
        3 * zoom,
      );
      ctx.globalAlpha = 1;
      R.drawCalls++;
    }
}

// Лагеря/выжившие/сюжетные объекты/двери/ворота/база в depth-проход (этап 93).
function collectCamps({
  ctx,
  city,
  visibility,
  vis,
  push,
  R,
  camps,
  npcs,
  survivors,
  interactions,
  interactionTarget,
  questTarget,
  player,
  playerDepth,
  inside,
  story,
  siege,
  base,
  now,
  toX,
  toY,
  zoom,
}) {
  // лагеря выживших: палатки, ящики, костёр и NPC
  if (camps)
    for (const c of camps) {
      if (!vis(c.x, c.y, 170, 150)) continue;
      for (const [ox, oy, col] of [
        [-3.2, -2.2, "#5a6248"],
        [2.6, -3.0, "#6a6252"],
      ]) {
        const tx = c.x + ox,
          ty = c.y + oy;
        push(
          actorDepth(city, { x: tx, y: ty, r: 1 }),
          1,
          () => drawTent(ctx, tx, ty, col, toX, toY, zoom),
          tx + ty,
        );
      }
      for (const [ox, oy] of [
        [-2.2, 2.0],
        [3.0, 1.6],
      ]) {
        const tx = c.x + ox,
          ty = c.y + oy;
        push(
          actorDepth(city, { x: tx, y: ty, r: 0.5 }),
          1,
          () => drawCrate(ctx, tx, ty, toX, toY, zoom),
          tx + ty,
        );
      }
      push(c.x + c.y, 1, () => drawFire(ctx, c.x, c.y, toX, toY, zoom, now));
      const def = campDef(c);
      if (!npcs?.some((n) => n.camp === c.id && !n.hidden))
        push(
          actorDepth(city, { x: c.x + 1, y: c.y + 1, r: 0.35 }),
          2,
          () => drawCampNpc(ctx, c, def, player, toX, toY, zoom),
          c.x + c.y + 2,
        );
      for (const [i, key] of ["resident_man", "resident_woman"].entries()) {
        const pos = { x: c.x - 0.8 + i * 3.8, y: c.y + 0.2, r: 0.35 };
        if (!vis(pos.x, pos.y, 50, 65)) continue;
        push(
          actorDepth(city, pos),
          2,
          () => drawCampResident(ctx, pos, key, toX, toY, zoom),
          pos.x + pos.y,
        );
      }
      // спасённые без NPC-двойника: именованный спрайт на слоте лагеря;
      // с двойником (Нина, Павел) рисует только npcs-проход
      for (const id of c.rescued || []) {
        const s = survivors?.find((k) => k.id === id);
        if (!s || s.hidden || s.state !== "rescued") continue;
        if (npcs?.some((n) => n.id === id && !n.hidden)) continue;
        if (!vis(s.x, s.y, 50, 65)) continue;
        push(
          actorDepth(city, s),
          2,
          () => drawSurvivor(ctx, s, player, toX, toY, zoom, R),
          s.x + s.y,
        );
      }
    }

  if (survivors)
    for (const survivor of survivors) {
      // rescued рисует лагерь или NPC-двойник — здесь только живые роли
      if (
        survivor.hidden ||
        survivor.state === "rescued" ||
        (visibility && !visibility.isVisible(survivor)) ||
        !vis(survivor.x, survivor.y, 50, 65)
      )
        continue;
      const sb = inside || buildingAtPoint(city, survivor.x, survivor.y);
      if (sb && sb !== inside) {
        R.interiorSkipped++;
        continue;
      }
      push(
        actorDepth(city, survivor),
        2,
        () => drawSurvivor(ctx, survivor, player, toX, toY, zoom, R),
        survivor.x + survivor.y,
      );
    }
  if (interactions)
    for (const object of interactions.objects) {
      if (
        !object.visible ||
        object.kind === "door" ||
        (object.encounterId && visibility && !visibility.isVisible(object)) ||
        !vis(object.x, object.y, 55, 55)
      )
        continue;
      push(
        object.x + object.y + (object.depthBias || 0),
        1,
        () =>
          drawStoryObject(
            ctx,
            object,
            interactionTarget?.kind === "object" &&
              interactionTarget.value === object,
            toX,
            toY,
            zoom,
          ),
        object.x + object.y,
      );
    }
  // заваленные сюжетные двери: полотно с досками, пока замок не снят
  for (const lock of city.storyLocks || []) {
    const object = interactions?.objects.find((o) => o.id === lock.id);
    if (object?.unlocked) continue;
    const b = city.buildings.find((k) => k.id === lock.buildingId);
    if (!b) continue;
    const interior = lock.y1 < b.h;
    if (interior && inside !== b) continue;
    const wx = b.x + (lock.x1 + lock.x2) / 2;
    let wy = b.y + (lock.y1 + lock.y2) / 2;
    if (interior) {
      const it = getInterior(null, b);
      const walls = [it.corrA, it.corrB].filter(Number.isFinite);
      if (walls.length)
        wy =
          b.y +
          walls.reduce((a, c) =>
            Math.abs(c + b.y - wy) < Math.abs(a + b.y - wy) ? c : a,
          );
    }
    if (!vis(wx, wy, 55, 55)) continue;
    const img = SPRTEX.base_door_barricade || SPRTEX.door_entry;
    if (!img) continue;
    const highlighted =
      !!object &&
      !object.unlocked &&
      ((questTarget?.door && questTarget.id === lock.id) ||
        Math.hypot(player.x - wx, player.y - wy) < 2.2);
    const depth = interior
      ? wx + wy + 0.02
      : exteriorDoorDepth(b, player, playerDepth);
    push(
      depth,
      1,
      () =>
        drawStoryDoor(
          ctx,
          img,
          wx,
          wy,
          toX,
          toY,
          zoom,
          highlighted,
          now,
          R,
          interactionTarget?.kind === "object" &&
            interactionTarget.value === object
            ? object.name
            : null,
        ),
      interior ? wx + wy : b.x + b.w + b.y + b.h + 0.02,
    );
  }
  if (siege?.gate && (siege.active || story?.projects.includes("gate"))) {
    const gate = siege.gate;
    // ворота — одна широкая баррикада поперёк проезда (ось X → зеркало)
    push(gate.x + 1.5 + gate.y, 1, () =>
      drawGroundSprite(
        ctx,
        SPRTEX.barricade_gate,
        gate.x + 1.5,
        gate.y,
        110,
        zoom,
        toX,
        toY,
        true,
      ),
    );
    if (siege.active) {
      const p = w2s(gate.x + 1.5, gate.y);
      ctx.fillStyle = "#171a14";
      ctx.fillRect(toX(p.x) - 35, toY(p.y) - 40, 70, 7);
      ctx.fillStyle =
        siege.gateHp < siege.gateMaxHp * 0.3 ? "#c05a4a" : "#7ac06a";
      ctx.fillRect(
        toX(p.x) - 34,
        toY(p.y) - 39,
        68 * (siege.gateHp / siege.gateMaxHp),
        5,
      );
      if (siege.phase === "respite") {
        ctx.fillStyle = "#ffd76a";
        ctx.textAlign = "center";
        ctx.fillText(
          `Волна ${siege.wave + 1} через ${Math.ceil(siege.timer)} с`,
          toX(p.x),
          toY(p.y) - 50,
        );
      }
    }
  }

  // база вне здания — только совместимость со старым состоянием до синхронизации
  if (
    base &&
    base.founded &&
    !base.buildingId &&
    vis(base.x, base.y, 220, 180)
  ) {
    const bx = base.x,
      by = base.y;
    push(bx + by, 1, () => drawFlag(ctx, bx, by, toX, toY, zoom), bx + by);
    const nBar = base.structures.filter((id) => id === "barricade").length;
    for (let i = 0; i < nBar * 3; i++) {
      const a = (i / (nBar * 3)) * Math.PI * 2;
      const tx = bx + Math.cos(a) * 5,
        ty = by + Math.sin(a) * 5;
      const flip = Math.abs(Math.sin(a)) > Math.abs(Math.cos(a));
      push(
        actorDepth(city, { x: tx, y: ty, r: 0.5 }),
        1,
        () => drawBarricade(ctx, tx, ty, flip, toX, toY, zoom),
        tx + ty,
      );
    }
    const nHouse = base.structures.filter((id) => id === "housing").length;
    for (let i = 0; i < nHouse; i++) {
      const tx = bx - 3 + i * 3,
        ty = by - 3;
      push(
        actorDepth(city, { x: tx, y: ty, r: 1 }),
        1,
        () => drawTent(ctx, tx, ty, "#5a6248", toX, toY, zoom),
        tx + ty,
      );
    }
    const nGarden = base.structures.filter((id) => id === "garden").length;
    for (let i = 0; i < nGarden; i++) {
      const tx = bx + 3,
        ty = by - 2 + i * 2;
      push(
        tx + ty,
        0.5,
        () => drawGarden(ctx, tx, ty, toX, toY, zoom),
        tx + ty,
      );
    }
    if (base.structures.includes("storage"))
      push(
        actorDepth(city, { x: bx + 2, y: by + 2, r: 0.5 }),
        1,
        () => drawCrate(ctx, bx + 2, by + 2, toX, toY, zoom),
        bx + by + 4,
      );
    for (let i = 0; i < base.residents; i++) {
      const tx = bx + 1 + i * 1.5,
        ty = by + 1;
      push(
        actorDepth(city, { x: tx, y: ty, r: 0.35 }),
        2,
        () =>
          drawCampNpc(
            ctx,
            { x: tx - 1, y: ty - 1 },
            { npc: { name: "Житель" } },
            player,
            toX,
            toY,
            zoom,
          ),
        tx + ty,
      );
    }
  }

  if (base?.founded && base.buildingId) {
    const building = city.buildings.find((b) => b.id === base.buildingId);
    if (building) {
      const gardens = base.structures.filter((id) => id === "garden").length;
      for (let i = 0; i < gardens; i++) {
        const x = building.x + building.doorU + 1.8 + i * 1.4;
        const y = building.y + building.h + 1.3;
        push(x + y, 0.5, () => drawGarden(ctx, x, y, toX, toY, zoom), x + y);
      }
      if (inside === building)
        for (let i = 0; i < base.residents; i++) {
          const pos = {
            x: building.x + building.w / 2 - 0.8 + (i % 3) * 1.1,
            y: building.y + building.h / 2 + Math.floor(i / 3) * 1.1,
            r: 0.35,
          };
          push(
            actorDepth(city, pos),
            2,
            () =>
              drawCampResident(
                ctx,
                pos,
                i % 2 ? "resident_woman" : "resident_man",
                toX,
                toY,
                zoom,
              ),
            pos.x + pos.y,
          );
        }
    }
  }
}

// Актёры и машины в depth-проход (этап 93): машины снаружи, зомби/игрок/NPC
// с фильтрацией по этажу и видимости внутри зданий.
function collectActors({
  ctx,
  SPR,
  city,
  inside,
  vis,
  push,
  depthActors,
  zombies,
  player,
  equipment,
  visibility,
  R,
  inCar,
  combat,
  aim,
  now,
  npcs,
  questNpcId,
  interactionTarget,
  toX,
  toY,
  zoom,
}) {
  // машины не рисуем, когда игрок внутри здания (снаружи скрыты стенами)
  if (!inside)
    city.cars.forEach((car, i) => {
      const cd = carDims(car);
      if (visibility && !visibility.isVisible(car)) return;
      if (!vis(car.x + cd.w / 2, car.y + cd.h / 2, 130, 100)) return;
      push(carDepth(city, car, depthActors), 1, () =>
        drawCar(ctx, car, i, toX, toY, zoom),
      );
    });
  player._insideB = inside;
  for (const z of zombies) {
    if (z.dead || (visibility && !visibility.isVisible(z))) continue;
    // зомби другого этажа не рисуем (игрок upstairs/downstairs)
    if ((z.floor || 0) !== (player.floor || 0)) continue;
    if (!vis(z.x, z.y, 40, 55)) continue;
    z._insideB = inside || buildingAtPoint(city, z.x, z.y);
    // актёр внутри чужого/закрытого здания при игроке снаружи не виден
    if (z._insideB && z._insideB !== inside) {
      R.interiorSkipped++;
      continue;
    }
    push(
      actorDepth(city, z),
      2,
      () => {
        drawActor(ctx, z, SPR, toX, toY, zoom, false, null, null, R.gait);
        if (z.burnT > 0)
          R.drawCalls += drawBurningActor(ctx, z, toX, toY, zoom, now);
      },
      z.x + z.y,
    );
  }
  if (!inCar)
    push(
      actorDepth(city, player),
      2,
      () => {
        drawActor(ctx, player, SPR, toX, toY, zoom, true, combat, aim, R.gait);
        const p = w2s(player.x, player.y);
        R.drawCalls += drawEquipment(ctx, equipment, toX(p.x), toY(p.y), zoom);
        R.drawCalls += drawStealthNoise(ctx, player, toX, toY, zoom);
      },
      player.x + player.y,
    );

  // NPC (спрайт выжившего + подпись вблизи); actorDepth — чтобы стоящий
  // перед южной стеной не оказывался за фасадом
  if (npcs)
    for (const n of npcs) {
      n._drawn = false;
      if (n.hidden || !vis(n.x, n.y, 45, 60)) continue;
      const nb = inside || buildingAtPoint(city, n.x, n.y);
      // внутри здания при игроке снаружи NPC не рисуем (голос за дверью — да,
      // силуэт сквозь стену — нет); E у двери работает по координатам
      if (nb && nb !== inside) {
        R.interiorSkipped++;
        continue;
      }
      if (visibility && !visibility.isVisible(n)) continue;
      push(actorDepth(city, n), 2, () => {
        n._drawn = true;
        const p = w2s(n.x, n.y);
        ctx.fillStyle = "rgba(16,20,26,0.35)";
        ctx.beginPath();
        ctx.ellipse(toX(p.x), toY(p.y), 14 * zoom, 6 * zoom, 0, 0, 7);
        ctx.fill();
        const spriteKey =
          n.sprite === "survivor" ? "survivor" : `npc_${n.sprite || n.id}`;
        const img = SPRTEX[spriteKey] || SPRTEX.survivor;
        if (img) {
          const h = 78 * zoom,
            w = h * (img.width / img.height);
          ctx.save();
          ctx.translate(toX(p.x), toY(p.y));
          if ((n.face || 1) < 0) ctx.scale(-1, 1);
          GAITS.standstep(ctx, img, w, h, zoom, n.walkPh || 0, n.moving, null);
          ctx.restore();
        }
        if (n.swingT > 0)
          R.drawCalls += drawMeleeSwing(ctx, n, n, toX, toY, zoom);
        if (n.hurtT > 0) {
          ctx.strokeStyle = `rgba(224,67,56,${n.hurtT / 0.3})`;
          ctx.lineWidth = 2 * zoom;
          ctx.beginPath();
          ctx.ellipse(toX(p.x), toY(p.y), 17 * zoom, 7 * zoom, 0, 0, 7);
          ctx.stroke();
          R.drawCalls++;
        }
        if (Math.hypot(player.x - n.x, player.y - n.y) < 6) {
          ctx.font = `${11 * zoom}px monospace`;
          ctx.textAlign = "center";
          // имя не дублируем, если над NPC уже висит квестовая подпись
          if (n.id !== questNpcId) {
            ctx.fillStyle = "#0a0c09";
            ctx.fillText(n.name, toX(p.x) + 1, toY(p.y) - 84 * zoom + 1);
            ctx.fillStyle = "#a6e83c";
            ctx.fillText(n.name, toX(p.x), toY(p.y) - 84 * zoom);
          }
          if (
            interactionTarget?.kind === "npc" &&
            interactionTarget.value === n
          ) {
            ctx.fillStyle = "#9a9478";
            ctx.fillText("E — говорить", toX(p.x), toY(p.y) - 70 * zoom);
          }
          ctx.textAlign = "left";
        }
        R.drawCalls += 2;
      });
    }
}

// Наземные пропсы в depth-проход (этап 93): контейнеры/шины/бочки/заборы/АЗС
// и outline-свечение ящиков-целей на глубине самого ящика.
function collectGroundProps({
  ctx,
  SPR,
  city,
  staticView,
  vis,
  push,
  R,
  loot,
  highlight,
  questSearchIds,
  now,
  depthActors,
  toX,
  toY,
  zoom,
}) {
  for (const cn of staticView.containers) {
    if (cn.dead || !vis(cn.x, cn.y, 40, 35)) continue;
    push(actorDepth(city, cn), 1, () => {
      const p = w2s(cn.x, cn.y);
      if (cn.kind === "crate") {
        drawCrate(ctx, cn.x, cn.y, toX, toY, zoom);
        return;
      }
      const img = SPRTEX.dumpster;
      if (img) {
        const w = 66 * zoom,
          h = w * (img.height / img.width);
        ctx.drawImage(img, toX(p.x) - w / 2, toY(p.y) - h, w, h);
      } else
        ctx.drawImage(
          SPR.container,
          toX(p.x) - 36 * zoom,
          toY(p.y) - 48 * zoom,
          72 * zoom,
          56 * zoom,
        );
      R.drawCalls++;
    });
  }
  // outline: свечение силуэта ящика-цели на глубине самого ящика,
  // а не в оверлее — иначе светящийся спрайт лезет поверх персонажа
  if (highlight === "outline" && questSearchIds?.length && loot)
    for (const c of loot.containers) {
      if (
        !questSearchIds.includes(c.id) ||
        loot.opened.has(c.id) ||
        c.src?.dead ||
        !vis(c.x, c.y, 40, 35)
      )
        continue;
      push(
        actorDepth(city, c) + 0.001,
        1,
        () => {
          const img = SPRTEX.crate_wood;
          if (!img) return;
          const p = w2s(c.x, c.y);
          const w = 52 * zoom,
            h = w * (img.height / img.width);
          const glow = getGlowSprite(R, img, w, h, zoom);
          ctx.save();
          ctx.globalAlpha = 0.6 + 0.25 * Math.sin(now * 4);
          ctx.drawImage(
            glow.canvas,
            toX(p.x) - w / 2 - glow.pad,
            toY(p.y) - h - glow.pad,
          );
          ctx.globalAlpha = 1;
          ctx.drawImage(img, toX(p.x) - w / 2, toY(p.y) - h, w, h);
          ctx.restore();
          R.drawCalls += 2;
        },
        c.x + c.y,
      );
    }
  for (const t of staticView.tires) {
    if (t.dead || !vis(t.x, t.y, 32, 25)) continue;
    push(actorDepth(city, t), 1, () => {
      const p = w2s(t.x, t.y);
      const img = SPRTEX.tires;
      if (img) {
        const w = 48 * zoom,
          h = w * (img.height / img.width);
        ctx.drawImage(img, toX(p.x) - w / 2, toY(p.y) - h, w, h);
      } else
        ctx.drawImage(
          SPR.tires,
          toX(p.x) - 28 * zoom,
          toY(p.y) - 36 * zoom,
          56 * zoom,
          40 * zoom,
        );
      R.drawCalls++;
    });
  }
  for (const br of staticView.barrels) {
    if (br.dead || !vis(br.x, br.y, 20, 22)) continue;
    push(actorDepth(city, br), 1, () => {
      const p = w2s(br.x, br.y);
      const img = SPRTEX.barrel;
      if (img) {
        const w = 30 * zoom,
          h = w * (img.height / img.width);
        ctx.drawImage(img, toX(p.x) - w / 2, toY(p.y) - h, w, h);
      }
      R.drawCalls++;
    });
  }
  for (const f of city.fences) {
    if (f.dead) continue;
    for (let u = f.x0; u < (f.axis === "x" ? f.x1 : f.x0 + 1); u++)
      for (let v = f.y0; v < (f.axis === "y" ? f.y1 : f.y0 + 1); v++) {
        if (!vis(u + 0.5, v + 0.5, 36, 40)) continue;
        push(u + v + 0.5, 1, () => {
          const p = w2s(u, v);
          ctx.drawImage(
            f.axis === "x" ? SPR.fenceX : SPR.fenceY,
            toX(p.x) - 32 * zoom,
            toY(p.y) - 38 * zoom,
            64 * zoom,
            76 * zoom,
          );
          R.drawCalls++;
        });
      }
  }
  for (const station of city.gasStations || []) {
    for (const pump of station.pumps)
      push(actorDepth(city, pump), 1, () =>
        drawFuelPump(ctx, pump, toX, toY, zoom),
      );
    for (const [x, y] of [
      [station.x, station.y],
      [station.x + station.w, station.y],
      [station.x, station.y + station.h],
      [station.x + station.w, station.y + station.h],
    ])
      push(actorDepth(city, { x, y }), 1, () =>
        drawGasPillar(ctx, x, y, toX, toY, zoom),
      );
    push(buildingDepth(city, station, depthActors), 1, () =>
      drawGasCanopy(ctx, station, toX, toY, zoom),
    );
  }
}

// Уличные пропсы в depth-проход (этап 93): деревья/кусты/остановки/знаки/
// лампы/скамейки и т.д.; reconcileStreetDepths согласует глубину с игроком.
function collectStreetProps({
  ctx,
  SPR,
  city,
  staticView,
  player,
  vis,
  push,
  R,
  playerDepth,
  toX,
  toY,
  zoom,
}) {
  const streetEntries = [];
  for (const t of staticView.trees) {
    if (!vis(t.x, t.y, 70, 120)) continue;
    const p = w2s(t.x, t.y);
    const key = t.dead
      ? t.v === 2
        ? "tree_dead_split"
        : "tree_dead"
      : t.v === 2
        ? "tree_birch_sparse"
        : t.v === 1
          ? "tree_birch"
          : "tree";
    const img = SPRTEX[key];
    const h = img ? 176 + t.v * 24 : 160;
    const w = img ? h * (img.width / img.height) : 128;
    streetEntries.push({
      base: t.x + t.y,
      depth: actorDepth(city, t),
      bounds: {
        left: img ? p.x - w / 2 : p.x - 64,
        top: img ? p.y - h : p.y - 150,
        right: img ? p.x + w / 2 : p.x + 64,
        bottom: img ? p.y : p.y + 10,
      },
      draw: () => {
        if (img) {
          ctx.drawImage(
            img,
            toX(p.x) - (w / 2) * zoom,
            toY(p.y) - h * zoom,
            w * zoom,
            h * zoom,
          );
        } else {
          ctx.drawImage(
            t.dead ? SPR.deadTrees[t.v] : SPR.trees[t.v],
            toX(p.x) - 64 * zoom,
            toY(p.y) - 150 * zoom,
            128 * zoom,
            160 * zoom,
          );
        }
        R.drawCalls++;
      },
    });
  }
  for (const [plants, sprite, h] of [
    [staticView.bushes, "bush_dusty", 58],
    [staticView.stumps, "stump_old", 44],
    [staticView.branches, "branch_fallen", 28],
  ])
    for (const plant of plants) {
      const img = SPRTEX[sprite];
      if (!img || !vis(plant.x, plant.y, 60, 55)) continue;
      const p = w2s(plant.x, plant.y);
      const w = h * (img.width / img.height);
      streetEntries.push({
        base: plant.x + plant.y,
        depth: actorDepth(city, plant),
        bounds: {
          left: p.x - w / 2,
          top: p.y - h,
          right: p.x + w / 2,
          bottom: p.y + 5,
        },
        draw: () => {
          ctx.drawImage(
            img,
            toX(p.x) - (w / 2) * zoom,
            toY(p.y) - h * zoom,
            w * zoom,
            h * zoom,
          );
          R.drawCalls++;
        },
      });
    }
  for (const stop of staticView.busStops) {
    const img = SPRTEX.street_bus_stop;
    if (!img || !vis(stop.x, stop.y, 100, 100)) continue;
    const p = w2s(stop.x, stop.y);
    const h = 112 * zoom;
    const w = h * (img.width / img.height);
    push(actorDepth(city, stop), 1, () => {
      ctx.drawImage(img, toX(p.x) - w / 2, toY(p.y) - h, w, h);
      R.drawCalls++;
    });
  }
  for (const box of staticView.mailboxes) {
    const img = SPRTEX.street_mailbox;
    if (box.dead || !img || !vis(box.x, box.y, 35, 65)) continue;
    const p = w2s(box.x, box.y);
    const h = 58 * zoom;
    const w = h * (img.width / img.height);
    push(actorDepth(city, box), 1, () => {
      ctx.drawImage(img, toX(p.x) - w / 2, toY(p.y) - h, w, h);
      R.drawCalls++;
    });
  }
  for (const cart of staticView.shoppingCarts) {
    const img = SPRTEX.street_shopping_cart;
    if (cart.dead || !img || !vis(cart.x, cart.y, 45, 55)) continue;
    const p = w2s(cart.x, cart.y);
    const h = 48 * zoom;
    const w = h * (img.width / img.height);
    push(actorDepth(city, cart), 1, () => {
      ctx.drawImage(img, toX(p.x) - w / 2, toY(p.y) - h, w, h);
      R.drawCalls++;
    });
  }
  for (const sign of staticView.roadSigns) {
    const img = SPRTEX.street_road_sign;
    if (sign.dead || !img || !vis(sign.x, sign.y, 35, 70)) continue;
    const p = w2s(sign.x, sign.y);
    const h = 64 * zoom;
    const w = h * (img.width / img.height);
    push(actorDepth(city, sign), 1, () => {
      ctx.drawImage(img, toX(p.x) - w / 2, toY(p.y) - h, w, h);
      R.drawCalls++;
    });
  }
  for (const cabinet of staticView.electricCabinets) {
    const img = SPRTEX.street_electric_cabinet;
    if (cabinet.dead || !img || !vis(cabinet.x, cabinet.y, 45, 65)) continue;
    const p = w2s(cabinet.x, cabinet.y);
    const h = 80 * zoom;
    const w = h * (img.width / img.height);
    push(actorDepth(city, cabinet), 1, () => {
      ctx.drawImage(img, toX(p.x) - w / 2, toY(p.y) - h, w, h);
      R.drawCalls++;
    });
  }
  for (const barrier of staticView.barriers) {
    const img = SPRTEX.street_barrier;
    if (!img || !vis(barrier.x, barrier.y, 50, 45)) continue;
    const p = w2s(barrier.x, barrier.y);
    const h = 36 * zoom;
    const w = h * (img.width / img.height);
    push(actorDepth(city, barrier), 1, () => {
      ctx.drawImage(img, toX(p.x) - w / 2, toY(p.y) - h, w, h);
      R.drawCalls++;
    });
  }
  for (const pile of staticView.trashPiles) {
    const img = SPRTEX.street_trash_pile;
    if (pile.dead || !img || !vis(pile.x, pile.y, 45, 40)) continue;
    const p = w2s(pile.x, pile.y);
    const h = 30 * zoom;
    const w = h * (img.width / img.height);
    push(actorDepth(city, pile), 1, () => {
      ctx.drawImage(img, toX(p.x) - w / 2, toY(p.y) - h, w, h);
      R.drawCalls++;
    });
  }
  for (const board of staticView.billboards) {
    const key = ["billboard_empty", "billboard_poster", "billboard_torn"][
      board.v
    ];
    const img = SPRTEX[key];
    if (!img || !vis(board.x, board.y, 110, 130)) continue;
    const p = w2s(board.x, board.y);
    const h = 130 * zoom;
    const w = h * (img.width / img.height);
    push(actorDepth(city, board), 1, () => {
      ctx.drawImage(img, toX(p.x) - w / 2, toY(p.y) - h, w, h);
      R.drawCalls++;
    });
  }
  for (const l of staticView.lamps) {
    if (l.dead || !vis(l.x, l.y, 30, 110)) continue;
    const baseDepth = l.x + l.y;
    const depth = actorInFrontOfBuilding(
      { x: l.x - 0.275, y: l.y - 0.275, w: 0.55, h: 0.55 },
      player,
    )
      ? Math.min(baseDepth, playerDepth - 0.02)
      : baseDepth;
    push(depth, 1, () => {
      const p = w2s(l.x, l.y);
      const img = SPRTEX.street_lamp;
      if (img) {
        const h = 160 * zoom,
          w = h * (img.width / img.height),
          anchorX = 0.24;
        ctx.drawImage(img, toX(p.x) - w * anchorX, toY(p.y) - h, w, h);
      } else
        ctx.drawImage(
          SPR.lamp,
          toX(p.x) - 24 * zoom,
          toY(p.y) - 200 * zoom,
          48 * zoom,
          208 * zoom,
        );
      R.drawCalls++;
    });
  }
  for (const bch of staticView.benches) {
    if (bch.dead || !vis(bch.x, bch.y, 45, 30)) continue;
    const p = w2s(bch.x, bch.y);
    const img = SPRTEX.bench;
    const w = img ? 66 : 80;
    const h = img ? w * (img.height / img.width) : 48;
    streetEntries.push({
      base: bch.x + bch.y,
      depth: actorDepth(city, bch),
      bounds: {
        left: img ? p.x - w / 2 : p.x - 40,
        top: img ? p.y - h : p.y - 40,
        right: img ? p.x + w / 2 : p.x + 40,
        bottom: img ? p.y : p.y + 8,
      },
      draw: () => {
        if (img) {
          ctx.drawImage(
            img,
            toX(p.x) - (w / 2) * zoom,
            toY(p.y) - h * zoom,
            w * zoom,
            h * zoom,
          );
        } else {
          ctx.drawImage(
            SPR.bench,
            toX(p.x) - 40 * zoom,
            toY(p.y) - 40 * zoom,
            80 * zoom,
            48 * zoom,
          );
        }
        R.drawCalls++;
      },
    });
  }
  for (const entry of reconcileStreetDepths(streetEntries))
    push(entry.depth, 1, entry.draw, entry.base);
}

// Коллекция зданий в depth-проход (этап 93): внутри — стены/мебель отдельными
// элементами, снаружи — спрайт с фейдом или massing-placeholder.
function collectBuildings({
  ctx,
  city,
  buildings,
  player,
  inside,
  vis,
  push,
  R,
  loot,
  depthActors,
  toX,
  toY,
  zoom,
}) {
  for (const b of buildings) {
    if (
      !vis(
        b.x + b.w / 2,
        b.y + b.h / 2,
        (b.w + b.h) * 16 + 60,
        ((b.w + b.h) * 16 + b.floors * 96) / 2 + 60,
      )
    )
      continue;
    if (inside === b) {
      // внутри: стены и мебель — ОТДЕЛЬНЫМИ сортированными элементами (не слот здания!)
      const it = getInterior(null, b);
      const segs = interiorSegments(b, it, city);
      for (const s of segs) {
        const d = Math.max(
          b.x + s.x1 + (b.y + s.y1),
          b.x + s.x2 + (b.y + s.y2),
        );
        push(d, 1, () => drawWallSeg(ctx, b, s, toX, toY, zoom, player));
      }
      for (const f of it.furniture || []) {
        const d = b.x + f.x + f.w + (b.y + f.y + f.h) + (f.depthBias || 0);
        push(d, 1.5, () =>
          drawFurnItem(ctx, b, f, toX, toY, zoom, player, loot, it),
        );
      }
    } else {
      // снаружи: здание, прячущее игрока, плавно уходит в прозрачность
      const target = occludesPlayer(b, player.x, player.y) ? 0.3 : 1;
      let a = R.bFade.get(b.id);
      if (a === undefined) a = 1;
      a += (target - a) * 0.25;
      if (Math.abs(a - target) < 0.02) a = target;
      R.bFade.set(b.id, a);
      const depth = buildingDepth(city, b, depthActors);
      if (hasBuildingSprite(b))
        push(depth, 1, () =>
          drawBuilding(
            ctx,
            b,
            toX,
            toY,
            zoom,
            false,
            player,
            city.brokenWindows.get(b.id),
            loot,
            a,
          ),
        );
      else {
        // фасад ещё не запечён: коробка-placeholder, запечка в бюджете кадра
        R.bldQueue.set(b.id, b);
        push(depth, 1, () => drawBuildingMassing(ctx, b, toX, toY, a));
      }
    }
  }
}

function drawVisibilityFog(ctx, visibility, player, toX, toY, zoom, W, H) {
  if (!visibility || visibility.enhanced) return;
  const floor = player.floor || 0;
  const minX = Math.floor((player.x - VISIBILITY_RANGE) / VISIBILITY_CELL);
  const maxX = Math.floor((player.x + VISIBILITY_RANGE) / VISIBILITY_CELL);
  const minY = Math.floor((player.y - VISIBILITY_RANGE) / VISIBILITY_CELL);
  const maxY = Math.floor((player.y + VISIBILITY_RANGE) / VISIBILITY_CELL);
  ctx.fillStyle = "rgba(3,8,10,.48)";
  for (let cy = minY; cy <= maxY; cy++)
    for (let cx = minX; cx <= maxX; cx++) {
      const x = cx * VISIBILITY_CELL;
      const y = cy * VISIBILITY_CELL;
      if (visibility.isVisiblePoint(x + 2, y + 2, floor)) continue;
      const points = [
        w2s(x, y),
        w2s(x + VISIBILITY_CELL, y),
        w2s(x + VISIBILITY_CELL, y + VISIBILITY_CELL),
        w2s(x, y + VISIBILITY_CELL),
      ];
      if (
        points.every(
          (p) =>
            toX(p.x) < -80 ||
            toX(p.x) > W + 80 ||
            toY(p.y) < -100 ||
            toY(p.y) > H + 80,
        )
      )
        continue;
      ctx.beginPath();
      ctx.moveTo(toX(points[0].x), toY(points[0].y));
      for (let i = 1; i < points.length; i++)
        ctx.lineTo(toX(points[i].x), toY(points[i].y));
      ctx.closePath();
      ctx.fill();
    }
}

export function renderWorld({
  ctx,
  R,
  city,
  player,
  equipment,
  visibility,
  zombies,
  groundSet,
  SPR,
  cam,
  zoom,
  night,
  L,
  W,
  H,
  ashP,
  weather,
  combat,
  loot,
  aim,
  now,
  lootNearest,
  uiOpen,
  questTarget,
  inCar,
  npcs,
  survivors,
  interactions,
  interactionTarget,
  story,
  siege,
  stairsNear,
  windowNear,
  search,
  camps,
  base,
  levelFx,
  comic,
  questLootId,
  questSearchIds,
  questNpcId,
  highlight,
  car,
  showSolids,
  shakeEnabled,
}) {
  R.drawCalls = 0;
  const renderStart = performance.now();
  const cameraJump =
    R.lastCamX !== undefined &&
    Math.hypot(cam.x - R.lastCamX, cam.y - R.lastCamY) > CH * 2;
  R.lastCamX = cam.x;
  R.lastCamY = cam.y;
  const shake = combat && shakeEnabled ? combat.shake : 0;
  const camS = w2s(cam.x, cam.y);
  if (shake > 0) {
    camS.x += Math.sin(now * 47) * shake;
    camS.y += Math.cos(now * 31) * shake;
  }
  const toX = (sx) => (sx - camS.x) * zoom + W / 2;
  const toY = (sy) => (sy - camS.y) * zoom + H / 2;
  ctx.fillStyle = PAL.dark;
  ctx.fillRect(0, 0, W, H);
  R.drawCalls++;

  drawGroundPass({
    ctx,
    R,
    city,
    groundSet,
    cam,
    camS,
    zoom,
    W,
    H,
    combat,
    toX,
    toY,
    renderStart,
    cameraJump,
  });

  // высокий слой
  const items = [];
  const inside = playerInside(city, player);
  const vis = (x, y, hw, hh) => {
    const sx = (x - y) * 32,
      sy = (x + y) * 16;
    const dx = (sx - camS.x) * zoom + W / 2,
      dy = (sy - camS.y) * zoom + H / 2;
    return (
      dx + hw > -60 && dx - hw < W + 60 && dy + hh > -60 && dy - hh < H + 60
    );
  };
  const viewCellX = Math.floor(cam.x / 8);
  const viewCellY = Math.floor(cam.y / 8);
  const viewKey = `${viewCellX},${viewCellY},${zoom},${W},${H}`;
  if (R.staticViewKey !== viewKey) {
    const viewRadius = Math.max(W / (32 * zoom), H / (16 * zoom)) / 2 + 56;
    const viewBounds = {
      x0: cam.x - viewRadius,
      y0: cam.y - viewRadius,
      x1: cam.x + viewRadius,
      y1: cam.y + viewRadius,
    };
    const staticView = { buildings: queryBuildings(city, viewBounds) };
    for (const type of RENDER_STATIC_TYPES)
      staticView[type] = queryObjects(city, type, viewBounds);
    R.staticViewKey = viewKey;
    R.staticView = staticView;
  }
  const staticView = R.staticView;
  if (combat)
    for (const fire of combat.fires) {
      if ((fire.floor || 0) !== (player.floor || 0)) continue;
      if (!vis(fire.x, fire.y, fire.radius * 40, fire.radius * 25)) continue;
      R.drawCalls += drawFirePatch(ctx, fire, toX, toY, zoom, now);
    }
  // base — вторичный ключ детерминированной сортировки при равной глубине.
  // Актёры не получают общий boost от зданий или машин: только локальные пары.
  const push = (depth, layer, f, base = depth) =>
    items.push({ depth, layer, f, base });

  const playerDepth = actorDepth(city, player);
  const depthActors = [
    player,
    ...(npcs || []),
    ...(survivors || []),
    ...city.zombies,
  ].filter(
    (actor) =>
      !actor.hidden &&
      !actor.dead &&
      actor.visible !== false &&
      (!visibility || visibility.isVisible(actor)) &&
      vis(actor.x, actor.y, 100, 100),
  );
  collectBuildings({
    ctx,
    city,
    buildings: staticView.buildings,
    player,
    inside,
    vis,
    push,
    R,
    loot,
    depthActors,
    toX,
    toY,
    zoom,
  });
  collectStreetProps({
    ctx,
    SPR,
    city,
    staticView,
    player,
    vis,
    push,
    R,
    playerDepth,
    toX,
    toY,
    zoom,
  });
  collectGroundProps({
    ctx,
    SPR,
    city,
    staticView,
    vis,
    push,
    R,
    loot,
    highlight,
    questSearchIds,
    now,
    depthActors,
    toX,
    toY,
    zoom,
  });
  collectActors({
    ctx,
    SPR,
    city,
    inside,
    vis,
    push,
    depthActors,
    zombies,
    player,
    equipment,
    visibility,
    R,
    inCar,
    combat,
    aim,
    now,
    npcs,
    questNpcId,
    interactionTarget,
    toX,
    toY,
    zoom,
  });

  collectCamps({
    ctx,
    city,
    visibility,
    vis,
    push,
    R,
    camps,
    npcs,
    survivors,
    interactions,
    interactionTarget,
    questTarget,
    player,
    playerDepth,
    inside,
    story,
    siege,
    base,
    now,
    toX,
    toY,
    zoom,
  });

  drawDepthItems({
    ctx,
    SPR,
    R,
    city,
    staticView,
    vis,
    push,
    combat,
    zombies,
    levelFx,
    W,
    H,
    items,
    showSolids,
    night,
    L,
    player,
    inside,
    camps,
    aim,
    car,
    ashP,
    weather,
    zoom,
    toX,
    toY,
  });
  drawVisibilityFog(ctx, visibility, player, toX, toY, zoom, W, H);
  drawOverlayPass({
    ctx,
    R,
    combat,
    W,
    H,
    windowNear,
    inCar,
    inside,
    toX,
    toY,
    zoom,
    stairsNear,
    player,
    search,
    lootNearest,
    interactionTarget,
    uiOpen,
    questTarget,
    highlight,
    now,
    questSearchIds,
    loot,
    questLootId,
    comic,
  });
  return inside;
}

// Снаряды/искры + сортировка и отрисовка depth-прохода, ночь/пепел/виньетка/
// полоса Матки/прицел (этап 93). Завершает высокий слой перед оверлеями.
function drawDepthItems({
  ctx,
  SPR,
  R,
  city,
  staticView,
  vis,
  push,
  combat,
  zombies,
  levelFx,
  W,
  H,
  items,
  showSolids,
  night,
  L,
  player,
  inside,
  camps,
  aim,
  car,
  ashP,
  weather,
  zoom,
  toX,
  toY,
}) {
  // трупы и стрелы в полёте
  if (combat) {
    for (const c of combat.corpses) {
      if (!vis(c.x, c.y, 40, 30)) continue;
      push(c.x + c.y, 1.5, () => drawCorpse(ctx, c, SPR, toX, toY, zoom));
    }
    for (const a of combat.arrows) {
      push(a.x + a.y + 0.02, 2, () => {
        const p = w2s(a.x, a.y, 0.9); // стрела летит на высоте ~0,9 м
        const dx = toX(p.x),
          dy = toY(p.y);
        R.drawCalls += drawArrowSprite(
          ctx,
          SPRTEX.arrow,
          dx,
          dy,
          a.dx,
          a.dy,
          zoom,
        );
      });
    }
    for (const p of combat.throwables) {
      push(p.x + p.y + 0.04, 2, () => {
        R.drawCalls += drawThrowable(ctx, p, toX, toY, zoom);
      });
    }
    // воткнутые стрелы: в мире (стены/предметы) и в телах зомби
    for (const s of combat.stuck) {
      push(s.x + s.y + 0.01, 2, () => {
        R.drawCalls += drawStuckArrow(
          ctx,
          s.x,
          s.y,
          s.dx,
          s.dy,
          FLIGHT_H,
          toX,
          toY,
          zoom,
        );
      });
    }
    for (const z of city.zombies) {
      if (z.dead || !z.arrows) continue;
      for (const s of z.arrows)
        push(z.x + z.y + 0.03, 2, () => {
          R.drawCalls += drawStuckArrow(
            ctx,
            z.x + s.ox,
            z.y + s.oy,
            s.dx,
            s.dy,
            0.8,
            toX,
            toY,
            zoom,
          );
        });
    }
  }

  // золотые искры празднования уровня (поверх актёров, под ночью/пеплом)
  if (levelFx)
    for (const s of levelFx.sparks) {
      push(s.x + s.y, 3, () => {
        const p = w2s(s.x, s.y, s.z);
        const dx = toX(p.x),
          dy = toY(p.y);
        if (dx < -20 || dx > W + 20 || dy < -20 || dy > H + 20) return;
        const k = Math.max(0, 1 - s.t / s.life);
        const r = (2 + 2 * k) * zoom;
        // ореол + яркое ядро: искра читается на любом фоне без shadowBlur
        ctx.globalAlpha = k * 0.35;
        ctx.fillStyle = "#ffb45c";
        ctx.fillRect(dx - r * 1.3, dy - r * 1.3, r * 2.6, r * 2.6);
        ctx.globalAlpha = k;
        ctx.fillStyle = s.gold ? "#ffd76a" : "#fff3c4";
        ctx.fillRect(dx - r / 2, dy - r / 2, r, r);
        ctx.globalAlpha = 1;
        R.drawCalls += 2;
      });
    }

  items.sort(
    (a, b) => a.depth - b.depth || a.base - b.base || a.layer - b.layer,
  );
  for (const it of items) it.f();
  // трассеры выстрелов (этап 101): яркая линия на высоте тела, быстро гаснет
  for (const tr of combat?.tracers || []) {
    const a = w2s(tr.x1, tr.y1, FLIGHT_H),
      b = w2s(tr.x2, tr.y2, FLIGHT_H);
    const k = Math.max(0, 1 - tr.t / tr.ttl);
    ctx.strokeStyle = `rgba(255,220,140,${0.8 * k})`;
    ctx.lineWidth = 1.5 * zoom;
    ctx.beginPath();
    ctx.moveTo(toX(a.x), toY(a.y));
    ctx.lineTo(toX(b.x), toY(b.y));
    ctx.stroke();
    R.drawCalls++;
  }
  if (showSolids) drawSolidDebug(ctx, city, toX, toY, zoom, vis);

  if (night) {
    renderNight({
      ctx,
      L,
      city,
      lamps: staticView.lamps,
      buildings: staticView.buildings,
      player,
      inside,
      toX,
      toY,
      zoom,
      W,
      H,
      camps,
      fires: combat?.fires,
      aim,
      car,
    });
    R.drawCalls += 2;
  }

  if (!inside && weather?.rain > 0.05) {
    ctx.strokeStyle = `rgba(157,184,198,${0.18 + weather.rain * 0.35})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const drop of ashP) {
      const length = 5 + drop.s * weather.rain * 5;
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x - length * 0.3, drop.y + length);
    }
    ctx.stroke();
    R.drawCalls++;
  }

  // пепел поверх всего
  ctx.fillStyle = "rgba(194,190,178,0.5)";
  for (const a of ashP) {
    ctx.globalAlpha = 0.2 + 0.25 * a.s * 0.4;
    ctx.fillRect(a.x, a.y, a.s, a.s * 0.8);
  }
  ctx.globalAlpha = 1;
  R.drawCalls++;

  // виньетка
  if (R.vignette) {
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = night ? 0.55 : 0.4;
    ctx.drawImage(R.vignette, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    R.drawCalls++;
  }

  // полоса HP Матки, когда она на экране
  const boss = zombies.find((z) => !z.dead && z.type === "boss");
  if (boss && vis(boss.x, boss.y, 90, 140)) {
    const bp = w2s(boss.x, boss.y);
    const bx = toX(bp.x),
      by = toY(bp.y) - 130 * zoom;
    const bw = 70 * zoom;
    ctx.fillStyle = "rgba(16,20,26,0.75)";
    ctx.fillRect(bx - bw / 2 - 2, by - 2, bw + 4, 10 * zoom + 4);
    ctx.fillStyle = "#8a2a22";
    ctx.fillRect(
      bx - bw / 2,
      by,
      (bw * Math.max(0, boss.hp)) / ZTYPES.boss.hp,
      10 * zoom,
    );
    ctx.font = `${10 * zoom}px monospace`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#e0b0a0";
    ctx.fillText("МАТКА", bx, by - 5 * zoom);
    ctx.textAlign = "left";
    R.drawCalls += 3;
  }
  // боевые оверлеи: прицел, дуга натяжения, вспышка урона, смерть
  if (combat && !combat.dead) {
    // прицел в точке aim; для броска дополнительно показываем зону разрыва
    const aimHeight = player.weapon === "molotov" ? 0 : FLIGHT_H;
    const ap = w2s(aim.x, aim.y, aimHeight);
    if (player.weapon === "molotov")
      R.drawCalls += drawThrowAim(ctx, player, aim, toX, toY, zoom);
    const ax = toX(ap.x),
      ay = toY(ap.y);
    ctx.strokeStyle = "rgba(194,190,178,0.8)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(ax, ay, 8 * zoom, 4 * zoom, 0, 0, 7);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,178,62,0.9)";
    ctx.fillRect(ax - 1, ay - 1, 2, 2);
    R.drawCalls += 2;
    // дуга натяжения над головой игрока
    if (combat.bowDrawing) {
      const pp = w2s(player.x, player.y);
      const px = toX(pp.x),
        py = toY(pp.y) - 74 * zoom;
      ctx.strokeStyle = "rgba(42,46,40,0.8)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(px, py, 14 * zoom, Math.PI, 2 * Math.PI);
      ctx.stroke();
      ctx.strokeStyle = combat.bowCharge > 0.99 ? "#a6e83c" : "#ffb23e";
      ctx.beginPath();
      ctx.arc(px, py, 14 * zoom, Math.PI, Math.PI + Math.PI * combat.bowCharge);
      ctx.stroke();
      R.drawCalls += 2;
    }
    const attackFrame = PLAYER_ATTACK_FRAMES[combat.swingWeapon];
    if (combat.swingT > 0 && !(attackFrame && SPRTEX[attackFrame.key]))
      R.drawCalls += drawMeleeSwing(ctx, player, combat, toX, toY, zoom);
  }
}

// Оверлей-проход (этап 93): подсказки действий, маркеры целей, комикс,
// вспышка урона и затемнение смерти. Поверх высокого слоя и ночи.
function drawOverlayPass({
  ctx,
  R,
  combat,
  W,
  H,
  windowNear,
  inCar,
  inside,
  toX,
  toY,
  zoom,
  stairsNear,
  player,
  search,
  lootNearest,
  interactionTarget,
  uiOpen,
  questTarget,
  highlight,
  now,
  questSearchIds,
  loot,
  questLootId,
  comic,
}) {
  // вспышка урона
  if (combat && combat.hurtFlash > 0) {
    ctx.fillStyle = `rgba(224,67,56,${0.28 * combat.hurtFlash})`;
    ctx.fillRect(0, 0, W, H);
    R.drawCalls++;
  }
  // окно: подсказка разбития
  if (windowNear && !inCar && !(combat && combat.dead)) {
    const p = w2s(windowNear.x, windowNear.y);
    const dx = toX(p.x),
      dy = toY(p.y) - 40 * zoom;
    ctx.font = `${12 * zoom}px monospace`;
    ctx.textAlign = "center";
    const hint = windowNear.broken
      ? inside
        ? "E — наружу"
        : "E — внутрь"
      : "B — разбить окно";
    ctx.fillStyle = "#0a0c09";
    ctx.fillText(hint, dx + 1, dy + 1);
    ctx.fillStyle = "#7fb8d8";
    ctx.fillText(hint, dx, dy);
    ctx.textAlign = "left";
    R.drawCalls++;
  }
  // лестница внутри здания: ступени + подсказка
  if (inside && !inCar) {
    const it = getInterior(null, inside);
    if (it.stairs) {
      const sx = inside.x + it.stairs.x + it.stairs.w / 2,
        sy = inside.y + it.stairs.y + it.stairs.h / 2;
      const p = w2s(sx, sy);
      const dx = toX(p.x),
        dy = toY(p.y);
      // ступени
      ctx.fillStyle = "#4a453c";
      for (let i = 0; i < 4; i++)
        ctx.fillRect(
          dx - 14 * zoom + i * 2 * zoom,
          dy - i * 5 * zoom,
          (24 - i * 3) * zoom,
          4 * zoom,
        );
      if (stairsNear) {
        ctx.font = `${12 * zoom}px monospace`;
        ctx.textAlign = "center";
        ctx.fillStyle = "#ffb23e";
        const canUp = player.floor < inside.floors - 1,
          canDown = player.floor > 0;
        ctx.fillText(
          canUp && canDown
            ? "E — наверх · X — вниз"
            : canUp
              ? "E — наверх"
              : "X — вниз",
          dx,
          dy - 26 * zoom,
        );
        ctx.textAlign = "left";
      }
      R.drawCalls++;
    }
  }
  // шкала обыска над контейнером
  if (search) {
    const p = w2s(search.c.x, search.c.y);
    const dx = toX(p.x),
      dy = toY(p.y) - 46 * zoom;
    const bw = 44 * zoom;
    ctx.fillStyle = "rgba(16,20,26,0.75)";
    ctx.fillRect(dx - bw / 2 - 2, dy - 2, bw + 4, 8 * zoom + 4);
    ctx.fillStyle = "#ffb23e";
    ctx.fillRect(
      dx - bw / 2,
      dy,
      bw * Math.min(1, search.t / search.dur),
      8 * zoom,
    );
    ctx.font = `${10 * zoom}px monospace`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#ece5d0";
    ctx.fillText("Обыск...", dx, dy - 6 * zoom);
    ctx.textAlign = "left";
    R.drawCalls += 3;
  }
  // подсказка обыска у контейнера
  if (
    lootNearest &&
    interactionTarget?.kind === "loot" &&
    interactionTarget.value === lootNearest &&
    !uiOpen &&
    !(combat && combat.dead)
  ) {
    const p = w2s(lootNearest.x, lootNearest.y);
    const dx = toX(p.x),
      dy = toY(p.y) - 46 * zoom;
    ctx.font = `${12 * zoom}px monospace`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#0a0c09";
    ctx.fillText("E — обыскать", dx + 1, dy + 1);
    ctx.fillStyle = "#ffb23e";
    ctx.fillText("E — обыскать", dx, dy);
    ctx.textAlign = "left";
    R.drawCalls++;
  }
  // маркер цели квеста и ящиков обыска: вариант подсветки из лаборатории F6
  if (questTarget) {
    const small = !questTarget.npc && questTarget.w <= 2 && questTarget.h <= 2;
    drawQuestMark(
      ctx,
      {
        ...questTarget,
        sprite: small && !questTarget.door ? SPRTEX.crate_wood : null,
      },
      highlight,
      now,
      zoom,
      toX,
      toY,
      W,
      H,
      player,
      !(
        interactionTarget?.kind === "object" &&
        interactionTarget.value.id === questTarget.id
      ),
    );
    R.drawCalls += 3;
  }
  if (questSearchIds?.length && loot) {
    for (const c of loot.containers) {
      if (
        !questSearchIds.includes(c.id) ||
        loot.opened.has(c.id) ||
        c.src?.dead
      )
        continue;
      drawQuestMark(
        ctx,
        {
          x: c.x - 0.5,
          y: c.y - 0.5,
          w: 1,
          h: 1,
          floors: 1,
          sprite: SPRTEX.crate_wood,
        },
        highlight,
        now,
        zoom,
        toX,
        toY,
        W,
        H,
        player,
        false,
      );
      R.drawCalls++;
    }
  }
  // вводный квест: внутри здания подсвечиваем контейнеры с лутом под текущую цель
  if (questLootId && inside && loot) {
    const arr = loot.interior.get(inside.id);
    if (arr)
      for (const c of arr) {
        if (!containerHasLoot(loot, c)) continue;
        const p = w2s(c.x, c.y);
        const dx = toX(p.x),
          dy = toY(p.y);
        const pr = 1 + Math.sin(now * 5) * 0.25;
        ctx.strokeStyle = "rgba(255,178,62,0.85)";
        ctx.lineWidth = 2 * zoom;
        ctx.beginPath();
        ctx.ellipse(dx, dy - 20 * zoom, 12 * pr * zoom, 6 * pr * zoom, 0, 0, 7);
        ctx.stroke();
        R.drawCalls++;
      }
  }
  // комикс-облачка и всплывающая добыча (поверх ночи — читаемы в темноте)
  if (comic) {
    drawComic(ctx, comic, toX, toY, zoom);
  }
  // экран смерти — DOM-оверлей (#death, ui/hud.js); канвас только затемняет
  if (combat && combat.dead) {
    const a = Math.min(0.6, combat.deadT * 0.4);
    ctx.fillStyle = `rgba(10,10,10,${a})`;
    ctx.fillRect(0, 0, W, H);
    R.drawCalls++;
  }
}

// воткнутая стрела: остриё в точке попадания, оперение назад по курсу
function drawStuckArrow(ctx, wx, wy, dx, dy, h, toX, toY, zoom) {
  const p = w2s(wx, wy, h);
  return drawArrowSprite(ctx, SPRTEX.arrow, toX(p.x), toY(p.y), dx, dy, zoom);
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function comicTextLines(ctx, text, maxWidth) {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// комикс-слой: всплывающая добыча «+N» и облачка-реплики над миром
function drawComic(ctx, comic, toX, toY, zoom) {
  for (const f of comic.floats) {
    if (f.t < 0) continue;
    const p = w2s(f.x, f.y, 1.2);
    const k = f.t / f.ttl;
    const x = toX(p.x),
      y = toY(p.y) - k * 46 * zoom;
    const a = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1;
    ctx.globalAlpha = Math.max(0, a);
    ctx.font = `bold ${13 * zoom}px monospace`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#0a0c09";
    ctx.fillText(f.text, x + 1, y + 1);
    ctx.fillStyle = "#a6e83c";
    ctx.fillText(f.text, x, y);
    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
  }
  for (const b of comic.bubbles) {
    const height =
      b.target?.type === "boss" ? 3.5 : b.target?.type === "brute" ? 2.8 : 2.3;
    const p = w2s(b.x, b.y, height);
    const x = toX(p.x),
      y = toY(p.y);
    const k = b.t / b.ttl;
    const a = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
    const pop = Math.min(1, b.t / 0.12);
    ctx.globalAlpha = Math.max(0, a);
    ctx.font = `bold ${13 * zoom}px monospace`;
    const lines = comicTextLines(ctx, b.text, 190 * zoom);
    const tw = Math.max(...lines.map((line) => ctx.measureText(line).width));
    const lineH = 15 * zoom;
    const w = (tw + 18 * zoom) * pop,
      h = (24 * zoom + (lines.length - 1) * lineH) * pop;
    const bx = x - w / 2,
      by = y - h;
    const alert = b.kind === "alert";
    const fill = alert ? "#ffe9e0" : "#f4f0e6";
    ctx.fillStyle = fill;
    ctx.strokeStyle = "#1a1712";
    ctx.lineWidth = 2 * zoom;
    roundRectPath(ctx, bx, by, w, h, 6 * zoom);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 4 * zoom, by + h - 1);
    ctx.lineTo(x, by + h + 7 * zoom);
    ctx.lineTo(x + 4 * zoom, by + h - 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = alert
      ? "#a83a2a"
      : b.kind === "heal"
        ? "#3a8a3a"
        : b.kind === "think"
          ? "#5a5e50"
          : "#1a1712";
    ctx.textAlign = "center";
    const firstY = by + h / 2 - ((lines.length - 1) * lineH) / 2 + 4 * zoom;
    lines.forEach((line, i) => ctx.fillText(line, x, firstY + i * lineH));
    ctx.textAlign = "left";
    ctx.globalAlpha = 1;
  }
}

function drawBuilding(
  ctx,
  b,
  toX,
  toY,
  zoom,
  ghost,
  player,
  brokenSet,
  loot,
  alpha = 1,
) {
  if (ghost) {
    // внутри: вместо shell — интерьер (перегородки к югу/востоку от игрока — полупрозрачные)
    drawInteriorWalls(ctx, b, toX, toY, zoom, player);
    drawFurniture(ctx, b, toX, toY, zoom, player, loot);
    return;
  }
  ctx.globalAlpha = alpha;
  const spr = buildingSprite(b);
  const ox = (b.x - b.y) * 32 + spr.minX,
    oy = (b.x + b.y) * 16 + spr.minY;
  const dx = toX(ox),
    dy = toY(oy);
  ctx.drawImage(
    spr.canvas,
    dx,
    dy,
    spr.canvas.width * zoom,
    spr.canvas.height * zoom,
  );
  // разбитые окна поверх фасада (первый этаж)
  if (brokenSet && SPRTEX.win_broken) {
    for (const key of brokenSet) {
      const [face, us] = key.split(":");
      const u = Number(us);
      const base =
        face === "S"
          ? w2s(b.x + u, b.y + b.h, 0.9)
          : w2s(b.x + b.w, b.y + u, 0.9);
      const bx = toX(base.x),
        by = toY(base.y);
      ctx.save();
      ctx.translate(bx - (face === "S" ? 22 * zoom : 0), by);
      ctx.transform(face === "S" ? 1 : -1, 0.5, 0, 1, 0, 0);
      ctx.fillStyle = "#11181b";
      ctx.fillRect(6 * zoom, -42 * zoom, 33 * zoom, 37 * zoom);
      ctx.drawImage(SPRTEX.win_broken, 0, -48 * zoom, 45 * zoom, 48 * zoom);
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
}

// машина: процедурная тень под полным курсом (T-матрица) + процедурная iso-модель
// кузова (точные проекции боксов на любой курс — без ступенек турнтейбла).
// Gemini-турнтейблы 8/16 кадров отвергнуты: неравномерная сетка курсов и плоские
// виды (три генерации 16, см. этап 18 плана). Это НЕ ctx.rotate спрайта.

function drawCar(ctx, car, i, toX, toY, zoom) {
  const cc = carCenter(car);
  const p = w2s(cc.x, cc.y);
  const sx = toX(p.x),
    sy = toY(p.y);
  const heading = car.heading ?? (car.axis === "x" ? 0 : Math.PI / 2);
  // тень капсулой по форме машины: локальные оси кузова проецируем изометрически
  // (x → ((cos−sin)·32, (cos+sin)·16), y → ((−sin−cos)·32, (−sin+cos)·16) пкс/м)
  const c = Math.cos(heading),
    s = Math.sin(heading);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.transform(
    (c - s) * 32 * zoom,
    (c + s) * 16 * zoom,
    (-s - c) * 32 * zoom,
    (-s + c) * 16 * zoom,
    0,
    0,
  );
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = "#10141a";
  {
    // капсула 4,7 × 2,0 м вдоль оси машины
    const L = 4.7,
      Wd = 2.0,
      r = Wd / 2;
    ctx.beginPath();
    ctx.moveTo(-L / 2 + r, -Wd / 2);
    ctx.lineTo(L / 2 - r, -Wd / 2);
    ctx.arc(L / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(-L / 2 + r, Wd / 2);
    ctx.arc(-L / 2 + r, 0, r, Math.PI / 2, Math.PI * 1.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  const shape = CAR_SHAPES[car.wreck ? "wreck" : car.kind || "sedan"];
  // c/s (cos/sin курса) объявлены выше для тени
  const pt = (lx, ly, z) => {
    const q = w2s(cc.x + lx * c - ly * s, cc.y + lx * s + ly * c, z);
    return { x: toX(q.x), y: toY(q.y) };
  };
  const poly = (pts) => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const q of pts.slice(1)) ctx.lineTo(q.x, q.y);
    ctx.closePath();
    ctx.fill();
  };
  const shade = (hex, f) => {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.min(255, ((n >> 16) & 255) * f) | 0;
    const g = Math.min(255, ((n >> 8) & 255) * f) | 0;
    const b = Math.min(255, (n & 255) * f) | 0;
    return `rgb(${r},${g},${b})`;
  };
  const base = shape.charred ? "#4a4038" : car.color || "#7a3a2a";
  const glass = shape.charred ? "#141210" : "#22303c";
  // бокс: 4 боковые грани painter-сортировкой по глубине + верх.
  // inset сужает верхнюю прямоугольную грань → скосы лобового/заднего стекла
  const box = (l0, l1, w0, w1, z0, z1, sideCol, topCol, inset) => {
    const cor = [
      [l0, w0],
      [l1, w0],
      [l1, w1],
      [l0, w1],
    ];
    const top = inset
      ? [
          [l0 + inset.dl0, w0 + inset.dw],
          [l1 - inset.dl1, w0 + inset.dw],
          [l1 - inset.dl1, w1 - inset.dw],
          [l0 + inset.dl0, w1 - inset.dw],
        ]
      : cor;
    const faces = [];
    for (let e = 0; e < 4; e++) {
      const a = cor[e],
        b = cor[(e + 1) % 4];
      const ta = top[e],
        tb = top[(e + 1) % 4];
      const mx = (a[0] + b[0]) / 2,
        my = (a[1] + b[1]) / 2;
      const ex = b[0] - a[0],
        ey = b[1] - a[1];
      const nl = Math.hypot(ex, ey) || 1;
      const nx = ey / nl,
        ny = -ex / nl;
      const wnx = nx * c - ny * s,
        wny = nx * s + ny * c;
      const f = 0.62 + 0.38 * Math.max(0, wny * 0.85 + wnx * 0.15);
      faces.push({ d: mx * c - my * s + mx * s + my * c, a, b, ta, tb, f });
    }
    faces.sort((p, q) => p.d - q.d);
    for (const fc of faces) {
      ctx.fillStyle = shade(sideCol, fc.f);
      poly([
        pt(fc.a[0], fc.a[1], z0),
        pt(fc.b[0], fc.b[1], z0),
        pt(fc.tb[0], fc.tb[1], z1),
        pt(fc.ta[0], fc.ta[1], z1),
      ]);
    }
    ctx.fillStyle = topCol;
    poly(top.map(([x, y]) => pt(x, y, z1)));
  };
  // колёса под кузовом
  ctx.fillStyle = "#191c1e";
  for (const lx of [-shape.wheelbase / 2, shape.wheelbase / 2])
    for (const ly of [-shape.track / 2, shape.track / 2]) {
      const q = pt(lx, ly, 0.3);
      ctx.beginPath();
      ctx.ellipse(q.x, q.y, 0.33 * 32 * zoom, 0.33 * 16 * zoom, 0, 0, 7);
      ctx.fill();
    }
  const hl = shape.len / 2;
  box(
    -hl,
    hl,
    -shape.wid / 2,
    shape.wid / 2,
    shape.body.z0,
    shape.body.z1,
    base,
    shade(base, 1.08),
  );
  // бамперы
  const bump = shape.charred ? "#26221e" : "#2e3134";
  box(
    hl - 0.06,
    hl + 0.1,
    -shape.wid / 2 + 0.08,
    shape.wid / 2 - 0.08,
    0.28,
    0.5,
    bump,
    shade(bump, 1.2),
  );
  box(
    -hl - 0.1,
    -hl + 0.06,
    -shape.wid / 2 + 0.08,
    shape.wid / 2 - 0.08,
    0.28,
    0.5,
    bump,
    shade(bump, 1.2),
  );
  // арки колёс на видимом борту (нормаль борта смотрит в камеру)
  const sideLy = c - s >= 0 ? shape.wid / 2 : -shape.wid / 2;
  const archAng = Math.atan2((c + s) * 16, (c - s) * 32);
  ctx.fillStyle = "rgba(16,18,20,0.85)";
  for (const lx of [-shape.wheelbase / 2, shape.wheelbase / 2]) {
    const q = pt(lx, sideLy, 0.42);
    ctx.beginPath();
    ctx.ellipse(q.x, q.y, 0.36 * 32 * zoom, 0.3 * 32 * zoom, archAng, 0, 7);
    ctx.fill();
  }
  const cb = shape.cabin;
  box(
    cb.l0,
    cb.l1,
    -cb.w,
    cb.w,
    cb.z0,
    cb.z1,
    glass,
    shape.charred ? shade(base, 0.8) : shade(base, 1.12),
    shape.cabinInset,
  );
  // фары и габариты
  ctx.fillStyle = shape.charred ? "#3a3733" : "#d9cba6";
  for (const ly of [-shape.wid * 0.32, shape.wid * 0.32]) {
    const q = pt(hl, ly, shape.body.z1 - 0.12);
    ctx.fillRect(q.x - 2 * zoom, q.y - 2 * zoom, 4 * zoom, 3 * zoom);
  }
  ctx.fillStyle = "#8a2a22";
  for (const ly of [-shape.wid * 0.32, shape.wid * 0.32]) {
    const q = pt(-hl, ly, shape.body.z1 - 0.12);
    ctx.fillRect(q.x - 2 * zoom, q.y - 2 * zoom, 4 * zoom, 3 * zoom);
  }
}

// стены интерьера + фасадные с проёмами — как сортированные сегменты.
// Длинные стены режем на куски ≤1 м: painter-порядок по max(x+y) работает
// только локально, иначе северная стена рисуется поверх мебели перед ней.
function interiorSegments(b, it, city) {
  const walls = [];
  const chunk = (x1, y1, x2, y2) => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const n = Math.max(1, Math.ceil(len));
    for (let i = 0; i < n; i++)
      walls.push({
        x1: x1 + ((x2 - x1) * i) / n,
        y1: y1 + ((y2 - y1) * i) / n,
        x2: x1 + ((x2 - x1) * (i + 1)) / n,
        y2: y1 + ((y2 - y1) * (i + 1)) / n,
        inside: true,
      });
  };
  for (const w of it.walls) chunk(w.x1, w.y1, w.x2, w.y2);
  const du = it.doorU,
    W = b.w,
    H = b.h;
  const broken = city.brokenWindows?.get(b.id);
  const southGaps = [[du, 0.7]],
    eastGaps = [];
  if (broken)
    for (const key of broken) {
      const [face, u] = key.split(":");
      if (face === "S") southGaps.push([Number(u), 0.6]);
      else eastGaps.push([Number(u), 0.6]);
    }
  for (const [x1, y1, x2, y2] of [
    [0, 0, W, 0],
    ...wallWithGaps(0, H, W, H, southGaps),
    [0, 0, 0, H],
    ...wallWithGaps(W, 0, W, H, eastGaps),
  ])
    chunk(x1, y1, x2, y2);
  return walls;
}

// один сегмент стены (1 м) с кэпом; к югу/востоку от игрока — полупрозрачный
function drawWallSeg(ctx, b, s, toX, toY, zoom, player) {
  const hgt = 32 * zoom;
  const plx = player ? player.x - b.x : 0,
    ply = player ? player.y - b.y : 0;
  const horizontal = s.y1 === s.y2;
  const fade =
    (horizontal && s.y1 > ply + 0.1) || (!horizontal && s.x1 > plx + 0.1);
  if (fade) ctx.globalAlpha = 0.25;
  // куски стены перекрываются на 2 см: иначе AA-кромки дают светлые швы
  const dx = s.x2 - s.x1,
    dy = s.y2 - s.y1;
  const len = Math.hypot(dx, dy) || 1;
  const ex = (dx / len) * 0.02,
    ey = (dy / len) * 0.02;
  const a = w2s(b.x + s.x1 - ex, b.y + s.y1 - ey);
  const c = w2s(b.x + s.x2 + ex, b.y + s.y2 + ey);
  const ax = toX(a.x),
    ay = toY(a.y),
    cx2 = toX(c.x),
    cy2 = toY(c.y);
  ctx.fillStyle = "#56524a";
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(cx2, cy2);
  ctx.lineTo(cx2, cy2 - hgt);
  ctx.lineTo(ax, ay - hgt);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#7a7568";
  ctx.lineWidth = Math.max(1, 3 * zoom);
  ctx.beginPath();
  ctx.moveTo(ax, ay - hgt);
  ctx.lineTo(cx2, cy2 - hgt);
  ctx.stroke();
  if (fade) ctx.globalAlpha = 1;
}

// мебель как отдельный сортированный элемент
function drawFurnItem(ctx, b, f, toX, toY, zoom, player, loot, it) {
  const st = FURNITURE[f.kind] || FURNITURE.table;
  const cx = b.x + f.x + f.w / 2,
    cy = b.y + f.y + f.h / 2;
  const p = w2s(cx, cy);
  const dx = toX(p.x),
    dy = toY(p.y);
  const plx = player ? player.x - b.x : 0,
    ply = player ? player.y - b.y : 0;
  const fade = cy - b.y > ply + 0.1 || cx - b.x > plx + 0.1;
  if (fade) ctx.globalAlpha = 0.55;
  const hgt = st.h * 32 * zoom;
  // спрайт мебели (этап 18): якорь низ-центр по южному углу footprint
  const img = SPRTEX["furn_" + f.kind] || SPRTEX[f.kind];
  if (img) {
    const sp = w2s(b.x + f.x + f.w, b.y + f.y + f.h);
    // ширина по footprint; высоту ограничиваем физическим боксом
    // Генеративные спрайты могут иметь более крутой ракурс: высота ограничивается физическим боксом.
    let dw = (f.w + f.h) * 32 * zoom,
      dh = dw * (img.height / img.width);
    const maxH = (st.h * 32 + (f.w + f.h) * 16) * zoom * 1.15;
    if (dh > maxH) {
      dh = maxH;
      dw = dh * (img.width / img.height);
    }
    const baseH = (f.baseH || 0) * 32 * zoom;
    ctx.drawImage(img, toX(sp.x) - dw / 2, toY(sp.y) - dh - baseH, dw, dh);
    const cont = it.containers.find(
      (c) => Math.abs(b.x + c.x - cx) < 1 && Math.abs(b.y + c.y - cy) < 1,
    );
    if (cont && loot && containerHasLoot(loot, cont)) {
      ctx.fillStyle = "#ffb23e";
      ctx.beginPath();
      ctx.arc(dx, dy - hgt - 8 * zoom, 3.5 * zoom, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    return;
  }
  const s = w2s(b.x + f.x, b.y + f.y + f.h);
  const e = w2s(b.x + f.x + f.w, b.y + f.y);
  ctx.fillStyle = st.c;
  ctx.beginPath();
  ctx.moveTo(toX(s.x), toY(s.y) - hgt);
  ctx.lineTo(toX(e.x), toY(e.y) - hgt);
  ctx.lineTo(toX(e.x), toY(e.y));
  ctx.lineTo(toX(s.x), toY(s.y));
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = st.top;
  ctx.beginPath();
  const a1 = w2s(b.x + f.x, b.y + f.y),
    a2 = w2s(b.x + f.x + f.w, b.y + f.y),
    a3 = w2s(b.x + f.x + f.w, b.y + f.y + f.h),
    a4 = w2s(b.x + f.x, b.y + f.y + f.h);
  ctx.moveTo(toX(a1.x), toY(a1.y) - hgt);
  ctx.lineTo(toX(a2.x), toY(a2.y) - hgt);
  ctx.lineTo(toX(a3.x), toY(a3.y) - hgt);
  ctx.lineTo(toX(a4.x), toY(a4.y) - hgt);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(16,20,26,0.4)";
  ctx.lineWidth = 1;
  ctx.stroke();
  const cont = it.containers.find(
    (c) => Math.abs(b.x + c.x - cx) < 1 && Math.abs(b.y + c.y - cy) < 1,
  );
  if (cont && loot && !loot.opened.has(cont.id)) {
    ctx.fillStyle = "#ffb23e";
    ctx.beginPath();
    ctx.arc(dx, dy - hgt - 8 * zoom, 3.5 * zoom, 0, 7);
    ctx.fill();
  }
  if (fade) ctx.globalAlpha = 1;
}

// мебель интерьера: изо-коробки по типу; контейнеры — бейдж до обыска
function drawFurniture(ctx, b, toX, toY, zoom, player, loot) {
  const it = getInterior(null, b);
  if (!it.furniture) return;
  const plx = player ? player.x - b.x : 0,
    ply = player ? player.y - b.y : 0;
  for (const f of it.furniture) {
    const st = FURNITURE[f.kind] || FURNITURE.table;
    const cx = b.x + f.x + f.w / 2,
      cy = b.y + f.y + f.h / 2;
    const p = w2s(cx, cy);
    const dx = toX(p.x),
      dy = toY(p.y);
    const fade = cy - b.y > ply + 0.1 || cx - b.x > plx + 0.1;
    if (fade) ctx.globalAlpha = 0.55;
    const wpx = f.w * 32 * zoom,
      hpx = f.h * 32 * zoom,
      hgt = st.h * 32 * zoom;
    // изо-коробка: южная и восточная грани + верх
    const s = w2s(b.x + f.x, b.y + f.y + f.h);
    const e = w2s(b.x + f.x + f.w, b.y + f.y);
    ctx.fillStyle = st.c;
    ctx.beginPath();
    ctx.moveTo(toX(s.x), toY(s.y) - hgt);
    ctx.lineTo(toX(e.x), toY(e.y) - hgt);
    ctx.lineTo(toX(e.x), toY(e.y));
    ctx.lineTo(toX(s.x), toY(s.y));
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = st.top;
    ctx.beginPath();
    const a1 = w2s(b.x + f.x, b.y + f.y),
      a2 = w2s(b.x + f.x + f.w, b.y + f.y),
      a3 = w2s(b.x + f.x + f.w, b.y + f.y + f.h),
      a4 = w2s(b.x + f.x, b.y + f.y + f.h);
    ctx.moveTo(toX(a1.x), toY(a1.y) - hgt);
    ctx.lineTo(toX(a2.x), toY(a2.y) - hgt);
    ctx.lineTo(toX(a3.x), toY(a3.y) - hgt);
    ctx.lineTo(toX(a4.x), toY(a4.y) - hgt);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(16,20,26,0.4)";
    ctx.lineWidth = 1;
    ctx.stroke();
    // бейдж контейнера до обыска
    const isContainer = it.containers.some(
      (c) => Math.abs(b.x + c.x - cx) < 1 && Math.abs(b.y + c.y - cy) < 1,
    );
    const badgeCont = it.containers.find(
      (c) => Math.abs(b.x + c.x - cx) < 1 && Math.abs(b.y + c.y - cy) < 1,
    );
    if (isContainer && loot && badgeCont && containerHasLoot(loot, badgeCont)) {
      ctx.fillStyle = "#ffb23e";
      ctx.beginPath();
      ctx.arc(dx, dy - hgt - 8 * zoom, 3.5 * zoom, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

// низкие перегородки интерьера (1 м) со светлым кэпом; к югу/востоку от игрока — полупрозрачные
function drawInteriorWalls(ctx, b, toX, toY, zoom, player) {
  const it = getInterior(null, b);
  const hgt = 32 * zoom;
  const walls = [...it.walls];
  const du = it.doorU,
    W = b.w,
    H = b.h;
  walls.push(
    { x1: 0, y1: 0, x2: W, y2: 0 },
    { x1: 0, y1: H, x2: du - 0.7, y2: H },
    { x1: du + 0.7, y1: H, x2: W, y2: H },
    { x1: 0, y1: 0, x2: 0, y2: H },
    { x1: W, y1: 0, x2: W, y2: H },
  );
  const plx = player ? player.x - b.x : 0,
    ply = player ? player.y - b.y : 0;
  for (const sgm of walls) {
    // перегородка к югу (ниже) или к востоку (правее) от игрока — прозрачнее
    const horizontal = sgm.y1 === sgm.y2;
    const fade =
      (horizontal && sgm.y1 > ply + 0.1) || (!horizontal && sgm.x1 > plx + 0.1);
    if (fade) ctx.globalAlpha = 0.38;
    const a = w2s(b.x + sgm.x1, b.y + sgm.y1);
    const c = w2s(b.x + sgm.x2, b.y + sgm.y2);
    const ax = toX(a.x),
      ay = toY(a.y),
      cx2 = toX(c.x),
      cy2 = toY(c.y);
    ctx.fillStyle = "#56524a";
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(cx2, cy2);
    ctx.lineTo(cx2, cy2 - hgt);
    ctx.lineTo(ax, ay - hgt);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#7a7568";
    ctx.lineWidth = Math.max(1, 3 * zoom);
    ctx.beginPath();
    ctx.moveTo(ax, ay - hgt);
    ctx.lineTo(cx2, cy2 - hgt);
    ctx.stroke();
    if (fade) ctx.globalAlpha = 1;
  }
}

// глубина актёра по парному тесту (Qwen): актёр ПЕРЕД объектом, если южнее его
// южной кромки ИЛИ восточнее восточной → рисуется после. Проверяются ближайшие
// здания, машины, а внутри — стены и мебель активного здания.
function drawSolidDebug(ctx, city, toX, toY, zoom, vis) {
  const solids = [
    ...new Set([...city.solidGrid.values()].flatMap((cell) => cell)),
  ];
  ctx.save();
  ctx.strokeStyle = "rgba(80,220,255,0.85)";
  ctx.lineWidth = Math.max(1, zoom);
  for (const s of solids) {
    if (s.ref?.dead || s.ref?.visible === false) continue;
    if (!vis(s.x + s.w / 2, s.y + s.h / 2, 80, 80)) continue;
    const points = s.points || [
      [s.x, s.y],
      [s.x + s.w, s.y],
      [s.x + s.w, s.y + s.h],
      [s.x, s.y + s.h],
    ];
    ctx.beginPath();
    points.forEach(([x, y], i) => {
      const p = w2s(x, y);
      if (!i) ctx.moveTo(toX(p.x), toY(p.y));
      else ctx.lineTo(toX(p.x), toY(p.y));
    });
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

export function actorInFrontOfBuilding(building, actor) {
  return (
    actor.y > building.y + building.h ||
    (actor.x > building.x + building.w && actor.y >= building.y)
  );
}

export function exteriorDoorDepth(building, player, playerDepth) {
  const depth = building.x + building.w + building.y + building.h + 0.02;
  return actorInFrontOfBuilding(building, player)
    ? Math.min(depth, playerDepth - 0.02)
    : depth;
}

export function buildingDepth(city, building, actors) {
  const corner = building.x + building.w + building.y + building.h;
  let depth = corner;
  const subjects = new Set(actors);
  const x0 = Math.floor((building.x - 2) / 16);
  const x1 = Math.floor((building.x + building.w + 2) / 16);
  const y0 = Math.floor((building.y - 2) / 16);
  const y1 = Math.floor((building.y + building.h + 2) / 16);
  for (let cy = y0; cy <= y1; cy++)
    for (let cx = x0; cx <= x1; cx++) {
      const cell = city.solidGrid?.get(`${cx},${cy}`);
      if (cell)
        for (const solid of cell)
          if (solid.ref && !solid.ref.dead && solid.ref.visible !== false)
            subjects.add(solid.ref);
    }
  for (const actor of subjects)
    if (actorInFrontOfBuilding(building, actor))
      depth = Math.min(depth, actorDepth(city, actor) - 0.02);
  return depth;
}

export function carDepth(city, car, actors) {
  const { w, h } = carDims(car);
  return buildingDepth(city, { x: car.x, y: car.y, w, h }, actors);
}

export function actorDepth(city, a) {
  const r = a.r || 0.35;
  let d = a.x + a.y + 0.01;
  // внутри здания: парный тест по стенам и мебели
  const ib = a._insideB;
  if (ib) {
    const it = getInterior(null, ib);
    for (const s of it.walls) {
      const sd = Math.max(
        ib.x + s.x1 + (ib.y + s.y1),
        ib.x + s.x2 + (ib.y + s.y2),
      );
      const horiz = s.y1 === s.y2;
      if ((horiz && a.y + r > ib.y + s.y1) || (!horiz && a.x + r > ib.x + s.x1))
        d = Math.max(d, sd + 0.01);
    }
    for (const f of it.furniture || []) {
      if (f.decorative) continue;
      const fd = ib.x + f.x + f.w + (ib.y + f.y + f.h);
      if (a.x + r > ib.x + f.x + f.w || a.y + r > ib.y + f.y + f.h)
        d = Math.max(d, fd + 0.01);
    }
  }
  return d;
}

function drawCorpse(ctx, c, SPR, toX, toY, zoom) {
  // павший зомби: кадр падения (если есть), затухание после 3 с
  const p = w2s(c.x, c.y);
  const alpha = c.t > 3 ? Math.max(0, 1 - (c.t - 3) / 3) : 1;
  ctx.save();
  ctx.globalAlpha = alpha;
  const kind =
    c.type === "boss" ? "matka" : c.type === "brute" ? "brute" : c.type;
  const fall = SPRTEX[`${kind}_fall`] || SPRTEX.zombie_fall;
  if (fall) {
    // в рост живого кадра (78) и зеркало по курсу зомби на момент смерти
    const h = 78 * zoom * (c.scale || 1) * (ZTYPES[c.type]?.fallScale || 1),
      w = h * (fall.width / fall.height);
    ctx.translate(toX(p.x), toY(p.y));
    if ((c.face || 1) < 0) ctx.scale(-1, 1);
    ctx.drawImage(fall, -w / 2, -h * 0.62, w, h);
  } else {
    ctx.translate(toX(p.x), toY(p.y));
    ctx.rotate(c.pose ? 1.45 : -1.45); // на бок
    ctx.scale(zoom * 0.9, zoom * 0.55); // сплющен к земле
    ctx.drawImage(SPR.zombie[0], -32, -88, 64, 96);
  }
  ctx.restore();
}

// tint-варианты спрайта зомби по типам (кэш рендера, не состояние игры)
const zTintCache = new Map();
function tintedZombie(img, tint) {
  let c = zTintCache.get(tint);
  if (!c) {
    c = mkCanvas(img.width, img.height);
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = tint;
    g.fillRect(0, 0, c.width, c.height);
    zTintCache.set(tint, c);
  }
  return c;
}

function drawStealthNoise(ctx, player, toX, toY, zoom) {
  const stealth = noiseProfile(player);
  if (!stealth.crouched && !stealth.moving) return 0;
  const p = w2s(player.x, player.y);
  ctx.save();
  ctx.setLineDash([5 * zoom, 4 * zoom]);
  ctx.strokeStyle = stealth.sprinting
    ? "rgba(255,98,66,0.45)"
    : stealth.crouched
      ? "rgba(166,232,60,0.35)"
      : "rgba(236,229,208,0.22)";
  ctx.lineWidth = zoom;
  ctx.beginPath();
  ctx.ellipse(
    toX(p.x),
    toY(p.y),
    stealth.noiseRadius * 32 * zoom,
    stealth.noiseRadius * 16 * zoom,
    0,
    0,
    7,
  );
  ctx.stroke();
  ctx.restore();
  return 1;
}

function drawActor(
  ctx,
  a,
  SPR,
  toX,
  toY,
  zoom,
  isPlayer,
  combat = null,
  aim = null,
  gait = "standstep",
) {
  const p = w2s(a.x, a.y);
  const zt = isPlayer ? null : ZTYPES[a.type || "walker"];
  const scale = zt?.scale ?? 1;
  ctx.fillStyle = "rgba(16,20,26,0.35)";
  ctx.beginPath();
  ctx.ellipse(toX(p.x), toY(p.y), 14 * zoom * scale, 6 * zoom * scale, 0, 0, 7);
  ctx.fill();
  // кадр отпускания тетивы briefly после выстрела, затем натяжение/стойка
  const bowSprite =
    isPlayer &&
    ((combat?.releaseT > 0 && SPRTEX.survivor_bow_release) ||
      (combat?.bowDrawing && SPRTEX.survivor_bow_draw));
  const attackFrame =
    isPlayer && combat?.swingT > 0
      ? PLAYER_ATTACK_FRAMES[combat.swingWeapon]
      : null;
  const attackSprite = attackFrame && SPRTEX[attackFrame.key];
  // покадровые наборы по типам врагов; без уникального набора — ходок
  const enemyKind = a.type === "boss" ? "matka" : a.type;
  const zKind =
    !isPlayer &&
    ["runner", "brute", "matka"].includes(enemyKind) &&
    SPRTEX[enemyKind]
      ? enemyKind
      : "zombie";
  const zState = !isPlayer
    ? a.hurtT > 0
      ? "hurt"
      : a.attackT > 0
        ? "attack"
        : a.moving
          ? "walk"
          : null
    : null;
  const matkaWalkFrame =
    zKind === "matka" && zState === "walk" && SPRTEX.matka_walk_0
      ? SPRTEX[
          `matka_walk_${Math.floor((a.animT || 0) * 0.833) % MATKA_WALK_FRAMES}`
        ]
      : null;
  const zSprite =
    matkaWalkFrame ||
    (zState
      ? SPRTEX[zKind + "_" + zState] || SPRTEX["zombie_" + zState]
      : null);
  const base =
    bowSprite ||
    attackSprite ||
    zSprite ||
    SPRTEX[isPlayer ? "survivor" : zKind] ||
    SPRTEX.zombie;
  const img =
    base && zt?.tint && zKind === "zombie" ? tintedZombie(base, zt.tint) : base;
  if (img) {
    const isBow =
      base === SPRTEX.survivor_bow_draw || base === SPRTEX.survivor_bow_release;
    const isAttack = !!attackSprite && base === attackSprite;
    // кадр бега бегуна нормализован по высоте контента к стойке и слегка
    // крупнее её: бег не должен «усаживать» силуэт
    const runK =
      zKind === "runner" && zState === "walk" ? (zt?.runScale ?? 1) : 1;
    const h = (isBow ? 96 : 78) * zoom * scale * runK; // ~2,4 м — читаемость важнее строгого масштаба (как в PZ)
    const w = h * (img.width / img.height);
    const aimPoint =
      isBow && aim
        ? w2s(aim.x, aim.y)
        : isAttack
          ? w2s(
              a.x + Math.cos(combat.swingAng),
              a.y + Math.sin(combat.swingAng),
            )
          : null;
    // профильные покадровые варианты смотрят по курсу движения, а не по прицелу
    const profile = gait === "frames" || gait === "standstep";
    const flip = aimPoint
      ? aimPoint.x < p.x
      : profile && a.moving
        ? (a.face || 1) < 0
        : false;
    // наборы кадров шага по направлениям: профиль / фронт / спина;
    // отсутствующий ассет → вертикальный ход деградирует в B, не в профиль
    const altFor = (im) =>
      im ? { img: im, w: h * (im.width / im.height), h } : null;
    const alts = isPlayer
      ? {
          side: altFor(SPRTEX.survivor_walk),
          front: altFor(SPRTEX.survivor_walk_front),
          back: altFor(SPRTEX.survivor_walk_back),
          dir: a.dir || "right",
        }
      : null;
    // походка: фаза от дистанции (walkPh), стоя — спрайт ровно;
    // при натяжении/отпускании лука походка не проигрывается — только поза
    // выпад корпуса при ударе ближнего боя (анимация удара, этап 53)
    let lx = 0,
      ly = 0;
    if (isPlayer && combat?.swingT > 0) {
      const t = 1 - combat.swingT / MELEE_SWING_TIME;
      const amt = Math.sin(Math.PI * t) * 0.3;
      const ox = Math.cos(combat.swingAng) * amt,
        oy = Math.sin(combat.swingAng) * amt;
      lx = (ox - oy) * 32 * zoom;
      ly = (ox + oy) * 16 * zoom;
    }
    ctx.save();
    ctx.translate(toX(p.x) + lx, toY(p.y) + ly);
    if (isPlayer && a.crouched) {
      ctx.translate(0, 8 * zoom);
      ctx.scale(1, 0.88);
    }
    if (flip) ctx.scale(-1, 1);
    let bob = 0;
    if (isBow || isAttack)
      ctx.drawImage(
        img,
        isAttack ? -w * attackFrame.anchorX : -w / 2,
        -h,
        w,
        h,
      );
    else
      bob = (GAITS[gait] || GAITS.bob)(
        ctx,
        img,
        w,
        h,
        zoom * scale,
        a.walkPh || 0,
        a.moving,
        alts,
      );
    // факел в руке игрока
    if (isPlayer && a.torch) {
      const fx = w * 0.32,
        fy = -h * 0.55 + bob;
      const f = 0.8 + 0.25 * Math.sin(a.animT * 9);
      ctx.fillStyle = "#c96a35";
      ctx.beginPath();
      ctx.moveTo(fx - 3 * zoom, fy);
      ctx.quadraticCurveTo(fx, fy - 10 * zoom * f, fx + 3 * zoom, fy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#ffb23e";
      ctx.beginPath();
      ctx.moveTo(fx - 1.5 * zoom, fy);
      ctx.quadraticCurveTo(fx, fy - 6 * zoom * f, fx + 1.5 * zoom, fy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  } else {
    ctx.drawImage(
      (isPlayer ? SPR.player : SPR.zombie)[a.pose],
      toX(p.x) - 32 * zoom,
      toY(p.y) - 88 * zoom,
      64 * zoom,
      96 * zoom,
    );
  }
}

// Подсветка цели (F6): outline — свечение силуэта (дефолт, свечение в
// depth-проходе), frame — уголки рамки. Подпись — над объектом.
function drawQuestMark(
  ctx,
  m,
  variant,
  now,
  zoom,
  toX,
  toY,
  W,
  H,
  player,
  withLabel,
) {
  const bcx = m.x + m.w / 2,
    bcy = m.y + m.h / 2;
  const dist = Math.hypot(player.x - bcx, player.y - bcy);
  const label = `${m.poi || "Цель"} · ${Math.round(dist)} м`;
  const alpha = 0.55 + 0.3 * Math.sin(now * 4);
  const pg = w2s(bcx, bcy, 0);
  let dx = toX(pg.x),
    dy = toY(pg.y);
  const off = dx < 20 || dx > W - 20 || dy < 20 || dy > H - 20;
  if (off) {
    // стрелка к цели от центра экрана + подпись куда и сколько метров
    const cx = W / 2,
      cy = H / 2;
    const ang = Math.atan2(dy - cy, dx - cx);
    dx = cx + Math.cos(ang) * (Math.min(W, H) / 2 - 60);
    dy = cy + Math.sin(ang) * (Math.min(W, H) / 2 - 60);
    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(ang);
    ctx.fillStyle = "#ffb23e";
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(-7, -9);
    ctx.lineTo(-7, 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    if (withLabel) {
      ctx.font = `bold ${12 * zoom}px monospace`;
      ctx.textAlign = "center";
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = "rgba(10,12,9,0.8)";
      ctx.fillRect(dx - tw / 2 - 5, dy + 14, tw + 10, 18 * zoom);
      ctx.fillStyle = "#ffb23e";
      ctx.fillText(label, dx, dy + 27 * zoom);
      ctx.textAlign = "left";
    }
    return;
  }
  // здание: пульс по контуру footprint у земли (во всех вариантах)
  if (m.w > 2 || m.h > 2) {
    const c1 = w2s(m.x, m.y),
      c2 = w2s(m.x + m.w, m.y),
      c3 = w2s(m.x + m.w, m.y + m.h),
      c4 = w2s(m.x, m.y + m.h);
    ctx.strokeStyle = `rgba(255,178,62,${alpha})`;
    ctx.lineWidth = 2.5 * zoom;
    ctx.beginPath();
    ctx.moveTo(toX(c1.x), toY(c1.y));
    ctx.lineTo(toX(c2.x), toY(c2.y));
    ctx.lineTo(toX(c3.x), toY(c3.y));
    ctx.lineTo(toX(c4.x), toY(c4.y));
    ctx.closePath();
    ctx.stroke();
  }
  const spriteRect = () => {
    const w = 52 * zoom;
    const h = m.sprite ? w * (m.sprite.height / m.sprite.width) : 40 * zoom;
    return { w, h, x0: dx - w / 2, y0: dy - h };
  };
  if (variant === "frame") {
    let x0, y0, x1, y1;
    if (m.npc) {
      x0 = dx - 20 * zoom;
      x1 = dx + 20 * zoom;
      y0 = dy - 78 * zoom;
      y1 = dy;
    } else if (m.sprite) {
      const r = spriteRect();
      x0 = r.x0;
      y0 = r.y0;
      x1 = r.x0 + r.w;
      y1 = dy;
    } else {
      const cs = [
        w2s(m.x, m.y),
        w2s(m.x + m.w, m.y),
        w2s(m.x + m.w, m.y + m.h),
        w2s(m.x, m.y + m.h),
      ].map((c) => [toX(c.x), toY(c.y)]);
      x0 = Math.min(...cs.map((c) => c[0]));
      x1 = Math.max(...cs.map((c) => c[0]));
      y1 = Math.max(...cs.map((c) => c[1]));
      y0 = toY(w2s(bcx, bcy, m.floors * 3).y);
    }
    const L = 9 * zoom;
    ctx.strokeStyle = `rgba(255,178,62,${alpha + 0.25})`;
    ctx.lineWidth = 2 * zoom;
    ctx.beginPath();
    for (const [cx, cy, sx, sy] of [
      [x0, y0, 1, 1],
      [x1, y0, -1, 1],
      [x0, y1, 1, -1],
      [x1, y1, -1, -1],
    ]) {
      ctx.moveTo(cx + sx * L, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + sy * L);
    }
    ctx.stroke();
    if (withLabel) {
      ctx.font = `bold ${11 * zoom}px monospace`;
      ctx.textAlign = "center";
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = "rgba(10,12,9,0.75)";
      ctx.fillRect(
        (x0 + x1) / 2 - tw / 2 - 4,
        y0 - 16 * zoom,
        tw + 8,
        14 * zoom,
      );
      ctx.fillStyle = "#ffb23e";
      ctx.fillText(label, (x0 + x1) / 2, y0 - 5 * zoom);
      ctx.textAlign = "left";
    }
  } else {
    // outline: свечение силуэта рисуется в depth-проходе на глубине объекта;
    // здесь только подпись над объектом (не сбоку и не высоко над ним)
    if (!withLabel) return;
    const y0 =
      (m.npc
        ? dy - 78 * zoom
        : m.sprite
          ? spriteRect().y0
          : toY(w2s(bcx, bcy, m.floors * 3).y)) -
      14 * zoom; // зазор над подсказкой E
    ctx.font = `bold ${11 * zoom}px monospace`;
    ctx.textAlign = "center";
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = "rgba(10,12,9,0.75)";
    ctx.fillRect(dx - tw / 2 - 4, y0 - 16 * zoom, tw + 8, 14 * zoom);
    ctx.fillStyle = "#ffb23e";
    ctx.fillText(label, dx, y0 - 5 * zoom);
    ctx.textAlign = "left";
  }
}

// props-ассеты: спрайт якорится низом по центру в точке земли
function drawGroundSprite(ctx, img, x, y, w, zoom, toX, toY, flip = false) {
  if (!img) return;
  const p = w2s(x, y);
  const h = w * (img.height / img.width);
  ctx.save();
  ctx.translate(toX(p.x), toY(p.y));
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(img, (-w / 2) * zoom, -h * zoom, w * zoom, h * zoom);
  ctx.restore();
}

function drawTent(ctx, x, y, col, toX, toY, zoom) {
  drawGroundSprite(
    ctx,
    col === "#6a6252" ? SPRTEX.tent_tan : SPRTEX.tent_olive,
    x,
    y,
    174,
    zoom,
    toX,
    toY,
  );
}

function drawCrate(ctx, x, y, toX, toY, zoom) {
  drawGroundSprite(ctx, SPRTEX.crate_wood, x, y, 52, zoom, toX, toY);
}

// баррикада базы: длинная ось спрайта вдоль Y; касательная вдоль X — зеркалим
function drawBarricade(ctx, x, y, flip, toX, toY, zoom) {
  drawGroundSprite(ctx, SPRTEX.barricade, x, y, 84, zoom, toX, toY, flip);
}

function drawFire(ctx, x, y, toX, toY, zoom, now) {
  // покадровый цикл ~6 к/с, когда кадры сгенерированы; иначе процедурное пламя
  const frames = [SPRTEX.fire_0, SPRTEX.fire_1, SPRTEX.fire_2].filter(Boolean);
  if (frames.length) {
    drawGroundSprite(
      ctx,
      frames[Math.floor(now * 6) % frames.length],
      x,
      y,
      40,
      zoom,
      toX,
      toY,
    );
    return;
  }
  const p = w2s(x, y, 0);
  const dx = toX(p.x),
    dy = toY(p.y);
  // брёвна
  ctx.strokeStyle = "#3a2e22";
  ctx.lineWidth = 3 * zoom;
  ctx.beginPath();
  ctx.moveTo(dx - 8 * zoom, dy - 2 * zoom);
  ctx.lineTo(dx + 8 * zoom, dy + 2 * zoom);
  ctx.moveTo(dx - 6 * zoom, dy + 3 * zoom);
  ctx.lineTo(dx + 7 * zoom, dy - 3 * zoom);
  ctx.stroke();
  // пламя с мерцанием
  const f = 0.8 + 0.25 * Math.sin(now * 9) + 0.1 * Math.sin(now * 23);
  const fh = 16 * zoom * f;
  ctx.fillStyle = "#c96a35";
  ctx.beginPath();
  ctx.moveTo(dx - 5 * zoom, dy);
  ctx.quadraticCurveTo(dx - 2 * zoom, dy - fh * 0.6, dx, dy - fh);
  ctx.quadraticCurveTo(dx + 3 * zoom, dy - fh * 0.5, dx + 5 * zoom, dy);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#ffb23e";
  ctx.beginPath();
  ctx.moveTo(dx - 2.5 * zoom, dy);
  ctx.quadraticCurveTo(dx, dy - fh * 0.55, dx + 2.5 * zoom, dy);
  ctx.closePath();
  ctx.fill();
}

function drawFlag(ctx, x, y, toX, toY, zoom) {
  const p = w2s(x, y, 0);
  const dx = toX(p.x),
    dy = toY(p.y);
  ctx.strokeStyle = "#3a2e22";
  ctx.lineWidth = 2 * zoom;
  ctx.beginPath();
  ctx.moveTo(dx, dy);
  ctx.lineTo(dx, dy - 40 * zoom);
  ctx.stroke();
  ctx.fillStyle = "#c96a35";
  ctx.beginPath();
  ctx.moveTo(dx, dy - 40 * zoom);
  ctx.lineTo(dx + 16 * zoom, dy - 35 * zoom);
  ctx.lineTo(dx, dy - 30 * zoom);
  ctx.closePath();
  ctx.fill();
}

function drawGarden(ctx, x, y, toX, toY, zoom) {
  const p = w2s(x, y, 0);
  const dx = toX(p.x),
    dy = toY(p.y);
  ctx.fillStyle = "#4a3a28";
  ctx.beginPath();
  ctx.ellipse(dx, dy, 20 * zoom, 10 * zoom, 0, 0, 7);
  ctx.fill();
  ctx.fillStyle = "#5a7a3a";
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.ellipse(dx + i * 10 * zoom, dy - 2 * zoom, 4 * zoom, 3 * zoom, 0, 0, 7);
    ctx.fill();
  }
}

export function survivorCommandHint(state) {
  if (state === "following") return "G — ждать";
  if (state === "waiting") return "G — следовать";
  return "E — помочь";
}

function drawSurvivor(ctx, survivor, player, toX, toY, zoom, R) {
  const p = w2s(survivor.x, survivor.y);
  const dx = toX(p.x);
  const dy = toY(p.y);
  if (survivor.state === "dead") {
    ctx.fillStyle = "rgba(70,38,34,0.8)";
    ctx.beginPath();
    ctx.ellipse(dx, dy, 24 * zoom, 8 * zoom, 0, 0, 7);
    ctx.fill();
    return;
  }
  const key =
    survivor.sprite === "survivor" ? "survivor" : `npc_${survivor.sprite}`;
  const img = SPRTEX[key] || SPRTEX.survivor;
  if (img) {
    const h = 78 * zoom;
    const w = h * (img.width / img.height);
    // походка как у игрока/зомби: standstep, курс зеркалится; стоя — ровно
    ctx.save();
    ctx.translate(dx, dy);
    if ((survivor.face || 1) < 0) ctx.scale(-1, 1);
    GAITS.standstep(
      ctx,
      img,
      w,
      h,
      zoom,
      survivor.walkPh || 0,
      survivor.moving,
      null,
    );
    ctx.restore();
  }
  if (survivor.swingT > 0)
    R.drawCalls += drawMeleeSwing(ctx, survivor, survivor, toX, toY, zoom);
  if (survivor.hurtT > 0) {
    ctx.strokeStyle = `rgba(224,67,56,${survivor.hurtT / 0.3})`;
    ctx.lineWidth = 2 * zoom;
    ctx.beginPath();
    ctx.ellipse(dx, dy, 17 * zoom, 7 * zoom, 0, 0, 7);
    ctx.stroke();
    R.drawCalls++;
  }
  const near = Math.hypot(player.x - survivor.x, player.y - survivor.y) < 6;
  if (near || survivor.hp < survivor.maxHp) {
    ctx.font = `${11 * zoom}px monospace`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#0a0c09";
    ctx.fillText(survivor.name, dx + 1, dy - 84 * zoom + 1);
    ctx.fillStyle = "#ece5d0";
    ctx.fillText(survivor.name, dx, dy - 84 * zoom);
    if (survivor.state !== "rescued") {
      const hint = survivorCommandHint(survivor.state);
      ctx.fillStyle = "#ffb23e";
      ctx.fillText(hint, dx, dy - 70 * zoom);
    }
  }
  if (survivor.hp < survivor.maxHp) {
    ctx.fillStyle = "#171a14";
    ctx.fillRect(dx - 18 * zoom, dy - 65 * zoom, 36 * zoom, 4 * zoom);
    ctx.fillStyle = "#c05a4a";
    ctx.fillRect(
      dx - 18 * zoom,
      dy - 65 * zoom,
      36 * zoom * (survivor.hp / survivor.maxHp),
      4 * zoom,
    );
  }
}

function drawStoryDoor(
  ctx,
  img,
  wx,
  wy,
  toX,
  toY,
  zoom,
  highlighted,
  now,
  R,
  label,
) {
  const p = w2s(wx, wy);
  ctx.save();
  if (highlighted) {
    const glow = getGlowSprite(R, img, 30, 70, zoom);
    ctx.globalAlpha = 0.6 + 0.25 * Math.sin(now * 4);
    ctx.setTransform(
      zoom,
      0.5 * zoom,
      0,
      zoom,
      toX(p.x) - 17 * zoom,
      toY(p.y) + 3 * zoom,
    );
    ctx.drawImage(glow.canvas, 2 - glow.pad, -72 - glow.pad);
    ctx.globalAlpha = 1;
  }
  ctx.setTransform(
    zoom,
    0.5 * zoom,
    0,
    zoom,
    toX(p.x) - 17 * zoom,
    toY(p.y) + 3 * zoom,
  );
  drawDoorLeaf(ctx, img);
  ctx.restore();
  if (label) {
    const x = toX(p.x);
    const y = toY(p.y) - 88 * zoom;
    ctx.font = `${11 * zoom}px monospace`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#0a0c09";
    ctx.fillText(`${label} · E`, x + 1, y + 1);
    ctx.fillStyle = "#ffd76a";
    ctx.fillText(`${label} · E`, x, y);
    ctx.textAlign = "left";
    R.drawCalls += 2;
  }
}

const STORY_BOOK_IDS = ["motel_registry", "police_log", "school_refusals"];

function drawStoryObject(ctx, object, nearest, toX, toY, zoom) {
  if (object.kind === "target") {
    const img = SPRTEX.training_dummy;
    if (img) drawGroundSprite(ctx, img, object.x, object.y, 52, zoom, toX, toY);
    else {
      const p = w2s(object.x, object.y);
      const dx = toX(p.x);
      const dy = toY(p.y);
      ctx.strokeStyle = "#5a4632";
      ctx.lineWidth = 4 * zoom;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(dx, dy - 54 * zoom);
      ctx.stroke();
      for (const [radius, color] of [
        [18, "#e8dfc2"],
        [12, "#a83a2a"],
        [5, "#e8dfc2"],
      ]) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(dx, dy - 58 * zoom, radius * zoom, 0, 7);
        ctx.fill();
      }
    }
    return;
  }
  if (object.kind === "cache" || object.kind === "barricade")
    drawCrate(ctx, object.x, object.y, toX, toY, zoom);
  // генератор: ассет когда сгенерирован, иначе процедурный бокс ниже
  const genSprite = object.kind === "generator" ? SPRTEX.generator : null;
  if (genSprite)
    drawGroundSprite(ctx, genSprite, object.x, object.y, 64, zoom, toX, toY);
  const docSprite =
    object.kind === "document"
      ? SPRTEX[
          STORY_BOOK_IDS.includes(object.id) ? "decor_books" : "decor_papers"
        ]
      : null;
  const radioSprite = object.kind === "radio" ? SPRTEX.story_radio : null;
  const p = w2s(
    object.x,
    object.y,
    object.kind === "document"
      ? 0.65
      : radioSprite
        ? object.spriteHeight || 0.55
        : 0.25,
  );
  const dx = toX(p.x);
  const dy = toY(p.y);
  if (docSprite) {
    const w = 32 * zoom;
    const h = w * (docSprite.height / docSprite.width);
    ctx.drawImage(docSprite, dx - w / 2, dy - h, w, h);
  }
  if (radioSprite) {
    const w = (object.spriteWidth || 42) * zoom;
    const h = w * (radioSprite.height / radioSprite.width);
    ctx.drawImage(radioSprite, dx - w / 2, dy - h, w, h);
  }
  const colors = {
    document: "#e8dfc2",
    radio: "#7a8a6a",
    generator: "#c96a35",
    door: "#9a6a42",
    gate: "#9a6a42",
    medical: "#c05a4a",
    bag: "#7a6a4a",
    keepsake: "#c9a06a",
    vehicle: "#8a9096",
    bed: "#7a8a9a",
  };
  if (!genSprite && !docSprite && !radioSprite) {
    ctx.fillStyle = colors[object.kind] || "#ffb23e";
    if (["cache", "barricade", "vehicle", "bed"].includes(object.kind)) {
      ctx.beginPath();
      ctx.arc(dx, dy - 16 * zoom, 5 * zoom, 0, 7);
      ctx.fill();
    } else {
      ctx.fillRect(dx - 6 * zoom, dy - 8 * zoom, 12 * zoom, 12 * zoom);
      ctx.fillStyle = "#1a1712";
      ctx.font = `bold ${9 * zoom}px monospace`;
      ctx.textAlign = "center";
      const glyph =
        object.kind === "medical"
          ? "+"
          : object.kind === "document"
            ? "≡"
            : object.kind === "radio"
              ? "~"
              : "!";
      ctx.fillText(glyph, dx, dy + 1 * zoom);
    }
  }
  if (nearest) {
    const labelOffset = docSprite || radioSprite ? 34 : 23;
    ctx.font = `${11 * zoom}px monospace`;
    ctx.fillStyle = "#0a0c09";
    ctx.fillText(`${object.name} · E`, dx + 1, dy - labelOffset * zoom + 1);
    ctx.fillStyle = "#ffd76a";
    ctx.fillText(`${object.name} · E`, dx, dy - labelOffset * zoom);
    ctx.textAlign = "left";
  }
}

function drawCampResident(ctx, pos, key, toX, toY, zoom) {
  const img = SPRTEX[key];
  if (!img) return;
  const p = w2s(pos.x, pos.y);
  ctx.fillStyle = "rgba(16,20,26,0.35)";
  ctx.beginPath();
  ctx.ellipse(toX(p.x), toY(p.y), 12 * zoom, 5 * zoom, 0, 0, 7);
  ctx.fill();
  const h = 74 * zoom;
  const w = h * (img.width / img.height);
  ctx.drawImage(img, toX(p.x) - w / 2, toY(p.y) - h, w, h);
}

function drawCampNpc(ctx, c, def, player, toX, toY, zoom) {
  const x = c.x + 1,
    y = c.y + 1;
  const p = w2s(x, y);
  ctx.fillStyle = "rgba(16,20,26,0.35)";
  ctx.beginPath();
  ctx.ellipse(toX(p.x), toY(p.y), 14 * zoom, 6 * zoom, 0, 0, 7);
  ctx.fill();
  const spriteKey = {
    park: "npc_oleg",
    school: "npc_vera",
    police: "npc_sanych",
  }[c.id];
  const img = SPRTEX[spriteKey] || SPRTEX.survivor;
  if (img) {
    const h = 78 * zoom,
      w = h * (img.width / img.height);
    ctx.drawImage(img, toX(p.x) - w / 2, toY(p.y) - h, w, h);
  }
  if (Math.hypot(player.x - x, player.y - y) < 6) {
    ctx.font = `${11 * zoom}px monospace`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#0a0c09";
    ctx.fillText(def.npc.name, toX(p.x) + 1, toY(p.y) - 84 * zoom + 1);
    ctx.fillStyle = "#a6e83c";
    ctx.fillText(def.npc.name, toX(p.x), toY(p.y) - 84 * zoom);
    ctx.fillStyle = "#9a9478";
    ctx.fillText("E — лагерь", toX(p.x), toY(p.y) - 70 * zoom);
    ctx.textAlign = "left";
  }
}

export function playerInside(city, player) {
  const buildings = city.buildingGrid?.get(
    `${Math.floor(player.x / 16)},${Math.floor(player.y / 16)}`,
  );
  for (const b of buildings || [])
    if (
      player.x > b.x + 0.2 &&
      player.x < b.x + b.w - 0.2 &&
      player.y > b.y + 0.2 &&
      player.y < b.y + b.h - 0.2
    )
      return b;
  return null;
}
