// Бой (спроектирован заново для изометрии, не порт старой игры).
// Лук: ЛКМ удерживать — натяжение (0→1 за 0.8 с), отпустить — выстрел.
// Стрела летит в мировых координатах, тихая; шум слышат зомби в 8 м.
// Молотов: бросок по дуге, разрыв о препятствия и огненная зона с уроном по тикам.
// Зомби: кусают в контакте с кулдауном; урон игроку, спутникам и NPC; кровь; смерть.
import { mulberry32 } from "../core/rng.js";
import { TW, TH, ZH } from "../core/geo.js";
import { countItem, removeItem } from "./inventory.js";
import { damageEquipment, equipmentMods } from "./equipment.js";
import { ZTYPES } from "../data/zombies.js";
import { solidInteriorAt } from "../world/interiors.js";
import { moveActor } from "./actors.js";
import {
  MELEE_ARC,
  MELEE_TARGET_RADIUS,
  MELEE_SWING_TIME,
  WEAPONS,
} from "../data/weapons.js";

let rng = mulberry32(7);
export function initCombat(seed) {
  rng = mulberry32(seed * 17 + 3);
}

export function createCombat() {
  return {
    playerHp: 100,
    playerMaxHp: 100,
    arrows: [], // {x, y, dx, dy, dist, alive}
    throwables: [], // {x, y, h, sx, sy, tx, ty, t, duration, level}
    fires: [], // {x, y, level, radius, t, duration, nextTick}
    blood: [], // {x, y, r, t}
    corpses: [], // {x, y, t, pose, type, face, scale}
    debris: [], // {x, y, vx, vy, t, col} — обломки снесённых объектов
    bowCharge: 0, // 0..1
    bowDrawing: false,
    releaseT: 0, // кадр отпускания тетивы после выстрела
    stuck: [], // {x, y, dx, dy, t, ttl} — воткнутые в мир стрелы
    meleeCd: 0, // кулдаун ближнего удара
    throwCd: 0, // кулдаун метательного оружия
    gunCd: 0, // кулдаун огнестрела (этап 101)
    tracers: [], // {x1, y1, x2, y2, t, ttl} — трассеры выстрелов
    swingT: 0, // анимация замаха
    swingAng: 0, // курсор удара (мировой угол)
    swingRange: 0, // дальность выполненного удара для рендера
    hurtFlash: 0,
    shake: 0,
    dead: false,
    deadT: 0,
    kills: 0,
  };
}

export const FLIGHT_H = 0.9; // высота полёта стрелы, м (и прицеливания)
const BOW_CHARGE_TIME = 0.8;
const ARROW_SPEED = 35; // м/с
const ARROW_RANGE = 26; // м
const ZOMBIE_ATTACK_CD = 1.2;

// цель в мировых координатах от мыши: инверсия на высоте полёта стрелы,
// а не на земле — иначе прицел в тело зомби систематически уводит стрелу вверх.
export function screenToWorld(mx, my, camS, W, H, zoom) {
  const sx = (mx - W / 2) / zoom + camS.x;
  const sy = (my - H / 2) / zoom + camS.y + FLIGHT_H * ZH;
  return { x: sx / TW + sy / TH, y: sy / TH - sx / TW };
}

// земля под курсором: точка броска не смещена на высоту тела, как прицел лука
export function screenToGround(mx, my, camS, W, H, zoom) {
  const sx = (mx - W / 2) / zoom + camS.x;
  const sy = (my - H / 2) / zoom + camS.y;
  return { x: sx / TW + sy / TH, y: sy / TH - sx / TW };
}

