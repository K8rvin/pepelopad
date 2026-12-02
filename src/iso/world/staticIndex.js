const CELL = 16;
const INDEXES = new WeakMap();

function cellKey(x, y) {
  return x + "," + y;
}

function addBuilding(index, building, order) {
  const x0 = Math.floor(building.x / CELL);
  const y0 = Math.floor(building.y / CELL);
  const x1 = Math.floor((building.x + building.w) / CELL);
  const y1 = Math.floor((building.y + building.h) / CELL);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const key = cellKey(x, y);
      let cell = index.buildings.get(key);
      if (!cell) index.buildings.set(key, (cell = []));
      cell.push(order);
    }
}

function getIndex(city) {
  let index = INDEXES.get(city);
  if (index) return index;
  index = { buildings: new Map(), trees: new Map(), objects: new Map() };
  for (let i = 0; i < city.buildings.length; i++)
    addBuilding(index, city.buildings[i], i);
  for (let i = 0; i < city.trees.length; i++) {
    const tree = city.trees[i];
    const key = cellKey(Math.floor(tree.x / CELL), Math.floor(tree.y / CELL));
    let cell = index.trees.get(key);
    if (!cell) index.trees.set(key, (cell = []));
    cell.push(i);
  }
  INDEXES.set(city, index);
  return index;
}

function collect(cells, x0, y0, x1, y1) {
  const found = new Set();
  for (let y = Math.floor(y0 / CELL); y <= Math.floor(y1 / CELL); y++)
    for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++) {
      const cell = cells.get(cellKey(x, y));
      if (cell) for (const order of cell) found.add(order);
    }
  return [...found].sort((a, b) => a - b);
}

export function queryBuildings(
  city,
  { x0, y0, x1, y1 },
  { min = 0, max = 0 } = {},
) {
  const index = getIndex(city);
  x0 -= min;
  y0 -= min;
  x1 += max;
  y1 += max;
  const result = [];
  for (const order of collect(index.buildings, x0, y0, x1, y1)) {
    const b = city.buildings[order];
    if (b.x + b.w < x0 || b.y + b.h < y0 || b.x > x1 || b.y > y1) continue;
    result.push(b);
  }
  return result;
}

export function queryTrees(city, { x0, y0, x1, y1 }) {
  const index = getIndex(city);
  const result = [];
  for (const order of collect(index.trees, x0, y0, x1, y1)) {
    const tree = city.trees[order];
    if (tree.x < x0 || tree.x >= x1 || tree.y < y0 || tree.y >= y1) continue;
    result.push(tree);
  }
  return result;
}

export function queryObjects(city, type, { x0, y0, x1, y1 }) {
  const index = getIndex(city);
  let cells = index.objects.get(type);
  if (!cells) {
    cells = new Map();
    const objects = city[type] || [];
    for (let i = 0; i < objects.length; i++) {
      const object = objects[i];
      const key = cellKey(
        Math.floor(object.x / CELL),
        Math.floor(object.y / CELL),
      );
      let cell = cells.get(key);
      if (!cell) cells.set(key, (cell = []));
      cell.push(i);
    }
    index.objects.set(type, cells);
  }
  const result = [];
  for (const order of collect(cells, x0, y0, x1, y1)) {
    const object = city[type][order];
    if (object.x < x0 || object.x > x1 || object.y < y0 || object.y > y1)
      continue;
    result.push(object);
  }
  return result;
}
