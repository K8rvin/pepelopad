import { describe, expect, it } from "vitest";
import {
  chooseInteraction,
  nearestInteraction,
} from "../src/iso/systems/interactions.js";
import { NIGHT_CONE } from "../src/iso/render/lighting.js";

const inter = (objs) => ({
  objects: objs.map((o) => ({ action: "interact", ...o })),
});

describe("E по взгляду персонажа", () => {
  it("объект в конусе взгляда важнее ближайшего вне конуса", () => {
    const i = inter([
      { id: "near", x: 0, y: 0.9 },
      { id: "looked", x: 1.7, y: 0 },
    ]);
    expect(nearestInteraction(i, 0, 0, {}).id).toBe("near");
    expect(nearestInteraction(i, 0, 0, {}, 2.1, { x: 1, y: 0 }).id).toBe(
      "looked",
    );
  });
  it("взгляд в пустоту — прежнее поведение по дистанции", () => {
    const i = inter([
      { id: "near", x: 0, y: 0.9 },
      { id: "far", x: 1.7, y: 0 },
    ]);
    expect(nearestInteraction(i, 0, 0, {}, 2.1, { x: -1, y: 0 }).id).toBe(
      "near",
    );
  });
  it("граница конуса ±60° включительно", () => {
    const i = inter([
      { id: "edge", x: Math.cos(Math.PI / 3), y: Math.sin(Math.PI / 3) },
    ]);
    expect(nearestInteraction(i, 0, 0, {}, 2.1, { x: 1, y: 0 })?.id).toBe(
      "edge",
    );
  });
  it("единый выбор: курсор на рации важнее более близкого NPC", () => {
    const candidates = [
      { key: "object:radio", x: 1.7, y: 0 },
      { key: "npc:oleg", x: 0, y: 0.9 },
    ];
    expect(chooseInteraction(candidates, 0, 0, { x: 1, y: 0 }).key).toBe(
      "object:radio",
    );
    expect(chooseInteraction(candidates, 0, 0).key).toBe("npc:oleg");
  });
  it("текущая цель получает гистерезис против мерцания", () => {
    const candidates = [
      { key: "current", x: 1.2, y: 0 },
      { key: "other", x: 1.1, y: 0.12 },
    ];
    const look = { x: 1, y: 0 };
    expect(chooseInteraction(candidates, 0, 0, look).key).toBe("other");
    expect(chooseInteraction(candidates, 0, 0, look, "current").key).toBe(
      "current",
    );
  });
  it("при перекрытии спрайтов учитывается экранная позиция, а не только метры", () => {
    const candidates = [
      { key: "object:radio", x: 1, y: 0, screenDistance: 10 },
      { key: "loot:shelf", x: 0.5, y: 0, screenDistance: 80 },
    ];
    expect(chooseInteraction(candidates, 0, 0).key).toBe("object:radio");
  });
  it("ночной конус значительно больше прежнего 240×62", () => {
    expect(NIGHT_CONE.len).toBeGreaterThanOrEqual(500);
    expect(NIGHT_CONE.wid).toBeGreaterThanOrEqual(150);
  });
});