export function updateCombat(
  C,
  city,
  player,
  aim,
  dt,
  now,
  protectedFlag = false,
  mods = null,
  survivors = [],
  npcs = [],
  equipment = null,
) {
  if (C.dead) {
    C.deadT += dt;
    return;
  }
  // натяжение лука (ловкость ускоряет)
  if (C.bowDrawing)
    C.bowCharge = Math.min(
      1,
      C.bowCharge + dt / (BOW_CHARGE_TIME * (mods?.chargeK ?? 1)),
    );
  // стрелы: подшаги ≤0,25 м — тонкие стены не проскакиваются за кадр
  const level = player.floor || 0;
  for (const a of C.arrows) {
    if (!a.alive) continue;
    const move = ARROW_SPEED * dt;
    const n = Math.max(1, Math.ceil(move / 0.25));
    const sx = (a.dx * move) / n,
      sy = (a.dy * move) / n;
    for (let i = 0; i < n && a.alive; i++) {
      const nx = a.x + sx,
        ny = a.y + sy;
      a.dist += move / n;
      // стены и перегородки с проёмами дверей/разбитых окон; внутри здания
      // стрела летит свободно, пока не упёрлась в стену или мебель
      if (
        a.dist > ARROW_RANGE ||
        solidInteriorAt(city, nx, ny, 0.05, level, true)
      ) {
        a.alive = false;
        // воткнулась в стену/предмет — остаётся торчать (не на излёте дистанции)
        if (a.dist <= ARROW_RANGE)
          C.stuck.push({ x: nx, y: ny, dx: a.dx, dy: a.dy, t: 0, ttl: 30 });
        break;
      }
      // попадание: отрезок стрелы (на высоте 0,9 м) против экранного силуэта
      // зомби (колонка от ног до головы) — целимся в тело, а не в ноги
      for (const z of city.zombies) {
        if (z.dead) continue;
        if ((z.floor || 0) !== level) continue;
        const zs = ZTYPES[z.type || "walker"].scale;
        const zx = (z.x - z.y) * (TW / 2),
          zy = (z.x + z.y) * (TH / 2);
        const ax = (a.x - a.y) * (TW / 2),
          ay = (a.x + a.y) * (TH / 2) - FLIGHT_H * ZH;
        const bx = (nx - ny) * (TW / 2),
          by = (nx + ny) * (TH / 2) - FLIGHT_H * ZH;
        if (
          segHitsRect(
            ax,
            ay,
            bx,
            by,
            zx - 16 * zs,
            zy - 74 * zs,
            zx + 16 * zs,
            zy,
          )
        ) {
          a.alive = false;
          C.onHit?.();
          // стрела остаётся в теле зомби (движется вместе с ним), временно
          (z.arrows ||= []).push({
            dx: a.dx,
            dy: a.dy,
            ox: nx - z.x,
            oy: ny - z.y,
            t: 0,
            ttl: 8,
          });
          hurtZombie(
            C,
            z,
            Math.round((34 + Math.floor(rng() * 17)) * (mods?.bowDmgK ?? 1)),
            a,
          );
          break;
        }
      }
      if (a.alive)
        for (const target of city.trainingTargets || []) {
          const zx = (target.x - target.y) * (TW / 2);
          const zy = (target.x + target.y) * (TH / 2);
          const ax = (a.x - a.y) * (TW / 2);
          const ay = (a.x + a.y) * (TH / 2) - FLIGHT_H * ZH;
          const bx = (nx - ny) * (TW / 2);
          const by = (nx + ny) * (TH / 2) - FLIGHT_H * ZH;
          if (!segHitsRect(ax, ay, bx, by, zx - 18, zy - 72, zx + 18, zy))
            continue;
          a.alive = false;
          C.stuck.push({ x: nx, y: ny, dx: a.dx, dy: a.dy, t: 0, ttl: 30 });
          C.onPractice?.("bow", target, Math.round(34 * (mods?.bowDmgK ?? 1)));
          break;
        }
      a.x = nx;
      a.y = ny;
    }
  }
  C.arrows = C.arrows.filter((a) => a.alive);
  updateThrowables(C, city, player, dt);
  // Без временных массивов: полный городской список проходится каждый кадр.
  for (const z of city.zombies) {
    if (z.dead) continue;
    if (
      Math.abs(z.x - player.x) + Math.abs(z.y - player.y) > 80 &&
      !survivors.some(
        (s) =>
          !s.hidden &&
          ["following", "waiting"].includes(s.state) &&
          Math.abs(z.x - s.x) + Math.abs(z.y - s.y) <= 80,
      )
    )
      continue;
    let victim = null;
    let victimKey = null;
    let victimIsPlayer = false;
    let victimIsNpc = false;
    let distance = Infinity;
    if (!protectedFlag && (z.floor || 0) === (player.floor || 0)) {
      victim = player;
      victimKey = "player";
      victimIsPlayer = true;
      distance = Math.hypot(z.x - player.x, z.y - player.y);
    }
    for (const survivor of survivors) {
      if (survivor.hidden || !["following", "waiting"].includes(survivor.state))
        continue;
      if ((z.floor || 0) !== (survivor.floor || 0)) continue;
      const d = Math.hypot(z.x - survivor.x, z.y - survivor.y);
      if (d < distance) {
        victim = survivor;
        victimKey = survivor.id;
        victimIsPlayer = false;
        victimIsNpc = false;
        distance = d;
      }
    }
    for (const n of npcs) {
      if (n.hidden || (z.floor || 0) !== (n.floor || 0)) continue;
      const d = Math.hypot(z.x - n.x, z.y - n.y);
      if (d < distance) {
        victim = n;
        victimKey = `npc:${n.id}`;
        victimIsPlayer = false;
        victimIsNpc = true;
        distance = d;
      }
    }
    if (victim && distance < 0.7) {
      z.attackCd = (z.attackCd || 0) - dt;
      if (z.attackCd <= 0 && !z.winding) {
        z.winding = true;
        z.hitDelay = 0.45;
        z.attackT = 0.45;
        z.attackTarget = victimKey;
      }
      const push = 0.4 * dt;
      if (!victimIsNpc)
        moveActor(
          city,
          victim,
          ((victim.x - z.x) / Math.max(distance, 0.01)) * push,
          ((victim.y - z.y) / Math.max(distance, 0.01)) * push,
        );
    }
    if (z.winding) {
      z.hitDelay -= dt;
      if (z.hitDelay <= 0) {
        z.winding = false;
        z.attackCd = ZOMBIE_ATTACK_CD;
        let current = null;
        let currentIsPlayer = false;
        let currentIsNpc = false;
        if (
          z.attackTarget === "player" &&
          !protectedFlag &&
          (z.floor || 0) === (player.floor || 0)
        ) {
          current = player;
          currentIsPlayer = true;
        } else if (z.attackTarget?.startsWith("npc:")) {
          current =
            npcs.find(
              (n) =>
                `npc:${n.id}` === z.attackTarget &&
                !n.hidden &&
                (n.floor || 0) === (z.floor || 0),
            ) || null;
          currentIsNpc = !!current;
        } else {
          current =
            survivors.find(
              (s) =>
                s.id === z.attackTarget &&
                !s.hidden &&
                ["following", "waiting"].includes(s.state) &&
                (s.floor || 0) === (z.floor || 0),
            ) || null;
        }
        if (current) {
          const d = Math.hypot(z.x - current.x, z.y - current.y);
          if (d < 0.9) {
            const damage =
              ZTYPES[z.type || "walker"].dmg + Math.floor(rng() * 5);
            if (currentIsPlayer) {
              const biteDamage = equipment
                ? Math.max(
                    1,
                    Math.round(damage * equipmentMods(equipment).defense),
                  )
                : damage;
              C.playerHp -= biteDamage;
              if (equipment) damageEquipment(equipment);
              C.hurtFlash = 1;
              C.shake = 6;
              C.onHurt?.();
              if (!player.infected && rng() < 0.3) {
                player.infected = true;
                player.infectionStage = 1;
                player.infectionT = 0;
                C.onInfect?.();
              }
              if (C.playerHp <= 0) {
                C.playerHp = 0;
                C.dead = true;
                C.deadT = 0;
              }
            } else if (currentIsNpc) {
              current.hurtT = 0.3;
            } else {
              current.hurtT = 0.3;
              current.hp = Math.max(
                current.id === "nina" ? 1 : 0,
                current.hp - damage,
              );
              C.onSurvivorHurt?.(current);
              if (current.hp <= 0) {
                current.state = "dead";
                current.moving = false;
                C.onSurvivorDead?.(current);
              }
            }
          }
        }
      }
    }
  }
  // затухание эффектов
  C.hurtFlash = Math.max(0, C.hurtFlash - dt * 2.2);
  C.shake = Math.max(0, C.shake - dt * 18);
  C.noArrowsT = Math.max(0, (C.noArrowsT || 0) - dt);
  C.releaseT = Math.max(0, (C.releaseT || 0) - dt);
  C.meleeCd = Math.max(0, (C.meleeCd || 0) - dt);
  C.throwCd = Math.max(0, (C.throwCd || 0) - dt);
  C.gunCd = Math.max(0, (C.gunCd || 0) - dt);
  for (const tr of C.tracers) tr.t += dt;
  C.tracers = C.tracers.filter((tr) => tr.t < tr.ttl);
  C.swingT = Math.max(0, (C.swingT || 0) - dt);
  for (const s of C.stuck) s.t += dt;
  C.stuck = C.stuck.filter((s) => s.t < s.ttl);
  for (const z of city.zombies) {
    z.burnT = Math.max(0, (z.burnT || 0) - dt);
    if (z.arrows) {
      for (const s of z.arrows) s.t += dt;
      z.arrows = z.arrows.filter((s) => s.t < s.ttl);
    }
  }
  // кровь и трупы
  for (const b of C.blood) b.t += dt;
  C.blood = C.blood.filter((b) => b.t < 60);
  for (const c of C.corpses) c.t += dt;
  C.corpses = C.corpses.filter((c) => c.t < 6);
  for (const d of C.debris) {
    d.t += dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.vx *= 0.9;
    d.vy *= 0.9;
  }
  C.debris = C.debris.filter((d) => d.t < 0.8);
}

