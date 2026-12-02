// Машины (спроектировано заново): посадка/высадка, вождение (W газ, S тормоз/задний,
// A/D руль), топливо в литрах, таран зомби, урон машине, багажник (отдельное хранилище).
// Битые (wreck) — недвижимы, это пропсы.
import {
  solidRectAt,
  solidHitAt,
  buildSolidIndex,
  syncCarSolid,
  carDims,
  carCenter,
  CAR_LEN,
} from "../world/cityGen.js";
import { ZTYPES } from "../data/zombies.js";
import { clamp } from "../core/rng.js";
import {
  ACCEL,
  MAX_SPEED,
  BRAKE,
  DRAG,
  STEER,
  FUEL_PER_M,
  TANK,
  RAM_KILL_SPEED,
  RAM_PUSH_SPEED,
  ENGINE_NOISE_BASE,
  ENGINE_NOISE_K,
  CAR_CHEW_DPS,
} from "../data/vehicleParams.js";

export function initVehicles(city) {
  city.cars.forEach((c, i) => {
    c.uid = c.storyId ? `car:${c.storyId}` : `car:g1:${i}`;
    c.vid = i;
    c.fuel = c.wreck ? 0 : 6 + ((i * 7) % 30);
    c.hp = c.wreck ? 0 : 100;
    c.heading = c.axis === "x" ? 0 : Math.PI / 2;
    c.v = 0;
    // тип кузова без трат rng генерации: детерминированно по индексу,
    // ~18% фургонов (явный kind из генератора имеет приоритет)
    c.kind ??= (i * 7919) % 100 < 18 ? "van" : "sedan";
    c.trunk = null; // слоты создаются при первом открытии
  });
}

export function nearestCar(city, x, y, r = 3, filter = null) {
  let best = null,
    bd = r + 1.5; // центр машины до 2,2 м от края — радиус от центра
  for (const c of city.cars) {
    if (filter && !filter(c)) continue;
    const cc = carCenter(c);
    const d = Math.hypot(cc.x - x, cc.y - y);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}

export function enterCar(state, car, player) {
  state.inCar = car;
  state.lastCar = car;
  const cc = carCenter(car);
  player.x = cc.x;
  player.y = cc.y;
}

// высадка: первый свободный борт; если все заняты — кольцевой поиск до 6 м
export function exitCar(city, state, player) {
  const car = state.inCar;
  if (!car) return;
  const { w, h } = carDims(car);
  const cc = carCenter(car);
  const candidates = [
    { x: car.x - 1, y: cc.y },
    { x: car.x + w + 1, y: cc.y },
    { x: cc.x, y: car.y - 1 },
    { x: cc.x, y: car.y + h + 1 },
  ];
  // кольцевой запасной поиск вокруг центра
  for (const ring of [3, 4, 5, 6])
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2;
      candidates.push({
        x: cc.x + Math.cos(ang) * ring,
        y: cc.y + Math.sin(ang) * ring,
      });
    }
  const spot =
    candidates.find((s) => !solidRectAt(city, s.x, s.y, 0.5)) || candidates[0];
  player.x = spot.x;
  player.y = spot.y;
  car.v = 0;
  state.inCar = null;
}

