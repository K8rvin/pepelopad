import { mulberry32 } from "../core/rng.js";
import { FURNITURE } from "../data/furniture.js";

const WALL_MARGIN = 0.2;
const DOOR_HALF = 0.8;

function wallSegments(x1, y1, x2, y2, gaps) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (!len) return [];
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const result = [];
  let cursor = 0;
  for (const [pos, half] of [...gaps].sort((a, b) => a[0] - b[0])) {
    const start = Math.max(0, pos - half);
    const end = Math.min(len, pos + half);
    if (start > cursor)
      result.push({
        x1: x1 + ux * cursor,
        y1: y1 + uy * cursor,
        x2: x1 + ux * start,
        y2: y1 + uy * start,
      });
    cursor = Math.max(cursor, end);
  }
  if (cursor < len)
    result.push({ x1: x1 + ux * cursor, y1: y1 + uy * cursor, x2, y2 });
  return result;
}

function overlaps(a, b, padding = 0.08) {
  return !(
    a.x + a.w + padding <= b.x ||
    b.x + b.w + padding <= a.x ||
    a.y + a.h + padding <= b.y ||
    b.y + b.h + padding <= a.y
  );
}

function blocksDoor(furniture, door) {
  const padding = 1.05;
  return (
    door.x > furniture.x - padding &&
    door.x < furniture.x + furniture.w + padding &&
    door.y > furniture.y - padding &&
    door.y < furniture.y + furniture.h + padding
  );
}

function makeRoom(id, role, x1, y1, x2, y2, side = "left") {
  return { id, role, x1, y1, x2, y2, side, doors: [] };
}

function addDoor(room, x, y) {
  if (!room.doors.some((item) => item.x === x && item.y === y))
    room.doors.push({ x, y });
  room.doorX ??= x;
  room.doorY ??= y;
}

function link(a, b, x, y) {
  addDoor(a, x, y);
  addDoor(b, x, y);
}