function killZombie(C, z, source, withBlood = true) {
  if (z.dead) return;
  z.dead = true;
  C.kills++;
  C.corpses.push({
    x: z.x,
    y: z.y,
    t: 0,
    pose: rng() < 0.5 ? 0 : 1,
    type: z.type || "walker",
    face: z.face || 1,
    scale: ZTYPES[z.type || "walker"].scale,
  });
  if (withBlood) C.blood.push({ x: z.x, y: z.y, r: 1.1 + rng() * 0.5, t: 0 });
  C.onKill?.(source, z);
}

function hurtZombie(C, z, dmg, arrow) {
  z.hp = (z.hp ?? ZTYPES.walker.hp) - dmg;
  z.hurtT = 0.3; // кадр получения урона
  // отброс по направлению стрелы (громилы и Матка почти не сдвигаются)
  const knock = 0.35 * ZTYPES[z.type || "walker"].knock;
  z.x += arrow.dx * knock;
  z.y += arrow.dy * knock;
  // зомби слышит/чует и идёт к источнику
  z.tx = arrow.x - arrow.dx * 2;
  z.ty = arrow.y - arrow.dy * 2;
  z.retarget = 0;
  C.blood.push({ x: z.x, y: z.y, r: 0.5 + rng() * 0.5, t: 0 });
  if (z.hp <= 0) killZombie(C, z, "arrow");
}