export function updateVehicle(
  city,
  car,
  keys,
  player,
  combat,
  dt,
  mods = null,
  onDrive = null,
  onWreck = null,
) {
  // газ/тормоз/руль (A — влево, D — вправо; при заднем ходу знак скорости сам
  // переворачивает отклик, как у настоящей машины)
  const fwd = keys.KeyW ? 1 : 0,
    back = keys.KeyS ? 1 : 0;
  const steer = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  if (car.fuel <= 0) {
    car.v *= Math.max(0, 1 - DRAG * dt * 3);
  } else {
    if (fwd)
      car.v = Math.min(MAX_SPEED, car.v + ACCEL * (mods?.accelK ?? 1) * dt);
    if (back) car.v = Math.max(-MAX_SPEED * 0.4, car.v - BRAKE * dt);
  }
  car.v *= Math.max(0, 1 - DRAG * dt * (fwd || back ? 0.25 : 1.2));
  const previousX = car.x;
  const previousY = car.y;
  const previousDims = carDims(car);
  if (Math.abs(car.v) > 0.2) {
    const before = carDims(car);
    car.heading +=
      steer *
      STEER *
      (mods?.steerK ?? 1) *
      dt *
      Math.min(1, Math.abs(car.v) / 8) *
      Math.sign(car.v);
    // перепад доминирующей оси AABB: сохраняем центр машины
    const after = carDims(car);
    if (after.w !== before.w) {
      car.x += (before.w - after.w) / 2;
      car.y += (before.h - after.h) / 2;
    }
  }
  // движение с коллизией: зонд ТОЛЬКО по ходу движения (нос при вперёд,
  // корма при назад) — иначе задевшее носом препятствие не даёт отъехать назад
  const { w, h } = carDims(car);
  const hw = w / 2,
    hh = h / 2;
  const dx = Math.cos(car.heading) * car.v * dt,
    dy = Math.sin(car.heading) * car.v * dt;
  const cx = car.x + dx + hw,
    cy = car.y + dy + hh;
  const HL = CAR_LEN / 2,
    cosH = Math.cos(car.heading),
    sinH = Math.sin(car.heading);
  const dir = car.v >= 0 ? 1 : -1;
  const hit = solidHitAt(
    city,
    cx + dir * cosH * HL,
    cy + dir * sinH * HL,
    0.4,
    car,
  );
  // мелкие объекты (столбы/заборы/контейнеры/бочки/скамейки/покрышки) сносим на скорости
  const knockable =
    hit &&
    (hit.kind === "lamp" || hit.kind === "fence" || hit.kind === "prop") &&
    !hit.ref?.protected &&
    Math.abs(car.v) > 2.5;
  if (knockable) {
    hit.ref.dead = true;
    buildSolidIndex(city);
    car.hp = Math.max(0, car.hp - 2);
    car.v *= 0.8;
    combat.shake = Math.max(combat.shake, 4);
    combat.onKnock?.();
    const ox = hit.x + hit.w / 2,
      oy = hit.y + hit.h / 2;
    combat.debris = combat.debris || [];
    for (let i = 0; i < 5; i++)
      combat.debris.push({
        x: ox,
        y: oy,
        vx: (Math.random() - 0.5) * 6,
        vy: (Math.random() - 0.5) * 6,
        t: 0,
        col: hit.kind === "lamp" ? "#5f6466" : "#6a5a3a",
      });
    // шум сноса привлекает зомби
    for (const z of city.zombies) {
      if (!z.dead && Math.hypot(z.x - ox, z.y - oy) < 12) {
        z.tx = ox;
        z.ty = oy;
        z.alertT = 6;
        z.propagated = false;
      }
    }
  }
  if (hit && !knockable) {
    if (Math.abs(car.v) > 6) {
      car.hp = Math.max(0, car.hp - Math.abs(car.v));
      combat.shake = 8;
      combat.onCarHit?.();
    }
    // отскок только на скорости; на касании — просто стоп, чтобы не дёргаться
    car.v = Math.abs(car.v) > 1 ? -car.v * 0.25 : 0;
  } else {
    car.x += dx;
    car.y += dy;
    const meters = Math.abs(car.v) * dt;
    car.fuel = Math.max(0, car.fuel - meters * FUEL_PER_M * (mods?.fuelK ?? 1));
    onDrive?.(meters);
  }
  // таран зомби: убивает только на скорости; на малой — отталкивает (этап 98)
  const speed = Math.abs(car.v);
  for (const z of city.zombies) {
    if (z.dead) continue;
    if (Math.abs(z.x - cx) + Math.abs(z.y - cy) > 6) continue;
    const d = Math.hypot(z.x - cx, z.y - cy);
    if (d >= 2.2) continue;
    if (speed > RAM_KILL_SPEED) {
      z.hp = (z.hp ?? ZTYPES.walker.hp) - speed * 9 * (mods?.ramK ?? 1);
      combat.blood.push({ x: z.x, y: z.y, r: 1, t: 0 });
      if (z.hp <= 0) {
        z.dead = true;
        combat.kills++;
        combat.corpses.push({
          x: z.x,
          y: z.y,
          t: 0,
          pose: 1,
          type: z.type || "walker",
          face: z.face || 1,
          scale: ZTYPES[z.type || "walker"].scale,
        });
        combat.onKill?.("ram", z);
      }
      car.hp = Math.max(0, car.hp - 1.5);
      car.v *= 0.88;
      combat.shake = Math.max(combat.shake, 4);
    } else if (speed > RAM_PUSH_SPEED) {
      // отталкиваем зомби от курса, не убивая
      const nx = (z.x - cx) / (d || 1),
        ny = (z.y - cy) / (d || 1);
      z.x = clamp(z.x + nx * 1.5, 1, city.SIZE - 1);
      z.y = clamp(z.y + ny * 1.5, 1, city.SIZE - 1);
      z.alertT = 6;
      z.tx = cx;
      z.ty = cy;
      car.v *= 0.92;
    }
  }
  // шум двигателя привлекает зомби (радиус от скорости), пульс раз в 0.4 с
  car.noiseT = (car.noiseT || 0) - dt;
  const ccx = car.x + hw,
    ccy = car.y + hh;
  if (speed > 0.5 && car.noiseT <= 0) {
    car.noiseT = 0.4;
    const nr = ENGINE_NOISE_BASE + speed * ENGINE_NOISE_K;
    for (const z of city.zombies) {
      if (!z.dead && Math.hypot(z.x - ccx, z.y - ccy) < nr) {
        z.tx = ccx;
        z.ty = ccy;
        z.alertT = 6;
        z.propagated = false;
      }
    }
  }
  // стоящую машину зомби грызут (этап 98): урон от каждого рядом, hp/с
  if (speed < 1) {
    let near = 0;
    for (const z of city.zombies)
      if (!z.dead && Math.hypot(z.x - ccx, z.y - ccy) < 2.5) near++;
    if (near > 0) car.hp = Math.max(0, car.hp - near * CAR_CHEW_DPS * dt);
  }
  // ресурс кончился — остов; игрока выбрасывает (машина больше не укрытие)
  if (car.hp <= 0 && !car.wreck) {
    car.wreck = true;
    car.v = 0;
    onWreck?.();
  }
  // игрок едет с машиной (в её центре)
  player.x = car.x + hw;
  player.y = car.y + hh;
  if (
    car.x !== previousX ||
    car.y !== previousY ||
    w !== previousDims.w ||
    h !== previousDims.h
  )
    syncCarSolid(city, car);
}

