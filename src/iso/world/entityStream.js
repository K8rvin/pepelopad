const STATE_FIELDS = [
  "x",
  "y",
  "r",
  "type",
  "hp",
  "dead",
  "pose",
  "animT",
  "walkPh",
  "tx",
  "ty",
  "retarget",
  "alertT",
  "questGroup",
  "siege",
  "winding",
  "attackCd",
  "floor",
  "homeX",
  "homeY",
  "hurtT",
  "attackT",
  "attackTarget",
  "burnT",
  "arrows",
  "stuck",
  "detourT",
  "face",
  "dir",
  "moving",
  "summonCd",
  "propagated",
  "npcFixT",
  "npcIgnoreT",
];

function cloneValue(value) {
  if (Array.isArray(value)) return value.map(cloneValue);
  if (value && typeof value === "object") {
    const copy = {};
    for (const [key, nested] of Object.entries(value))
      copy[key] = cloneValue(nested);
    return copy;
  }
  return value;
}

function applyState(target, source) {
  for (const field of STATE_FIELDS)
    if (Object.hasOwn(source, field)) target[field] = cloneValue(source[field]);
}

function toDto(source, uid) {
  const dto = { id: uid, uid };
  for (const field of STATE_FIELDS)
    if (source[field] !== undefined) dto[field] = cloneValue(source[field]);
  dto.floor = source.floor ?? source.level ?? 0;
  return dto;
}

export function createEntityStream(city, spawnEntity) {
  const active = new Map();
  const catalog = new Map();
  const initial = new Map();
  const activeZombies = city.zombies;
  const cellSize = 64;
  let grid = null;
  let dynamicNext = 0;

  function cellKey(x, y) {
    return `${Math.floor(x / cellSize)},${Math.floor(y / cellSize)}`;
  }

  function addToGrid(dto) {
    const key = cellKey(dto.x, dto.y);
    let cell = grid.get(key);
    if (!cell) grid.set(key, (cell = []));
    cell.push(dto);
  }

  function ensureGrid() {
    if (grid) return;
    grid = new Map();
    for (const dto of catalog.values()) addToGrid(dto);
  }

  function candidatesNear(x, y, output) {
    const minX = Math.floor((x - 96) / cellSize);
    const maxX = Math.floor((x + 96) / cellSize);
    const minY = Math.floor((y - 96) / cellSize);
    const maxY = Math.floor((y + 96) / cellSize);
    for (let cy = minY; cy <= maxY; cy++)
      for (let cx = minX; cx <= maxX; cx++) {
        const cell = grid.get(`${cx},${cy}`);
        if (cell) for (const dto of cell) output.add(dto);
      }
  }

  for (let index = 0; index < activeZombies.length; index++) {
    const uid = `z:g1:${index}`;
    const descriptor = toDto(activeZombies[index], uid);
    initial.set(uid, descriptor);
    catalog.set(uid, toDto(descriptor, uid));
  }
  activeZombies.length = 0;

  function rebuildActiveArray() {
    activeZombies.length = 0;
    for (const runtime of active.values()) activeZombies.push(runtime);
  }

  function materialize(dto) {
    const existing = active.get(dto.uid);
    if (existing) return existing;
    const descriptor = toDto(dto, dto.uid);
    const runtime = spawnEntity(descriptor);
    if (!runtime) return null;
    applyState(runtime, descriptor);
    runtime.uid = dto.uid;
    active.set(dto.uid, runtime);
    activeZombies.push(runtime);
    return runtime;
  }

  function sync(x, y, anchors = []) {
    const inRange = (entity, radius) =>
      Math.hypot(entity.x - x, entity.y - y) <= radius ||
      anchors.some(
        (anchor) =>
          Math.hypot(entity.x - anchor.x, entity.y - anchor.y) <= radius,
      );
    ensureGrid();
    for (const [uid, runtime] of active) {
      if (inRange(runtime, 128)) continue;
      const previous = catalog.get(uid);
      const cell = grid.get(cellKey(previous.x, previous.y));
      if (cell) {
        const index = cell.indexOf(previous);
        if (index >= 0) cell.splice(index, 1);
      }
      const dormant = toDto(runtime, uid);
      catalog.set(uid, dormant);
      addToGrid(dormant);
      active.delete(uid);
    }
    const candidates = new Set();
    candidatesNear(x, y, candidates);
    for (const anchor of anchors)
      candidatesNear(anchor.x, anchor.y, candidates);
    for (const dto of candidates) {
      if (active.has(dto.uid)) continue;
      if (inRange(dto, 96)) materialize(dto);
    }
    rebuildActiveArray();
  }

  function spawn(x, y, type) {
    const uid = `z:d:${dynamicNext++}`;
    const dto = toDto({ x, y, type, homeX: x, homeY: y }, uid);
    catalog.set(uid, dto);
    if (grid) addToGrid(dto);
    return materialize(dto);
  }

  function getById(id) {
    const runtime = active.get(id);
    if (runtime) return runtime;
    const dto = catalog.get(id);
    return dto ? materialize(dto) : undefined;
  }

  function capture() {
    const dtos = [];
    for (const [uid, dto] of catalog)
      dtos.push(toDto(active.get(uid) || dto, uid));
    return dtos;
  }

  function captureDelta() {
    const dtos = [];
    for (const [uid, dormant] of catalog) {
      const current = active.get(uid) || dormant;
      const base = initial.get(uid);
      if (!base) {
        dtos.push(toDto(current, uid));
        continue;
      }
      const dto = { id: uid, uid };
      let changed = false;
      for (const field of STATE_FIELDS) {
        const before = base[field];
        const value = current[field];
        const same =
          before === value ||
          (before && value && JSON.stringify(before) === JSON.stringify(value));
        if (same || (before === undefined && value === undefined)) continue;
        if (value !== undefined) dto[field] = cloneValue(value);
        changed = true;
      }
      if (changed) dtos.push(dto);
    }
    return dtos;
  }

  function some(predicate) {
    for (const runtime of active.values()) if (predicate(runtime)) return true;
    for (const [uid, dto] of catalog)
      if (!active.has(uid) && predicate(dto)) return true;
    return false;
  }

  function restore(dtos) {
    for (const saved of dtos) {
      const uid = saved.id ?? saved.uid;
      if (uid == null) continue;
      const normalized =
        saved.floor === undefined && saved.level !== undefined
          ? { ...saved, floor: saved.level }
          : saved;
      const dto = toDto({ ...catalog.get(uid), ...normalized }, uid);
      catalog.set(uid, dto);
      const runtime = active.get(uid);
      if (runtime) {
        applyState(runtime, dto);
        runtime.uid = uid;
      }
      const match = /^z:d:(\d+)$/.exec(uid);
      if (match) dynamicNext = Math.max(dynamicNext, Number(match[1]) + 1);
    }
    grid = null;
    rebuildActiveArray();
  }

  return {
    active,
    catalog,
    get dynamicNext() {
      return dynamicNext;
    },
    sync,
    spawn,
    getById,
    capture,
    captureDelta,
    some,
    restore,
  };
}
