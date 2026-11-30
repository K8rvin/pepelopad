import { describe, expect, it } from "vitest";
import { createBarks, updateBarks } from "../src/iso/systems/barks.js";
import { createComic } from "../src/iso/ui/comic.js";
import { ZOMBIE_BARKS, NPC_BARKS } from "../src/iso/data/barks.js";

// Детерминизм: B.rng подменяется константой — все вероятностные проверки
// (0.24 hurt, 0.42 alert, 0.65 idle, 0.4 personal) и pick-индекс управляемы.
function setup(rng = 0) {
  const B = createBarks(7);
  B.rng = () => rng;
  B.cooldown = 0;
  const comic = createComic();
  const player = { x: 50, y: 50, level: 0 };
  return { B, comic, player };
}

const zombie = (x, y, type = "walker") => ({
  x,
  y,
  type,
  level: 0,
  dead: false,
  alertT: 0,
  hurtT: 0,
  summonCd: null,
});
const npc = (id, x, y) => ({
  id,
  x,
  y,
  level: 0,
  hidden: false,
  state: "idle",
});

function tick(
  B,
  comic,
  player,
  { zombies = [], npcs = [], survivors = [] },
  dt,
) {
  updateBarks(B, comic, { zombies, npcs, survivors, player }, dt);
}
const bubblesFor = (comic, actor) =>
  comic.bubbles.filter((b) => b.target === actor);

describe("createBarks и guard-условия", () => {
  it("сид даёт воспроизводимый rng, стартовый кулдаун 4, состояния — WeakMap", () => {
    const a = createBarks(7);
    const b = createBarks(7);
    expect(a.cooldown).toBe(4);
    expect(a.states).toBeInstanceOf(WeakMap);
    expect([a.rng(), a.rng(), a.rng()]).toEqual([b.rng(), b.rng(), b.rng()]);
  });

  it("без игрока или при dt <= 0 ничего не происходит", () => {
    const { B, comic } = setup();
    const z = zombie(55, 50);
    updateBarks(B, comic, { zombies: [z], player: null }, 1);
    updateBarks(B, comic, { zombies: [z], player: { x: 50, y: 50 } }, 0);
    expect(comic.bubbles).toHaveLength(0);
    expect(B.cooldown).toBe(0);
  });
});

describe("зомби: idle, кулдауны и антиповтор", () => {
  it("walker idle: think-пузырь из пула idle+special, ttl от длины, кулдаун 5", () => {
    const { B, comic, player } = setup();
    const z = zombie(55, 50);
    tick(B, comic, player, { zombies: [z] }, 25); // nextIdle 24 →due
    expect(comic.bubbles).toHaveLength(1);
    const b = comic.bubbles[0];
    const text = ZOMBIE_BARKS.walker.idle[0];
    expect(b.text).toBe(text);
    expect(b.kind).toBe("think");
    expect(b.target).toBe(z);
    expect(b.ttl).toBeCloseTo(Math.min(3.6, 1.9 + text.length * 0.025), 6);
    expect(B.cooldown).toBe(5); // неurgent: 5 + rng*3
  });

  it("глобальный кулдаун блокирует реплику, после сброса она проходит", () => {
    const { B, comic, player } = setup();
    const z = zombie(55, 50);
    B.cooldown = 100;
    tick(B, comic, player, { zombies: [z] }, 25);
    expect(comic.bubbles).toHaveLength(0);
    B.cooldown = 0;
    tick(B, comic, player, { zombies: [z] }, 40);
    expect(comic.bubbles).toHaveLength(1);
  });

  it("антиповтор: подряд идущие реплики одного зомби не совпадают", () => {
    const { B, comic, player } = setup();
    const z = zombie(55, 50);
    const pool = ZOMBIE_BARKS.walker.idle.concat(ZOMBIE_BARKS.walker.special);
    const texts = [];
    for (let i = 0; i < 6; i++) {
      B.cooldown = 0;
      tick(B, comic, player, { zombies: [z] }, 40);
      const mine = bubblesFor(comic, z);
      expect(mine).toHaveLength(1); // sayActor заменяет пузырь того же актёра
      texts.push(mine[0].text);
    }
    for (const t of texts) expect(pool).toContain(t);
    for (let i = 1; i < texts.length; i++)
      expect(texts[i]).not.toBe(texts[i - 1]);
  });

  it("hurt: срабатывает по фронту hurtT, кулдаун 6 глушит повторный урон", () => {
    const { B, comic, player } = setup();
    const z = zombie(55, 50);
    tick(B, comic, player, { zombies: [z] }, 0.1); // снимок hurtT = 0
    z.hurtT = 0.3;
    tick(B, comic, player, { zombies: [z] }, 0.1);
    const mine = bubblesFor(comic, z);
    expect(mine).toHaveLength(1);
    expect(ZOMBIE_BARKS.walker.hurt).toContain(mine[0].text);
    expect(mine[0].kind).toBe("alert");
    expect(B.cooldown).toBe(2.4); // urgent
    // повторный урон в окне hurtCd = 6 — без реплики
    z.hurtT = 0;
    tick(B, comic, player, { zombies: [z] }, 0.1);
    z.hurtT = 0.3;
    B.cooldown = 0;
    tick(B, comic, player, { zombies: [z] }, 0.1);
    expect(bubblesFor(comic, z)).toHaveLength(1);
  });

  it("alert: фронт alertT, кулдаун 9 глушит повторную тревогу", () => {
    const { B, comic, player } = setup();
    const z = zombie(55, 50);
    tick(B, comic, player, { zombies: [z] }, 0.1);
    z.alertT = 5;
    tick(B, comic, player, { zombies: [z] }, 0.1);
    const mine = bubblesFor(comic, z);
    expect(mine).toHaveLength(1);
    expect(ZOMBIE_BARKS.walker.alert).toContain(mine[0].text);
    z.alertT = 0;
    tick(B, comic, player, { zombies: [z] }, 0.1);
    z.alertT = 5;
    B.cooldown = 0;
    tick(B, comic, player, { zombies: [z] }, 0.1);
    expect(bubblesFor(comic, z)).toHaveLength(1);
  });

  it("Матка: скачок summonCd даёт special-реплику, idle только из idle-пула", () => {
    const { B, comic, player } = setup();
    const z = zombie(55, 50, "boss");
    z.summonCd = 0.5;
    tick(B, comic, player, { zombies: [z] }, 0.1);
    z.summonCd = 18; // сброс после призыва в combat.js
    tick(B, comic, player, { zombies: [z] }, 0.1);
    const mine = bubblesFor(comic, z);
    expect(mine).toHaveLength(1);
    expect(ZOMBIE_BARKS.boss.special).toContain(mine[0].text);
    expect(mine[0].kind).toBe("alert");

    const idle = setup();
    const z2 = zombie(55, 50, "boss");
    tick(idle.B, idle.comic, idle.player, { zombies: [z2] }, 25);
    expect(ZOMBIE_BARKS.boss.idle).toContain(idle.comic.bubbles[0].text);
  });

  it("мёртвый зомби и зомби на другом этаже молчат", () => {
    const { B, comic, player } = setup();
    const dead = zombie(55, 50);
    dead.dead = true;
    const upstairs = zombie(55, 50);
    upstairs.level = 1;
    tick(B, comic, player, { zombies: [dead, upstairs] }, 40);
    expect(comic.bubbles).toHaveLength(0);
  });
});

