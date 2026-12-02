import { describe, expect, it } from "vitest";
import { createEntityStream } from "../src/iso/world/entityStream.js";

function spawnEntity(descriptor) {
  return {
    x: descriptor.x,
    y: descriptor.y,
    r: 0.35,
    type: descriptor.type || "walker",
    hp: 100,
    dead: false,
  };
}

function makeStream(records = []) {
  const city = {
    zombies: records.map((record) => ({
      r: 0.35,
      type: "walker",
      hp: 100,
      dead: false,
      ...record,
    })),
  };
  return { city, stream: createEntityStream(city, spawnEntity) };
}

describe("стриминг зомби по каталогу", () => {
  it("держит активными только сущности в радиусе материализации", () => {
    const records = [];
    for (let i = 0; i < 200; i++)
      records.push({ x: (i % 20) * 20, y: Math.floor(i / 20) * 20 });
    const { city, stream } = makeStream(records);

    stream.sync(0, 0);

    const expected = records.filter((z) => Math.hypot(z.x, z.y) <= 96).length;
    expect(stream.active.size).toBe(expected);
    expect(city.zombies).toHaveLength(expected);
    expect(stream.catalog.size).toBe(records.length);
    expect(new Set(city.zombies).size).toBe(city.zombies.length);
    for (const zombie of city.zombies)
      expect(Math.hypot(zombie.x, zombie.y)).toBeLessThanOrEqual(96);
  });

  it("при A→B→A создаёт новый runtime и сохраняет HP и позицию", () => {
    const { city, stream } = makeStream([
      { x: 0, y: 0 },
      { x: 300, y: 0 },
    ]);
    stream.sync(0, 0);
    const first = stream.getById("z:g1:0");
    first.hp = 23;
    first.x = 4;
    first.y = 5;

    stream.sync(300, 0);
    expect(stream.active.has("z:g1:0")).toBe(false);
    stream.sync(0, 0);

    const restored = stream.getById("z:g1:0");
    expect(restored).not.toBe(first);
    expect(restored.hp).toBe(23);
    expect(restored.x).toBe(4);
    expect(restored.y).toBe(5);
    expect(city.zombies.filter((z) => z.uid === "z:g1:0")).toHaveLength(1);
  });

  it("не воскрешает убитого при повторной материализации", () => {
    const { stream } = makeStream([{ x: 0, y: 0 }]);
    stream.sync(0, 0);
    const killed = stream.getById("z:g1:0");
    killed.hp = 0;
    killed.dead = true;

    stream.sync(300, 0);
    stream.sync(0, 0);

    const rematerialized = stream.getById("z:g1:0");
    expect(rematerialized).not.toBe(killed);
    expect(rematerialized.hp).toBe(0);
    expect(rematerialized.dead).toBe(true);
  });

  it("spawn и getById материализуют вне области без дубликатов", () => {
    const { city, stream } = makeStream();
    const spawned = stream.spawn(500, 500, "runner");

    expect(spawned.uid).toBe("z:d:0");
    expect(spawned.hp).toBe(100);
    expect(spawned.dead).toBe(false);
    expect(spawned.r).toBe(0.35);
    expect(stream.dynamicNext).toBe(1);
    expect(stream.getById("z:d:0")).toBe(spawned);
    expect(city.zombies).toEqual([spawned]);

    stream.sync(0, 0);
    expect(stream.active.size).toBe(0);
    expect(city.zombies).toHaveLength(0);

    const rematerialized = stream.getById("z:d:0");
    expect(rematerialized).not.toBe(spawned);
    expect(stream.getById("z:d:0")).toBe(rematerialized);
    stream.sync(500, 500);
    expect(city.zombies.filter((z) => z.uid === "z:d:0")).toHaveLength(1);
  });

  it("capture/restore сопоставляет состояния по id, а не по порядку runtime", () => {
    const { city, stream } = makeStream([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ]);
    stream.sync(0, 0);
    const first = stream.getById("z:g1:0");
    first.hp = 41;
    first.arrows = [{ dx: 1, offset: { x: 0.2 } }];
    first.runtimeOnly = { secret: true };

    const captured = stream.capture();
    const firstDto = captured.find((dto) => dto.id === "z:g1:0");
    expect(firstDto.hp).toBe(41);
    expect(firstDto.arrows).not.toBe(first.arrows);
    expect(firstDto.arrows[0]).not.toBe(first.arrows[0]);
    expect(firstDto.arrows[0].offset).not.toBe(first.arrows[0].offset);
    expect(firstDto).not.toHaveProperty("runtimeOnly");

    const restored = captured.reverse();
    restored[0].hp = 17;
    restored[1].hp = 29;
    city.zombies.reverse();
    stream.restore(restored);

    expect(stream.getById("z:g1:0").hp).toBe(29);
    expect(stream.getById("z:g1:1").hp).toBe(17);
    stream.restore([{ ...firstDto, hp: 7 }]);
    expect(stream.catalog.size).toBe(2);
    expect(stream.getById("z:g1:0").hp).toBe(7);
  });

  it("после restore динамический spawn продолжает counter без конфликтов", () => {
    const initial = [{ x: 0, y: 0 }];
    const firstWorld = makeStream(initial);
    firstWorld.stream.spawn(400, 0, "walker");
    firstWorld.stream.spawn(500, 0, "runner");
    const saved = firstWorld.stream.capture();

    const secondWorld = makeStream(initial);
    secondWorld.stream.restore(saved);
    expect(secondWorld.stream.dynamicNext).toBe(2);

    const spawned = secondWorld.stream.spawn(600, 0, "brute");
    expect(spawned.uid).toBe("z:d:2");
    expect(secondWorld.stream.catalog.has("z:d:0")).toBe(true);
    expect(secondWorld.stream.catalog.has("z:d:1")).toBe(true);
    expect(secondWorld.stream.active.size).toBe(1);
    expect(secondWorld.stream.getById("z:d:2")).toBe(spawned);
  });

  it("delta-сейв содержит только изменения и восстанавливает их на свежий каталог", () => {
    const firstWorld = makeStream([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ]);
    firstWorld.stream.sync(0, 0);
    const changed = firstWorld.stream.getById("z:g1:0");
    changed.hp = 41;
    const dynamic = firstWorld.stream.spawn(30, 0, "runner");

    const deltas = firstWorld.stream.captureDelta();
    expect(deltas).toHaveLength(2);
    expect(deltas.find((dto) => dto.id === "z:g1:0")).toMatchObject({
      hp: 41,
    });
    expect(deltas.find((dto) => dto.id === "z:g1:0")).not.toHaveProperty(
      "animT",
    );
    expect(deltas.find((dto) => dto.id === dynamic.uid).type).toBe("runner");

    const secondWorld = makeStream([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ]);
    secondWorld.stream.restore(deltas);
    expect(secondWorld.stream.catalog.size).toBe(3);
    expect(secondWorld.stream.getById("z:g1:0").hp).toBe(41);
    expect(secondWorld.stream.getById("z:g1:1").hp).toBe(100);
    expect(secondWorld.stream.getById(dynamic.uid).type).toBe("runner");
  });

  it("мигрирует старое поле level при восстановлении этажа", () => {
    const { stream } = makeStream([{ x: 0, y: 0 }]);
    stream.restore([{ id: "z:g1:0", x: 0, y: 0, level: 2 }]);
    expect(stream.getById("z:g1:0").floor).toBe(2);
  });

  it("удерживает вторую активную область осады без выгрузки локальной", () => {
    const { city, stream } = makeStream([
      { x: 0, y: 0 },
      { x: 300, y: 0 },
      { x: 600, y: 0 },
    ]);
    stream.sync(0, 0, [{ x: 300, y: 0 }]);

    expect(stream.active.has("z:g1:0")).toBe(true);
    expect(stream.active.has("z:g1:1")).toBe(true);
    expect(stream.active.has("z:g1:2")).toBe(false);
    expect(city.zombies).toHaveLength(2);

    stream.sync(0, 0);
    expect(stream.active.has("z:g1:0")).toBe(true);
    expect(stream.active.has("z:g1:1")).toBe(false);
  });
});