// отрезок против AABB (Liang-Barsky): экранный силуэт зомби
function segHitsRect(x1, y1, x2, y2, rx0, ry0, rx1, ry1) {
  let t0 = 0,
    t1 = 1;
  const dx = x2 - x1,
    dy = y2 - y1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - rx0, rx1 - x1, y1 - ry0, ry1 - y1];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return true;
}

// Бросок в точку на земле; слишком дальняя цель ограничивается дальностью оружия.
export function throwTarget(player, aim, range = WEAPONS.molotov.range) {
  const dx = aim.x - player.x,
    dy = aim.y - player.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.001) return { x: player.x + 0.75, y: player.y, distance: 0.75 };
  const distance = Math.max(0.75, Math.min(range, d));
  return {
    x: player.x + (dx / d) * distance,
    y: player.y + (dy / d) * distance,
    distance,
  };
}

export function throwMolotov(C, player, aim, inv, city) {
  const weapon = WEAPONS.molotov;
  if (C.dead || C.throwCd > 0 || countItem(inv, "molotov") < 1) return false;
  const target = throwTarget(player, aim, weapon.range);
  removeItem(inv, "molotov", 1);
  C.throwCd = weapon.cd;
  C.throwables.push({
    id: "molotov",
    x: player.x,
    y: player.y,
    h: 0.35,
    sx: player.x,
    sy: player.y,
    tx: target.x,
    ty: target.y,
    distance: target.distance,
    t: 0,
    duration: Math.max(0.25, target.distance / weapon.speed),
    floor: player.floor || 0,
  });
  C.onThrow?.("molotov");
  return true;
}

// отвлекающий бросок (этап 103): камень летит по дуге и шумит в точке
// приземления, уводя зомби от игрока. Без урона/огня.
export function throwStone(C, player, aim, inv, city) {
  const weapon = WEAPONS.stone;
  if (C.dead || C.throwCd > 0 || countItem(inv, "stone") < 1) return false;
  const target = throwTarget(player, aim, weapon.range);
  removeItem(inv, "stone", 1);
  C.throwCd = weapon.cd;
  C.throwables.push({
    id: "stone",
    x: player.x,
    y: player.y,
    h: 0.35,
    sx: player.x,
    sy: player.y,
    tx: target.x,
    ty: target.y,
    distance: target.distance,
    t: 0,
    duration: Math.max(0.25, target.distance / weapon.speed),
    floor: player.floor || 0,
  });
  C.onThrow?.("stone");
  return true;
}