describe("NPC: близь, опасность и фильтры", () => {
  it("близость игрока (<3.6) даёт say-реплику после nearCd", () => {
    const { B, comic, player } = setup();
    const oleg = npc("oleg", 52, 50);
    tick(B, comic, player, { npcs: [oleg] }, 20); // nearCd 8 → 0
    const mine = bubblesFor(comic, oleg);
    expect(mine).toHaveLength(1);
    expect(NPC_BARKS.oleg.near).toContain(mine[0].text);
    expect(mine[0].kind).toBe("say");
  });

  it("тревожный зомби рядом (<8) даёт urgent-danger раньше near", () => {
    const { B, comic, player } = setup();
    const oleg = npc("oleg", 52, 50);
    const z = zombie(54, 50);
    z.alertT = 5;
    tick(B, comic, player, { zombies: [z], npcs: [oleg] }, 0.1);
    const mine = bubblesFor(comic, oleg);
    expect(mine).toHaveLength(1);
    expect(NPC_BARKS.oleg.danger).toContain(mine[0].text);
    expect(mine[0].kind).toBe("alert");
    expect(B.cooldown).toBe(2.4);
  });

  it("скрытый, мёртвый, неизвестный и дальний NPC молчат", () => {
    const cases = [
      { ...npc("oleg", 52, 50), hidden: true },
      { ...npc("oleg", 52, 50), state: "dead" },
      npc("unknown_npc", 52, 50),
      npc("oleg", 62, 50), // 12 м > 11
    ];
    for (const actor of cases) {
      const { B, comic, player } = setup();
      tick(B, comic, player, { npcs: [actor] }, 40);
      expect(comic.bubbles).toHaveLength(0);
    }
  });

  it("выживший-двойник видимого NPC не говорит дважды; одиночный говорит", () => {
    const { B, comic, player } = setup();
    const oleg = npc("oleg", 52, 50);
    const twin = { ...npc("oleg", 52, 50) };
    tick(B, comic, player, { npcs: [oleg], survivors: [twin] }, 20);
    expect(comic.bubbles).toHaveLength(1);
    expect(comic.bubbles[0].target).toBe(oleg);

    const solo = setup();
    const nina = npc("nina", 52, 50);
    tick(solo.B, solo.comic, solo.player, { survivors: [nina] }, 20);
    expect(solo.comic.bubbles).toHaveLength(1);
    expect(NPC_BARKS.nina.near).toContain(solo.comic.bubbles[0].text);
  });
});