function half(value) {
  return Math.round(value * 2) / 2;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function buildCompact(w, h, doorU, r) {
  const hallW = 1.5;
  const hallX = half((w - hallW) / 2);
  const hallB = hallX + hallW;
  const publicDepth = Math.min(3.6, Math.max(3.1, h * 0.36));
  const publicY = h - publicDepth;
  const splitY = half(publicY * (0.49 + r() * 0.03));
  const hallCenter = hallX + hallW / 2;
  const rearLeft = makeRoom("rear_left", "master", 0, 0, hallX, splitY);
  const rearRight = makeRoom(
    "rear_right",
    "bathroom",
    hallB,
    0,
    w,
    splitY,
    "right",
  );
  const frontLeft = makeRoom(
    "front_left",
    "bedroom",
    0,
    splitY,
    hallX,
    publicY,
  );
  const frontRight = makeRoom(
    "front_right",
    "utility",
    hallB,
    splitY,
    w,
    publicY,
    "right",
  );
  if (hallX < w - hallB) {
    rearLeft.role = "bathroom";
    rearRight.role = "master";
    frontLeft.role = "utility";
    frontRight.role = "bedroom";
  }
  for (const [room, x] of [
    [rearLeft, hallX],
    [frontLeft, hallX],
    [rearRight, hallB],
    [frontRight, hallB],
  ])
    addDoor(room, x, (room.y1 + room.y2) / 2);

  const livingLeft = doorU < hallCenter;
  const living = makeRoom(
    "living",
    "living",
    livingLeft ? 0 : hallB,
    publicY,
    livingLeft ? hallX : w,
    h,
    livingLeft ? "left" : "right",
  );
  const kitchen = makeRoom(
    "kitchen",
    "kitchen",
    livingLeft ? hallB : 0,
    publicY,
    livingLeft ? w : hallX,
    h,
    livingLeft ? "right" : "left",
  );
  const hall = makeRoom("hall", "hall", hallX, 0, hallB, publicY);
  addDoor(living, doorU, h);
  link(living, hall, hallCenter, publicY);

  const walls = [
    { x1: 0, y1: splitY, x2: hallX, y2: splitY },
    { x1: hallB, y1: splitY, x2: w, y2: splitY },
    { x1: 0, y1: publicY, x2: hallX, y2: publicY },
    { x1: hallB, y1: publicY, x2: w, y2: publicY },
    ...wallSegments(hallX, 0, hallX, publicY, [
      [rearLeft.doorY, DOOR_HALF],
      [frontLeft.doorY, DOOR_HALF],
    ]),
    ...wallSegments(hallB, 0, hallB, publicY, [
      [rearRight.doorY, DOOR_HALF],
      [frontRight.doorY, DOOR_HALF],
    ]),
  ];
  return {
    rooms: [rearLeft, rearRight, frontLeft, frontRight, living, kitchen, hall],
    walls,
    corrA: publicY * 0.45,
    corrB: publicY * 0.55,
  };
}

function buildLong(w, h, doorU, r) {
  const livingY = half(h - clamp(h * 0.3, 2.8, 3.3));
  const rearY = half(clamp(livingY * (0.42 + r() * 0.05), 3, livingY - 2));
  const splitX = half(clamp(w * (0.54 + r() * 0.05), 4, w - 2.8));
  const leftDoor = half(splitX * 0.48);
  const rightDoor = half(splitX + (w - splitX) * 0.52);
  const middleDoor = half((rearY + livingY) / 2);
  const master = makeRoom("master", "master", 0, 0, splitX, rearY);
  const bathroom = makeRoom(
    "bathroom",
    "bathroom",
    splitX,
    0,
    w,
    rearY,
    "right",
  );
  const kitchen = makeRoom("kitchen", "kitchen", 0, rearY, splitX, livingY);
  const utility = makeRoom(
    "utility",
    "utility",
    splitX,
    rearY,
    w,
    livingY,
    "right",
  );
  const living = makeRoom("living", "living", 0, livingY, w, h);
  addDoor(living, doorU, h);
  link(living, kitchen, leftDoor, livingY);
  link(kitchen, master, leftDoor, rearY);
  link(kitchen, utility, splitX, middleDoor);
  link(utility, bathroom, rightDoor, rearY);
  const walls = [
    ...wallSegments(0, rearY, w, rearY, [
      [leftDoor, DOOR_HALF],
      [rightDoor, DOOR_HALF],
    ]),
    ...wallSegments(0, livingY, w, livingY, [[leftDoor, DOOR_HALF]]),
    ...wallSegments(splitX, 0, splitX, livingY, [[middleDoor, DOOR_HALF]]),
  ];
  return {
    rooms: [master, bathroom, kitchen, utility, living],
    walls,
    corrA: livingY,
    corrB: h,
  };
}

function buildFamily(w, h, doorU, r) {
  const livingY = half(h - clamp(h * 0.42, 3.4, 4.2));
  const rearY = half(clamp(livingY * (0.48 + r() * 0.04), 2, livingY - 2));
  const splitX = half(clamp(w * (0.46 + r() * 0.06), 3.8, w - 3));
  const leftDoor = half(splitX * 0.55);
  const rightDoor = half(splitX + (w - splitX) * 0.45);
  const middleDoor = half((rearY + livingY) / 2);
  const master = makeRoom("master", "master", 0, 0, splitX, rearY);
  const bathroom = makeRoom(
    "bathroom",
    "bathroom",
    splitX,
    0,
    w,
    rearY,
    "right",
  );
  const kitchen = makeRoom("kitchen", "kitchen", 0, rearY, splitX, livingY);
  const bedroom = makeRoom(
    "bedroom",
    "bedroom",
    splitX,
    rearY,
    w,
    livingY,
    "right",
  );
  const living = makeRoom("living", "living", 0, livingY, w, h);
  addDoor(living, doorU, h);
  link(living, kitchen, leftDoor, livingY);
  link(living, bedroom, rightDoor, livingY);
  link(kitchen, master, leftDoor, rearY);
  link(bedroom, bathroom, rightDoor, rearY);
  link(kitchen, bedroom, splitX, middleDoor);
  const walls = [
    ...wallSegments(0, rearY, w, rearY, [
      [leftDoor, DOOR_HALF],
      [rightDoor, DOOR_HALF],
    ]),
    ...wallSegments(0, livingY, w, livingY, [
      [leftDoor, DOOR_HALF],
      [rightDoor, DOOR_HALF],
    ]),
    ...wallSegments(splitX, 0, splitX, livingY, [[middleDoor, DOOR_HALF]]),
  ];
  return {
    rooms: [master, bathroom, kitchen, bedroom, living],
    walls,
    corrA: livingY,
    corrB: h,
  };
}

function buildAbandoned(w, h, doorU, r) {
  const livingY = half(h - clamp(h * 0.34, 2.8, 3.6));
  const splitX = half(clamp(w * (0.42 + r() * 0.1), 3.5, w - 3));
  const rightSplit = half(clamp(livingY * 0.55, 3, livingY - 2));
  const leftDoor = half(splitX * 0.52);
  const rightDoor = half(splitX + (w - splitX) * 0.5);
  const upperDoor = half(rightSplit * 0.55);
  const kitchen = makeRoom("kitchen", "kitchen", 0, 0, splitX, livingY);
  const bedroom = makeRoom(
    "bedroom",
    "bedroom",
    splitX,
    0,
    w,
    rightSplit,
    "right",
  );
  const storage = makeRoom(
    "storage",
    "storage",
    splitX,
    rightSplit,
    w,
    livingY,
    "right",
  );
  const living = makeRoom("living", "living", 0, livingY, w, h);
  addDoor(living, doorU, h);
  link(living, kitchen, leftDoor, livingY);
  link(living, storage, rightDoor, livingY);
  link(kitchen, bedroom, splitX, upperDoor);
  link(bedroom, storage, rightDoor, rightSplit);
  const walls = [
    ...wallSegments(0, livingY, w, livingY, [
      [leftDoor, DOOR_HALF],
      [rightDoor, DOOR_HALF],
    ]),
    ...wallSegments(splitX, 0, splitX, livingY, [[upperDoor, DOOR_HALF]]),
    ...wallSegments(splitX, rightSplit, w, rightSplit, [
      [rightDoor - splitX, DOOR_HALF],
    ]),
  ];
  return {
    rooms: [kitchen, bedroom, storage, living],
    walls,
    corrA: livingY,
    corrB: h,
  };
}

function buildShelter(w, h, doorU, r) {
  const livingY = half(h - clamp(h * 0.3, 2.8, 3.4));
  const bunkY = half(clamp(livingY * (0.48 + r() * 0.05), 3, livingY - 2));
  const splitX = half(clamp(w * 0.56, 4, w - 2.8));
  const leftDoor = half(splitX * 0.5);
  const rightDoor = half(splitX + (w - splitX) * 0.5);
  const middleDoor = half((bunkY + livingY) / 2);
  const bunk = makeRoom("bunks", "bedroom", 0, 0, w, bunkY);
  const kitchen = makeRoom("kitchen", "kitchen", 0, bunkY, splitX, livingY);
  const supply = makeRoom(
    "supply",
    "storage",
    splitX,
    bunkY,
    w,
    livingY,
    "right",
  );
  const living = makeRoom("living", "living", 0, livingY, w, h);
  addDoor(living, doorU, h);
  link(living, kitchen, leftDoor, livingY);
  link(kitchen, bunk, leftDoor, bunkY);
  link(kitchen, supply, splitX, middleDoor);
  link(supply, bunk, rightDoor, bunkY);
  const walls = [
    ...wallSegments(0, bunkY, w, bunkY, [
      [leftDoor, DOOR_HALF],
      [rightDoor, DOOR_HALF],
    ]),
    ...wallSegments(0, livingY, w, livingY, [[leftDoor, DOOR_HALF]]),
    ...wallSegments(splitX, bunkY, splitX, livingY, [
      [middleDoor - bunkY, DOOR_HALF],
    ]),
  ];
  return {
    rooms: [bunk, kitchen, supply, living],
    walls,
    corrA: livingY,
    corrB: h,
  };
}

function selectArchetype(w, h, r) {
  const pool = ["compact", "abandoned", "shelter"];
  if (w >= 9 && h >= 8) pool.push("family");
  if (w >= 11 || h >= 10) pool.push("long");
  return pool[Math.floor(r() * pool.length)];
}

export function suburbInterior(b) {
  const w = Math.floor(b.w);
  const h = Math.floor(b.h);
  const r = mulberry32(b.id * 7919 + 131);
  const doorU = b.doorU ?? Math.round(w / 2);
  const archetype = selectArchetype(w, h, r);
  const plan = {
    compact: buildCompact,
    long: buildLong,
    family: buildFamily,
    abandoned: buildAbandoned,
    shelter: buildShelter,
  }[archetype](w, h, doorU, r);
  const { rooms, walls } = plan;
  const furniture = [];
  const containers = [];

  function put(room, kind, x, y, width, depth, container = false) {
    const def = FURNITURE[kind] || FURNITURE.table;
    const fw = width ?? def.w;
    const fd = depth ?? def.d;
    const item = { kind, x, y, w: fw, h: fd };
    if (
      x < room.x1 + WALL_MARGIN ||
      y < room.y1 + WALL_MARGIN ||
      x + fw > room.x2 - WALL_MARGIN ||
      y + fd > room.y2 - WALL_MARGIN
    )
      return false;
    if (room.doors.some((door) => blocksDoor(item, door))) return false;
    if (furniture.some((other) => !other.decorative && overlaps(item, other)))
      return false;
    furniture.push(item);
    if (container)
      containers.push({
        id: `int${b.id}_${room.id}_${kind}_${containers.length}`,
        kind,
        x: x + fw / 2,
        y: y + fd / 2,
      });
    return true;
  }

  function putAny(room, kind, candidates, container = false) {
    for (const [x, y, w, d] of candidates)
      if (put(room, kind, x, y, w, d, container)) return true;
    return false;
  }

  function putOn(host, kind, offsetX = 0, offsetY = 0) {
    const def = FURNITURE[kind];
    furniture.push({
      kind,
      x: host.x + (host.w - def.w) / 2 + offsetX,
      y: host.y + (host.h - def.d) / 2 + offsetY,
      w: def.w,
      h: def.d,
      decorative: true,
      baseH: FURNITURE[host.kind].h,
      depthBias: 0.01,
    });
  }

  function putDecor(room, kind, x, y, baseH = 0) {
    const def = FURNITURE[kind];
    if (
      x < room.x1 + WALL_MARGIN ||
      y < room.y1 + WALL_MARGIN ||
      x + def.w > room.x2 - WALL_MARGIN ||
      y + def.d > room.y2 - WALL_MARGIN
    )
      return;
    furniture.push({
      kind,
      x,
      y,
      w: def.w,
      h: def.d,
      decorative: true,
      baseH,
      depthBias: 0.01,
    });
  }

  const startX = (room) => room.x1 + 0.25;
  const westX = (room) => room.x1 + 0.25;
  const northY = (room) => room.y1 + 0.22;

  function furnishKitchen(room) {
    let cursor = startX(room);
    for (const kind of ["fridge", "sink", "stove"]) {
      const def = FURNITURE[kind];
      put(room, kind, cursor, northY(room), def.w, def.d, kind !== "stove");
      cursor += def.w + 0.12;
    }
    if (room.y2 - room.y1 < 3.5) return;
    const table = FURNITURE.table;
    const tableX = clamp(
      (room.x1 + room.x2 - table.w) / 2,
      room.x1 + 0.3,
      room.x2 - table.w - 0.3,
    );
    const tableY = room.y1 + 1.9;
    const tableItem = {
      kind: "table",
      x: tableX,
      y: tableY,
      w: table.w,
      h: table.d,
    };
    if (put(room, "table", tableX, tableY)) {
      putOn(tableItem, "table_lamp", -0.4);
      putOn(tableItem, b.id % 2 ? "decor_dishes" : "decor_papers", 0.35, 0.08);
      putAny(room, "chair", [
        [tableX - 0.72, tableY + 0.15],
        [tableX + table.w + 0.17, tableY + 0.15],
      ]);
    }
  }

  function furnishLiving(room, sparse = false) {
    putAny(room, "sofa", [
      [startX(room), northY(room)],
      [room.x2 - FURNITURE.sofa.w - 0.25, northY(room)],
      [westX(room), room.y1 + 1.3],
    ]);
    putAny(room, "tv", [
      [room.x1 + FURNITURE.sofa.w + 0.4, northY(room)],
      [room.x2 - FURNITURE.tv.w - 0.25, northY(room)],
      [westX(room), room.y1 + 1.3],
    ]);
    if (!sparse)
      putAny(room, "bookcase", [
        [westX(room), room.y1 + 1.3],
        [room.x2 - FURNITURE.bookcase.w - 0.25, northY(room)],
      ]);
    putAny(room, "armchair", [
      [room.x2 - FURNITURE.armchair.w - 0.25, room.y1 + 1.3],
      [room.x1 + 1.7, room.y1 + 1.2],
      [westX(room), room.y1 + 2.2],
    ]);
    putAny(room, "floor_lamp", [
      [room.x2 - FURNITURE.floor_lamp.w - 0.25, northY(room)],
      [westX(room), room.y1 + 3],
    ]);
    putDecor(
      room,
      "decor_rug",
      (room.x1 + room.x2 - FURNITURE.decor_rug.w) / 2,
      room.y1 + 1.55,
    );
    if (!sparse) {
      putDecor(room, "decor_painting", room.x1 + 0.3, northY(room), 0.75);
      putDecor(room, "decor_clock", room.x1 + 1.4, northY(room), 1.15);
    }
    putDecor(room, "decor_curtains", room.x2 - 1.75, northY(room), 0.35);
  }

  function furnishBedroom(room, master, abandoned = false) {
    const bedW = 1.55;
    const bedD = Math.min(1.7, room.y2 - room.y1 - 0.42);
    const bedX = startX(room);
    const bedY = northY(room);
    const bedItem = { kind: "bed", x: bedX, y: bedY, w: bedW, h: bedD };
    if (room.y2 - room.y1 >= 2.9 && put(room, "bed", bedX, bedY, bedW, bedD)) {
      putOn(
        bedItem,
        abandoned
          ? "decor_clothes"
          : b.id % 2
            ? "decor_teddy"
            : "decor_clothes",
        -0.25,
        0.15,
      );
      const standItem = {
        kind: "nightstand",
        x: bedX + bedW + 0.08,
        y: bedY,
        w: FURNITURE.nightstand.w,
        h: FURNITURE.nightstand.d,
      };
      if (
        put(
          room,
          "nightstand",
          standItem.x,
          standItem.y,
          standItem.w,
          standItem.h,
          true,
        )
      )
        putOn(standItem, "decor_books");
    }
    putAny(
      room,
      "dresser",
      [
        [bedX + bedW + 0.7, northY(room)],
        [room.x2 - FURNITURE.dresser.w - 0.25, northY(room)],
        [westX(room), room.y1 + 2.2],
      ],
      true,
    );
    if (master)
      putAny(
        room,
        "wardrobe",
        [
          [westX(room), room.y1 + 2.2],
          [room.x2 - FURNITURE.wardrobe.w - 0.25, northY(room)],
          [bedX + bedW + 0.7, northY(room)],
        ],
        true,
      );
    else if (!abandoned)
      putAny(room, "bookcase", [
        [westX(room), room.y1 + 2.2],
        [bedX + bedW + 0.7, northY(room)],
      ]);
    if (abandoned) {
      putDecor(room, "decor_papers", room.x2 - 0.8, room.y2 - 0.65);
      putDecor(room, "decor_clothes", room.x1 + 0.35, room.y2 - 0.65);
    }
  }

  function furnishBathroom(room) {
    const bx = startX(room);
    put(room, "bathtub", bx, northY(room));
    putAny(room, "toilet", [
      [bx + FURNITURE.bathtub.w + 0.25, northY(room)],
      [westX(room), room.y1 + 1.15],
    ]);
    putAny(room, "bathroom_sink", [
      [
        bx + FURNITURE.bathtub.w + 0.25 + FURNITURE.toilet.w + 0.2,
        northY(room),
      ],
      [bx + FURNITURE.bathtub.w + 0.25, room.y1 + 0.95],
    ]);
  }

  function furnishUtility(room) {
    put(room, "washer", startX(room), northY(room));
    put(room, "dryer", startX(room) + 0.82, northY(room));
    putAny(
      room,
      "shelf",
      [
        [westX(room), room.y1 + 1.2],
        [room.x1 + 1.7, northY(room)],
      ],
      true,
    );
    putAny(
      room,
      "crate",
      [
        [room.x1 + 1.7, northY(room)],
        [westX(room), room.y1 + 2.1],
      ],
      true,
    );
  }

  function furnishStorage(room, shelter = false) {
    putAny(
      room,
      "shelf",
      [
        [startX(room), northY(room)],
        [room.x2 - FURNITURE.shelf.w - 0.25, northY(room)],
      ],
      true,
    );
    putAny(
      room,
      "crate",
      [
        [startX(room) + 1.4, northY(room)],
        [westX(room), room.y1 + 1.15],
        [room.x2 - FURNITURE.crate.w - 0.25, northY(room)],
      ],
      true,
    );
    putAny(
      room,
      "crate",
      [
        [startX(room) + 2.35, northY(room)],
        [room.x2 - FURNITURE.crate.w - 0.25, room.y1 + 1.15],
        [westX(room), room.y1 + 2.05],
      ],
      true,
    );
    if (shelter)
      putAny(room, "wardrobe", [
        [room.x2 - FURNITURE.wardrobe.w - 0.25, room.y1 + 1.9],
        [westX(room), room.y1 + 2.05],
      ]);
  }

  function furnishShelterBunks(room) {
    const bedD = Math.min(1.7, room.y2 - room.y1 - 0.42);
    for (let i = 0; i < 2; i++) {
      const x = room.x1 + 0.25 + i * 2.05;
      const item = { kind: "bed", x, y: northY(room), w: 1.55, h: bedD };
      if (put(room, "bed", x, northY(room), 1.55, bedD))
        putOn(item, "decor_clothes", -0.2, 0.12);
    }
    putAny(
      room,
      "crate",
      [
        [room.x2 - FURNITURE.crate.w - 0.25, northY(room)],
        [westX(room), room.y1 + 2],
      ],
      true,
    );
  }

  for (const room of rooms) {
    if (room.role === "kitchen") furnishKitchen(room);
    else if (room.role === "living")
      furnishLiving(room, archetype === "abandoned" || archetype === "shelter");
    else if (room.role === "master")
      furnishBedroom(room, true, archetype === "abandoned");
    else if (room.role === "bedroom") {
      if (archetype === "shelter") furnishShelterBunks(room);
      else furnishBedroom(room, false, archetype === "abandoned");
    } else if (room.role === "bathroom") furnishBathroom(room);
    else if (room.role === "utility") furnishUtility(room);
    else if (room.role === "storage")
      furnishStorage(room, archetype === "shelter");
  }

  if (archetype === "abandoned") {
    const living = rooms.find((room) => room.role === "living");
    putDecor(living, "decor_papers", living.x1 + 0.45, living.y2 - 0.7);
    putDecor(living, "decor_clothes", living.x1 + 1.15, living.y2 - 0.65);
  }

  return {
    layout: "suburb",
    archetype,
    walls,
    rooms,
    furniture,
    containers,
    wide: w >= h,
    corrA: plan.corrA,
    corrB: plan.corrB,
    doorU,
    stairs: null,
  };
}
