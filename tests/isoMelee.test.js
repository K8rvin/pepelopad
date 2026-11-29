import { describe, it, expect } from "vitest";
import {
  createCombat,
  initCombat,
  meleeAttack,
} from "../src/iso/systems/combat.js";
import {
  weaponDef,
  WEAPONS,
  FISTS,
  MELEE_ARC,
  MELEE_TARGET_RADIUS,
} from "../src/iso/data/weapons.js";
import { createSkills, gainXp, modifiers } from "../src/iso/systems/skills.js";
import { meleeSwingGeometry } from "../src/iso/render/melee.js";

function city(zombies) {
  return { zombies };
}
const z = (x, y, hp = 70) => ({
  x,
  y,
  hp,
  dead: false,
  type: "walker",
  level: 0,
});

describe("оружие: данные", () => {
  it("weaponDef: известные и кулаки по умолчанию", () => {
    expect(weaponDef("bat").kind).toBe("melee");
    expect(weaponDef("bow").kind).toBe("ranged");
    expect(weaponDef("unknown")).toEqual(FISTS);
    expect(WEAPONS.bat.dmg).toBeGreaterThan(WEAPONS.knife.dmg);
  });
});

describe("ближний удар", () => {
  it("бьёт зомби впереди в радиусе, кулдаун блокирует повтор", () => {
    initCombat(1);
    const C = createCombat();
    const c = city([z(1.5, 0)]);
    const hits = meleeAttack(
      C,
      { x: 0, y: 0, level: 0 },
      { x: 2, y: 0 },
      c,
      WEAPONS.bat,
    );
    expect(hits).toBe(1);
    expect(c.zombies[0].hp).toBe(70 - WEAPONS.bat.dmg);
    expect(C.meleeCd).toBeGreaterThan(0);
    expect(C.swingT).toBeGreaterThan(0);
    // повтор сразу — кулдаун
    expect(
      meleeAttack(C, { x: 0, y: 0, level: 0 }, { x: 2, y: 0 }, c, WEAPONS.bat),
    ).toBe(0);
  });
  it("добивает слабого зомби и вызывает onKill('melee')", () => {
    const C = createCombat();
    let src = null;
    C.onKill = (s) => (src = s);
    const c = city([{ ...z(1.2, 0, 10), type: "runner", face: -1 }]);
    meleeAttack(C, { x: 0, y: 0, level: 0 }, { x: 2, y: 0 }, c, WEAPONS.bat);
    expect(c.zombies[0].dead).toBe(true);
    expect(C.kills).toBe(1);
    expect(src).toBe("melee");
    expect(C.corpses[0]).toMatchObject({
      type: "runner",
      face: -1,
      scale: 0.92,
    });
  });
  it("нож сохраняет дальность и поражает центр цели только с учётом её радиуса", () => {
    const C = createCombat();
    const edge = WEAPONS.knife.range + MELEE_TARGET_RADIUS;
    const inside = z(edge, 0);
    const outside = z(edge + 0.01, 0);
    const c = city([inside, outside]);
    const hits = meleeAttack(
      C,
      { x: 0, y: 0, level: 0 },
      { x: 2, y: 0 },
      c,
      WEAPONS.knife,
    );
    expect(hits).toBe(1);
    expect(inside.hp).toBe(70 - WEAPONS.knife.dmg);
    expect(outside.hp).toBe(70);
    expect(C.swingRange).toBe(WEAPONS.knife.range);
  });
  it("не бьёт позади (дуга)", () => {
    const C = createCombat();
    const c = city([z(-1.5, 0)]);
    const hits = meleeAttack(
      C,
      { x: 0, y: 0, level: 0 },
      { x: 2, y: 0 },
      c,
      WEAPONS.bat,
    );
    expect(hits).toBe(0);
  });
  it("шум привлекает зомби в радиусе weapon.noise", () => {
    const C = createCombat();
    const near = z(5, 0);
    const c = city([near]);
    meleeAttack(C, { x: 0, y: 0, level: 0 }, { x: 2, y: 0 }, c, WEAPONS.bat);
    expect(near.alertT).toBeGreaterThan(0);
  });
  it("урон растёт с навыком ближнего боя", () => {
    const S = createSkills();
    const m0 = modifiers(S);
    gainXp(S, "melee", 1000);
    const m1 = modifiers(S);
    expect(m1.meleeDmgK).toBeGreaterThan(m0.meleeDmgK);
  });
});

describe("геометрия анимации ближнего удара", () => {
  it("кончик биты держит мировой радиус и проходит реальный сектор в любом направлении", () => {
    const actor = { x: 3, y: -2 };
    for (const aim of [0, Math.PI / 4, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const swing = {
        swingWeapon: "bat",
        swingRange: WEAPONS.bat.range,
        swingAng: aim,
      };
      for (const phase of [0, 0.5, 1]) {
        const { hand, tip } = meleeSwingGeometry(actor, swing, phase);
        expect(Math.hypot(tip.x - actor.x, tip.y - actor.y)).toBeCloseTo(
          WEAPONS.bat.range,
          10,
        );
        expect(Math.hypot(hand.x - actor.x, hand.y - actor.y)).toBeCloseTo(
          WEAPONS.bat.range - 0.85,
          10,
        );
        const angle = Math.atan2(tip.y - actor.y, tip.x - actor.x);
        let delta = angle - aim;
        while (delta > Math.PI) delta -= 2 * Math.PI;
        while (delta < -Math.PI) delta += 2 * Math.PI;
        expect(delta).toBeCloseTo(
          -MELEE_ARC + 2 * MELEE_ARC * phase * phase,
          10,
        );
      }
    }
  });
  it("нож делает прямой выпад с максимальной дальностью в середине", () => {
    const actor = { x: 3, y: -2 };
    for (const aim of [0, Math.PI / 4, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const swing = {
        swingWeapon: "knife",
        swingRange: WEAPONS.knife.range,
        swingAng: aim,
      };
      for (const phase of [0, 0.5, 1]) {
        const { tip } = meleeSwingGeometry(actor, swing, phase);
        expect(Math.atan2(tip.y - actor.y, tip.x - actor.x)).toBeCloseTo(
          aim,
          10,
        );
        expect(Math.hypot(tip.x - actor.x, tip.y - actor.y)).toBeCloseTo(
          WEAPONS.knife.range - 0.45 * (1 - Math.sin(Math.PI * phase)),
          10,
        );
      }
    }
  });
});
