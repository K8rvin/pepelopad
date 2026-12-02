import { CHARACTERS } from "../data/characters.js";
import {
  buildingAtPoint,
  getInterior,
  groundWindows,
  windowCrossingTarget,
} from "../world/interiors.js";
import { storyPoint } from "../world/storyLocations.js";
import { moveActor, faceDir } from "./actors.js";

function characterPosition(n, city, camps) {
  if (n.position.camp) {
    const camp = camps.find((c) => c.id === n.position.camp);
    if (camp) return { x: camp.x + 1, y: camp.y + 1 };
  }
  return storyPoint(city, n.position) || { x: 5, y: 5 };
}

export function createNpcs(
  city,
  PITCH,
  camps = [],
  survivors = [],
  story = null,
) {
  return CHARACTERS.map((n) => ({
    ...n,
    lines: [""],
    ...characterPosition(n, city, camps),
    hidden: false,
  }));
}

export function syncNpcs(
  npcs,
  city,
  camps,
  survivors,
  story,
  quests,
  survival = null,
) {
  for (const n of npcs) {
    if (n.encounterId) continue;
    n.hidden = false;
    if (n.id === "oleg") {
      const tutorial = quests.states.m00 === "active";
      if (!story.flags.oleg_free && !tutorial) n.hidden = true;
      if (tutorial)
        setNpcTarget(n, storyPoint(city, { site: "gas", x: 4, y: 5.2 }));
      else if (!quests.done.includes("m01"))
        setNpcTarget(n, storyPoint(city, { site: "gas", x: 4, y: 3 }));
      else {
        const camp = camps.find((c) => c.id === "park");
        if (camp) setNpcTarget(n, { x: camp.x + 1, y: camp.y + 1 });
      }
    }
    if (n.id === "nina") {
      const survivor = survivors.find((s) => s.id === "nina");
      n.hidden = survivor?.state !== "rescued";
      if (survivor?.state === "rescued")
        setNpcTarget(n, storyPoint(city, { site: "motel", x: 15, y: 3 }));
    }
    const phase = Math.floor((survival?.tod ?? 8) / 6);
    if (n.id === "nina" && !n.hidden && phase === 2)
      setNpcTarget(n, storyPoint(city, { site: "motel", x: 14, y: 18 }));
    if (n.id === "irina" && phase === 2)
      setNpcTarget(n, storyPoint(city, { site: "motel", x: 9, y: 18 }));
    if (n.id === "victor" && phase === 1)
      setNpcTarget(n, storyPoint(city, { site: "motel", x: 22, y: 18 }));
    if (n.id === "lena" && phase === 2 && story.flags.dose_lena)
      setNpcTarget(n, storyPoint(city, { site: "motel", x: 27, y: 18 }));
    if (n.id === "mark" && story.ending === "open" && story.markRelation > 0)
      setNpcTarget(n, storyPoint(city, { site: "motel", x: 19, y: 18 }));
    else if (n.id === "mark")
      setNpcTarget(n, storyPoint(city, { site: "workshop", x: 15, y: 8 }));
  }
}

// цель перехода вместо телепорта: NPC доходит пешком с анимацией шага
function setNpcTarget(n, pos) {
  if (!pos) return;
  if (n.tx === undefined) {
    n.x = pos.x;
    n.y = pos.y;
  }
  n.tx = pos.x;
  n.ty = pos.y;
}

function nearestBrokenWindow(city, n, building) {
  let best = null;
  let distance = Infinity;
  for (const key of city.brokenWindows?.get(building.id) || []) {
    const face = key.split(":")[0];
    const u = Number(key.split(":")[1]);
    const window = groundWindows(building).find(
      (item) => item.face === face && item.u === u,
    );
    if (!window) continue;
    const d = Math.hypot(window.x - n.x, window.y - n.y);
    if (d < distance) {
      best = window;
      distance = d;
    }
  }
  return best;
}