function distractionNoise(C, city, p, x, y) {
  const weapon = WEAPONS.stone;
  for (const z of city.zombies) {
    if (z.dead || (z.floor || 0) !== p.floor) continue;
    if (Math.hypot(z.x - x, z.y - y) < weapon.noise) {
      z.tx = x;
      z.ty = y;
      z.retarget = 0;
      z.alertT = 6;
      z.propagated = false;
    }
  }
  C.onDistraction?.(x, y);
}

function hurtZombieFire(C, z, dmg) {
  if (z.dead) return;
  z.hp = (z.hp ?? ZTYPES.walker.hp) - dmg;
  z.hurtT = 0.3;
  z.burnT = 0.8;
  if (z.hp <= 0) killZombie(C, z, "fire", false);
}

function explodeMolotov(C, city, projectile, x, y) {
  const weapon = WEAPONS.molotov;
  const fire = {
    x,
    y,
    floor: projectile.floor,
    radius: weapon.radius,
    t: 0,
    duration: weapon.duration,
    nextTick: weapon.tick,
    seed: x * 0.7 + y * 1.3,
  };
  C.fires.push(fire);
  for (const z of city.zombies) {
    if (z.dead) continue;
    const d = Math.hypot(z.x - x, z.y - y);
    if ((z.floor || 0) === projectile.floor && d <= weapon.radius + 0.3)
      hurtZombieFire(C, z, weapon.impactDmg);
    if (!z.dead && d < weapon.noise) {
      z.tx = x;
      z.ty = y;
      z.retarget = 0;
      z.alertT = 6;
      z.propagated = false;
    }
  }
  C.onExplode?.(fire);
}

function hurtPlayerFire(C, player, dmg) {
  C.playerHp = Math.max(0, C.playerHp - dmg);
  C.hurtFlash = 1;
  C.shake = 4;
  C.onHurt?.();
  if (C.playerHp <= 0) {
    C.dead = true;
    C.deadT = 0;
  }
}

function updateThrowables(C, city, player, dt) {
  const weapon = WEAPONS.molotov;
  for (const p of C.throwables) {
    const step = Math.min(dt, p.duration - p.t);
    if (step <= 0) continue;
    const n = Math.max(1, Math.ceil((p.distance * (step / p.duration)) / 0.2));
    for (let i = 0; i < n && !p.spent; i++) {
      p.t = Math.min(p.duration, p.t + step / n);
      const k = p.t / p.duration;
      const nx = p.sx + (p.tx - p.sx) * k;
      const ny = p.sy + (p.ty - p.sy) * k;
      if (solidInteriorAt(city, nx, ny, 0.05, p.floor)) {
        p.spent = true;
        if (p.id === "stone") distractionNoise(C, city, p, p.x, p.y);
        else explodeMolotov(C, city, p, p.x, p.y);
        break;
      }
      p.x = nx;
      p.y = ny;
      p.h =
        0.35 * (1 - k) +
        Math.sin(Math.PI * k) * Math.min(3, 0.8 + p.distance * 0.1);
      if (k >= 1) {
        p.spent = true;
        if (p.id === "stone") distractionNoise(C, city, p, p.tx, p.ty);
        else explodeMolotov(C, city, p, p.tx, p.ty);
      }
    }
  }
  C.throwables = C.throwables.filter((p) => !p.spent);
  for (const f of C.fires) {
    f.t = Math.min(f.duration, f.t + dt);
    while (f.nextTick <= f.t) {
      for (const z of city.zombies) {
        if (z.dead || (z.floor || 0) !== f.floor) continue;
        if (Math.hypot(z.x - f.x, z.y - f.y) <= f.radius + 0.3)
          hurtZombieFire(C, z, weapon.burnDmg);
      }
      if (
        (player.floor || 0) === f.floor &&
        Math.hypot(player.x - f.x, player.y - f.y) <= f.radius
      )
        hurtPlayerFire(C, player, weapon.burnDmg);
      f.nextTick += weapon.tick;
    }
  }
  C.fires = C.fires.filter((f) => f.t < f.duration);
}