// ремонт деталью: +40 ресурса, остов снова на ходу. Возвращает 1 если чинил.
export function repairCar(car, countItem, removeItem) {
  if (countItem("part") < 1) return 0;
  if (car.hp >= 100 && !car.wreck) return 0;
  removeItem("part", 1);
  car.hp = Math.min(100, car.hp + 40);
  car.wreck = false;
  return 1;
}

// заправка из инвентаря: перелить fuel-предметы в бак. Возвращает литры или 0.
// countItem/removeItem — уже привязанные к инвентарю (как в repairCar).
export function refuelCar(car, countItem, removeItem) {
  const have = countItem("fuel");
  if (!have || car.fuel >= TANK) return 0;
  const take = Math.min(have, TANK - car.fuel);
  removeItem("fuel", take);
  car.fuel += take;
  return take;
}

export function fuelText(car) {
  return `${car.fuel.toFixed(1)} / ${TANK} л`;
}

// багажник: отдельное хранилище на машине, слоты создаются при первом открытии
export const TRUNK_SLOTS = { sedan: 8, van: 12, wreck: 0 };

export function openTrunk(car) {
  const n = TRUNK_SLOTS[car.wreck ? "wreck" : car.kind || "sedan"];
  if (!n) return null;
  if (!car.trunk) car.trunk = { slots: new Array(n).fill(null), size: n };
  return car.trunk;
}