export function npcRouteTarget(city, n) {
  const from = buildingAtPoint(city, n.x, n.y);
  const to = buildingAtPoint(city, n.tx, n.ty);
  if (n._windowRoute) {
    const building = city.buildings.find((b) => b.id === n._windowRoute.bid);
    const window = building && nearestBrokenWindow(city, n, building);
    if (window && (from?.id === building.id || to?.id === building.id)) {
      const target = windowCrossingTarget(city, window, n._windowRoute.outside);
      if (target) return { ...target, throughBroken: true };
    }
    n._windowRoute = null;
  }
  if ((from || to) && n._stuckT > 2) {
    const building = from || to;
    const window = nearestBrokenWindow(city, n, building);
    if (window) {
      const outside = !!from && from !== to;
      n._windowRoute = { bid: building.id, outside };
      const target = windowCrossingTarget(city, window, outside);
      if (target) return { ...target, throughBroken: true };
      n._windowRoute = null;
    }
  }
  if (from && from !== to) {
    const it = getInterior(city, from);
    const x = from.x + it.doorU;
    const inner = { x, y: from.y + from.h - 0.75 };
    if (n._doorOutside)
      return { x, y: from.y + from.h + 0.9, throughBroken: false };
    if (Math.hypot(n.x - inner.x, n.y - inner.y) < 0.65) {
      n._doorOutside = true;
      return { x, y: from.y + from.h + 0.9, throughBroken: false };
    }
    return { ...inner, throughBroken: false };
  }
  n._doorOutside = false;
  if (to && from !== to) {
    const it = getInterior(city, to);
    const x = to.x + it.doorU;
    const y = to.y + to.h + 0.65;
    if (Math.hypot(n.x - x, n.y - y) > 1.1)
      return { x, y, throughBroken: false };
  }
  return { x: n.tx, y: n.ty, throughBroken: false };
}

export function updateNpcs(npcs, city, dt) {
  for (const n of npcs) {
    if (n.tx === undefined) {
      n.tx = n.x;
      n.ty = n.y;
    }
    // скрытый NPC стоит в цели; при появлении — снап, а не переход через карту
    if (n.hidden) {
      n.x = n.tx;
      n.y = n.ty;
      n.moving = false;
      n.snapNext = true;
      continue;
    }
    if (n.snapNext) {
      n.x = n.tx;
      n.y = n.ty;
      n.snapNext = false;
      n.moving = false;
      continue;
    }
    if (n.defending) continue;
    const route = npcRouteTarget(city, n);
    const dx = route.x - n.x,
      dy = route.y - n.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.05) {
      n.moving = false;
      continue;
    }
    const ox = n.x,
      oy = n.y;
    const step = Math.min(d, 1.6 * dt);
    moveActor(city, n, (dx / d) * step, (dy / d) * step, route.throughBroken);
    const moved = Math.hypot(n.x - ox, n.y - oy);
    if (moved < 0.0001) n._stuckT = (n._stuckT || 0) + dt;
    else n._stuckT = 0;
    n.moving = moved > 0.0001;
    if (n.moving) {
      n.walkPh = (n.walkPh || 0) + Math.min(moved, 0.1) * Math.PI;
      const f = faceDir((dx - dy) * 32, (dx + dy) * 16, n.face, n.dir);
      n.face = f.face;
      n.dir = f.dir;
    }
  }
}

export function npcNear(npcs, x, y, r = 2.2) {
  let best = null;
  let distance = r;
  for (const n of npcs) {
    if (n.hidden) continue;
    const d = Math.hypot(n.x - x, n.y - y);
    if (d < distance) {
      best = n;
      distance = d;
    }
  }
  return best;
}

export function createDialog() {
  return { npc: null, line: 0 };
}

export function openDialog(D, npc) {
  D.npc = npc;
  D.line = 0;
}

export function advanceDialog(D) {
  if (!D.npc) return false;
  D.line++;
  if (D.line >= D.npc.lines.length) {
    D.npc = null;
    D.line = 0;
    return false;
  }
  return true;
}