// выстрел при отпускании ЛКМ; стрелы расходуются из инвентаря.
// Возвращает true, если стрела ушла (для XP стрельбы).
export function releaseBow(C, player, aim, inv, city, mods = null) {
  if (!C.bowDrawing) return false;
  C.bowDrawing = false;
  if (C.bowCharge < 0.15) {
    C.bowCharge = 0;
    return false; // слабый спуск — не стреляем
  }
  if (countItem(inv, "arrow") < 1) {
    C.bowCharge = 0;
    C.noArrowsT = 1.2; // подсказка «нет стрел»
    return false;
  }
  removeItem(inv, "arrow", 1);
  const dx = aim.x - player.x,
    dy = aim.y - player.y;
  const d = Math.hypot(dx, dy) || 1;
  const spread = (1 - C.bowCharge) * 0.12 * (mods?.spreadK ?? 1);
  const ang = Math.atan2(dy, dx) + (rng() - 0.5) * spread;
  // вылет из лука: смещение от центра игрока к цели (а не из-под ног)
  C.arrows.push({
    x: player.x + (dx / d) * 0.45,
    y: player.y + (dy / d) * 0.45,
    dx: Math.cos(ang),
    dy: Math.sin(ang),
    dist: 0,
    alive: true,
  });
  C.bowCharge = 0;
  C.releaseT = 0.2; // кадр отпускания тетивы
  // шум: зомби в 8 м слышат и идут
  for (const z of city.zombies) {
    if (z.dead) continue;
    if (Math.hypot(z.x - player.x, z.y - player.y) < 8) {
      z.tx = player.x;
      z.ty = player.y;
      z.retarget = 0;
      z.alertT = 6;
      z.propagated = false;
    }
  }
  return true;
}

export function hitZombieMelee(
  C,
  attacker,
  z,
  weapon,
  source,
  damage = weapon.dmg,
) {
  const dx = z.x - attacker.x,
    dy = z.y - attacker.y;
  const d = Math.hypot(dx, dy);
  z.hp = (z.hp ?? ZTYPES.walker.hp) - damage;
  z.hurtT = 0.3;
  const knock = weapon.knock * ZTYPES[z.type || "walker"].knock;
  z.x += (dx / Math.max(d, 0.01)) * knock;
  z.y += (dy / Math.max(d, 0.01)) * knock;
  z.tx = attacker.x;
  z.ty = attacker.y;
  z.retarget = 0;
  z.alertT = 6;
  z.propagated = false;
  C.blood.push({ x: z.x, y: z.y, r: 0.5 + rng() * 0.5, t: 0 });
  if (z.hp > 0) return false;
  killZombie(C, z, source);
  return true;
}

// ближний удар дугой перед игроком (кулаки/бита/нож). Возвращает число задетых.
// Шум привлекает зомби в радиусе weapon.noise; отброс зависит от типа зомби.
export function meleeAttack(C, player, aim, city, weapon, mods = null) {
  if (C.dead || C.meleeCd > 0) return 0;
  C.meleeCd = weapon.cd;
  C.swingT = MELEE_SWING_TIME;
  C.swingWeapon = weapon.id;
  C.swingRange = weapon.range;
  // износ оружия (этап 102): сломанное бьёт вполовину
  const wearK = (player.wear?.[weapon.id] ?? 100) > 0 ? 1 : 0.5;
  if (player.wear && weapon.id in player.wear)
    player.wear[weapon.id] = Math.max(0, player.wear[weapon.id] - 1);
  const ang = Math.atan2(aim.y - player.y, aim.x - player.x);
  C.swingAng = ang;
  const lvl = player.floor || 0;
  let hits = 0;
  for (const z of city.zombies) {
    if (z.dead || (z.floor || 0) !== lvl) continue;
    const dx = z.x - player.x,
      dy = z.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d > weapon.range + MELEE_TARGET_RADIUS) continue;
    let da = Math.abs(Math.atan2(dy, dx) - ang);
    if (da > Math.PI) da = 2 * Math.PI - da;
    if (da > MELEE_ARC) continue;
    const dmg = Math.round(weapon.dmg * (mods?.meleeDmgK ?? 1) * wearK);
    hitZombieMelee(C, player, z, weapon, "melee", dmg);
    hits++;
  }
  for (const target of city.trainingTargets || []) {
    const dx = target.x - player.x;
    const dy = target.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d > weapon.range + MELEE_TARGET_RADIUS) continue;
    let da = Math.abs(Math.atan2(dy, dx) - ang);
    if (da > Math.PI) da = 2 * Math.PI - da;
    if (da > MELEE_ARC) continue;
    hits++;
    C.onPractice?.(
      weapon.id,
      target,
      Math.round(weapon.dmg * (mods?.meleeDmgK ?? 1)),
    );
  }
  for (const z of city.zombies) {
    if (z.dead) continue;
    if (Math.hypot(z.x - player.x, z.y - player.y) < weapon.noise) {
      z.tx = player.x;
      z.ty = player.y;
      z.retarget = 0;
      z.alertT = 6;
      z.propagated = false;
    }
  }
  return hits;
}

