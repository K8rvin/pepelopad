import { describe, expect, it } from "vitest";
import { createCity } from "../src/iso/world/cityGen.js";
import { createVisibility } from "../src/iso/world/visibility.js";

function fixture() {
  const city = createCity(11, 4);
  const building = city.buildings.find(
    (b) => !b.locationId && b.floors === 1 && b.w > 10 && b.h > 9,
  );
  const player = {
    x: building.x + building.w / 2,
    y: building.y + building.h / 2,
    floor: 0,
  };
  const visibility = createVisibility(city);
  visibility.update(player);
  return { city, building, player, visibility };
}

describe("туман войны и линия обзора", () => {
  it("видит текущую комнату, но не противника за наружной стеной", () => {
    const { building, player, visibility } = fixture();
    const near = { x: player.x + 1, y: player.y, floor: 0 };
    const outside = {
      x: building.x - 2,
      y: player.y,
      floor: 0,
    };
    expect(visibility.isVisible(near)).toBe(true);
    expect(visibility.isVisible(outside)).toBe(false);
    expect(visibility.isVisible({ ...near, floor: 1 })).toBe(false);
  });

  it("открытый южный выход пропускает обзор", () => {
    const { building, visibility } = fixture();
    const player = {
      x: building.x + building.doorU,
      y: building.y + building.h - 1,
      floor: 0,
    };
    visibility.update(player);
    expect(
      visibility.isVisible({
        x: player.x,
        y: building.y + building.h + 2,
        floor: 0,
      }),
    ).toBe(true);
  });

  it("дальние сущности скрыты, assist снимает ограничение", () => {
    const { player, visibility } = fixture();
    const far = { x: player.x + 30, y: player.y, floor: 0 };
    expect(visibility.isVisible(far)).toBe(false);
    visibility.setEnhanced(true);
    expect(visibility.enhanced).toBe(true);
    expect(visibility.isVisible(far)).toBe(true);
    expect(visibility.isVisiblePoint(far.x, far.y)).toBe(true);
  });

  it("движение актёра за стену сбрасывает его кэш даже при неподвижном игроке", () => {
    const { building, player, visibility } = fixture();
    const actor = { x: player.x + 1, y: player.y, floor: 0 };
    expect(visibility.isVisible(actor)).toBe(true);
    actor.x = building.x - 2;
    visibility.update(player);
    expect(visibility.isVisible(actor)).toBe(false);
  });

  it("после телепорта пересчитывает кэш и видимые клетки", () => {
    const { building, player, visibility } = fixture();
    const inside = { x: player.x, y: player.y, floor: 0 };
    expect(visibility.isVisible(inside)).toBe(true);
    const revision = visibility.revision;
    player.x = building.x - 2;
    visibility.update(player);
    expect(visibility.revision).toBeGreaterThan(revision);
    expect(visibility.isVisible(inside)).toBe(false);
    expect(visibility.cellCount).toBeGreaterThan(0);
  });
});
