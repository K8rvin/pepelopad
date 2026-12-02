import { hasLineOfSight } from "../systems/stealth.js";

export const VISIBILITY_CELL = 4;
export const VISIBILITY_RANGE = 24;

export function createVisibility(city) {
  let enhanced = false;
  let currentPlayer = null;
  let lastX = null;
  let lastY = null;
  let lastFloor = null;
  let revision = 0;
  let actorCache = new WeakMap();
  const visibleCells = new Set();
  let task = null;

  function cellKey(x, y, floor) {
    return `${Math.floor(x / VISIBILITY_CELL)},${Math.floor(y / VISIBILITY_CELL)},${floor}`;
  }

  function update(player, budgetMs = 1.25) {
    revision++;
    actorCache = new WeakMap();
    const moved =
      !currentPlayer ||
      lastFloor !== (player.floor || 0) ||
      Math.hypot(lastX - player.x, lastY - player.y) > 2;
    if (moved) {
      currentPlayer = player;
      lastX = player.x;
      lastY = player.y;
      lastFloor = player.floor || 0;
      const cells = [];
      const floor = player.floor || 0;
      const minX = Math.floor((player.x - VISIBILITY_RANGE) / VISIBILITY_CELL);
      const maxX = Math.floor((player.x + VISIBILITY_RANGE) / VISIBILITY_CELL);
      const minY = Math.floor((player.y - VISIBILITY_RANGE) / VISIBILITY_CELL);
      const maxY = Math.floor((player.y + VISIBILITY_RANGE) / VISIBILITY_CELL);
      for (let cy = minY; cy <= maxY; cy++)
        for (let cx = minX; cx <= maxX; cx++) {
          const x = (cx + 0.5) * VISIBILITY_CELL;
          const y = (cy + 0.5) * VISIBILITY_CELL;
          if (Math.hypot(x - player.x, y - player.y) <= VISIBILITY_RANGE)
            cells.push({ cx, cy, x, y, floor });
        }
      task = { cells, index: 0, visible: new Set(), player };
      if (!visibleCells.size) budgetMs = Infinity;
    }
    if (!task) return;
    const started = performance.now();
    while (
      task.index < task.cells.length &&
      performance.now() - started < budgetMs
    ) {
      const cell = task.cells[task.index++];
      if (hasLineOfSight(city, task.player, cell))
        task.visible.add(`${cell.cx},${cell.cy},${cell.floor}`);
    }
    if (task.index < task.cells.length) return;
    visibleCells.clear();
    for (const key of task.visible) visibleCells.add(key);
    task = null;
  }

  function isVisiblePoint(x, y, floor = 0) {
    return enhanced || visibleCells.has(cellKey(x, y, floor));
  }

  function isVisible(entity, fallbackFloor = 0) {
    if (enhanced) return true;
    if (!entity || !Number.isFinite(entity.x) || !Number.isFinite(entity.y))
      return false;
    let visible = actorCache.get(entity);
    if (visible !== undefined) return visible;
    const floor = entity.floor ?? fallbackFloor;
    visible =
      !!currentPlayer &&
      floor === (currentPlayer.floor || 0) &&
      Math.hypot(entity.x - currentPlayer.x, entity.y - currentPlayer.y) <=
        VISIBILITY_RANGE &&
      hasLineOfSight(city, currentPlayer, { ...entity, floor });
    actorCache.set(entity, visible);
    return visible;
  }

  function setEnhanced(value) {
    enhanced = !!value;
    revision++;
    actorCache = new WeakMap();
  }

  return {
    update,
    isVisible,
    isVisiblePoint,
    setEnhanced,
    get enhanced() {
      return enhanced;
    },
    get revision() {
      return revision;
    },
    get cellCount() {
      return visibleCells.size;
    },
  };
}