// выстрел огнестрела (этап 101): hitscan по клику, тратит патроны, громкий шум.
// Возвращает true, если выстрел ушёл (для XP стрельбы).
export function fireGun(C, player, aim, inv, city, weapon, mods = null) {
  if (C.dead || C.gunCd > 0) return false;
  if (countItem(inv, weapon.ammo) < 1) {
    C.noArrowsT = 1.2; // общий индикатор «нет боеприпасов»
    return false;
  }
  C.gunCd = weapon.cd;
  removeItem(inv, weapon.ammo, 1);
  // износ ствола (этап 102): сломанный пистолет бьёт вполовину
  const gunWear = player.wear?.[weapon.id] ?? 100;
  if (player.wear)
    player.wear[weapon.id] = Math.max(0, (player.wear[weapon.id] ?? 100) - 1);
  const lvl = player.floor || 0;
  const dx = aim.x - player.x,
    dy = aim.y - player.y;
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d,
    uy = dy / d;
  const range = weapon.range;
  let hx = player.x + ux * range,
    hy = player.y + uy * range;
  let hitZ = null;
  const steps = Math.ceil(range / 0.25);
  for (let i = 1; i <= steps && !hitZ; i++) {
    const t = (i / steps) * range;
    const nx = player.x + ux * t,
      ny = player.y + uy * t;
    if (solidInteriorAt(city, nx, ny, 0.05, lvl, true)) {
      hx = nx;
      hy = ny;
      break;
    }
    for (const z of city.zombies) {
      if (z.dead || (z.floor || 0) !== lvl) continue;
      const zs = ZTYPES[z.type || "walker"].scale;
      const zx = (z.x - z.y) * (TW / 2),
        zy = (z.x + z.y) * (TH / 2);
      const ax = (player.x - player.y) * (TW / 2),
        ay = (player.x + player.y) * (TH / 2) - FLIGHT_H * ZH;
      const bx = (nx - ny) * (TW / 2),
        by = (nx + ny) * (TH / 2) - FLIGHT_H * ZH;
      if (
        segHitsRect(
          ax,
          ay,
          bx,
          by,
          zx - 16 * zs,
          zy - 74 * zs,
          zx + 16 * zs,
          zy,
        )
      ) {
        hitZ = z;
        hx = nx;
        hy = ny;
        break;
      }
    }
  }
  C.tracers.push({
    x1: player.x,
    y1: player.y,
    x2: hx,
    y2: hy,
    t: 0,
    ttl: 0.12,
  });
  C.releaseT = 0.15; // кадр выстрела
  if (hitZ) {
    C.onHit?.();
    const wearK = gunWear > 0 ? 1 : 0.5;
    hurtZombie(C, hitZ, Math.round(weapon.dmg * (mods?.gunDmgK ?? 1) * wearK), {
      dx: ux,
      dy: uy,
      x: hx,
      y: hy,
    });
  }
  // громкий выстрел привлекает зомби (цена огневой мощи)
  for (const z of city.zombies) {
    if (z.dead) continue;
    if (Math.hypot(z.x - player.x, z.y - player.y) < weapon.noise) {
      z.tx = player.x;
      z.ty = player.y;
      z.retarget = 0;
      z.alertT = 6;
      z.propagated = false;
    }
  }
  C.onShot?.(weapon.id);
  return true;
}

export function respawn(C, player, spawnX, spawnY) {
  C.playerHp = C.playerMaxHp;
  C.dead = false;
  C.deadT = 0;
  C.hurtFlash = 0;
  player.x = spawnX;
  player.y = spawnY;
}
