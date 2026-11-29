import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SPRITE_FILES, PORTRAIT_FILES } from "../src/iso/render/assets.js";
import { ICON_FILES } from "../src/iso/render/icons.js";

const GPT_KEYS = [
  "tree",
  "tree_dead",
  "furn_bed",
  "zombie_walk",
  "zombie_hurt",
  "zombie_fall",
  "zombie_attack",
  "runner",
  "runner_walk",
  "runner_hurt",
  "runner_fall",
  "runner_attack",
  "brute",
  "brute_walk",
  "brute_hurt",
  "brute_fall",
  "brute_attack",
  "matka",
  "matka_walk",
  "matka_hurt",
  "matka_fall",
  "matka_attack",
  "matka_walk_0",
  "matka_walk_1",
  "matka_walk_2",
  "matka_walk_3",
  "matka_walk_4",
  "matka_walk_5",
  "matka_walk_6",
  "matka_walk_7",
  "tree_birch",
  "tree_birch_sparse",
  "tree_dead_split",
  "bush_dusty",
  "stump_old",
  "branch_fallen",
  "street_bus_stop",
  "street_mailbox",
  "street_shopping_cart",
  "street_road_sign",
  "street_electric_cabinet",
  "street_barrier",
  "street_lamp",
  "street_trash_pile",
  "billboard_empty",
  "billboard_poster",
  "billboard_torn",
  "resident_man",
  "resident_woman",
  "base_window_barricade",
  "base_door_barricade",
  "base_bed",
  "base_medical",
  "base_workbench",
  "base_storage",
  "base_radio",
  "win_intact",
  "win_broken",
  "win_lit",
  "survivor",
  "survivor_bow_draw",
  "survivor_bow_release",
  "survivor_knife_attack",
  "survivor_bat_attack",
  "npc_oleg",
  "npc_vera",
  "npc_sanych",
  "npc_raya",
  "npc_masha",
  "furn_sink",
  "furn_stove",
  "furn_toilet",
  "furn_bathtub",
  "furn_bathroom_sink",
  "furn_nightstand",
  "furn_dresser",
  "furn_armchair",
  "furn_tv",
  "furn_bookcase",
  "furn_floor_lamp",
  "furn_table_lamp",
  "furn_chair",
  "furn_washer",
  "furn_dryer",
  "decor_rug",
  "decor_painting",
  "decor_clock",
  "decor_curtains",
  "decor_books",
  "decor_clothes",
  "decor_dishes",
  "decor_teddy",
  "decor_papers",
  "icon_wood",
  "icon_scrap",
  "icon_cloth",
  "icon_can",
  "icon_meds",
  "icon_arrow",
  "icon_fuel",
  "icon_part",
  "icon_torch",
  "tent_olive",
  "tent_tan",
  "crate_wood",
  "barricade",
  "barricade_gate",
  "generator",
  "story_radio",
  "training_dummy",
  "door_entry",
  "fire_0",
  "fire_1",
  "fire_2",
];

const file = (path) => new URL(`../${path}`, import.meta.url);

describe("GPT-ассеты и ссылки загрузчика", () => {
  it("все отобранные ID имеют runtime RGBA PNG, исходник и метаданные", () => {
    for (const key of GPT_KEYS) {
      const runtime = key.startsWith("icon_")
        ? ICON_FILES[key.slice(5)]
        : SPRITE_FILES[key];
      expect(runtime, key).toBeTruthy();
      expect(runtime.startsWith("tmp/"), key).toBe(false);
      const png = readFileSync(file(`public/${runtime}`));
      expect(png.subarray(1, 4).toString("ascii"), key).toBe("PNG");
      expect(png[25], `${key}: color type`).toBe(6);
      const source = `assets-src/generated/gpt_${key}_v1.png`;
      expect(existsSync(file(source)), key).toBe(true);
      const metadata = JSON.parse(readFileSync(file(`${source}.json`), "utf8"));
      expect(metadata.id).toBe(key);
      expect(metadata.source).toBe("GPT");
      expect(metadata.prompt.length).toBeGreaterThan(20);
      expect(metadata.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(metadata.runtime).toBe(`public/${runtime}`);
      expect(metadata.runtimeSize).toEqual([
        png.readUInt32BE(16),
        png.readUInt32BE(20),
      ]);
    }
  });

  it("портреты имеют runtime PNG, исходный JFIF и метаданные", () => {
    for (const [key, runtime] of Object.entries(PORTRAIT_FILES)) {
      const png = readFileSync(file(`public/${runtime}`));
      expect(png.subarray(1, 4).toString("ascii"), key).toBe("PNG");
      expect(png[25], key).toBe(6);
      const source = `assets-src/generated/gpt_${key}_v1.jfif`;
      expect(existsSync(file(source)), key).toBe(true);
      const metadata = JSON.parse(readFileSync(file(`${source}.json`), "utf8"));
      expect(metadata.id).toBe(key);
      expect(metadata.source).toContain("GPT");
      expect(metadata.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(metadata.runtime).toBe(`public/${runtime}`);
      expect(metadata.runtimeSize).toEqual([
        png.readUInt32BE(16),
        png.readUInt32BE(20),
      ]);
    }
  });

  it("повторяемый обработчик и все пути загрузчика существуют", () => {
    expect(existsSync(file("scripts/process_portraits.mjs"))).toBe(true);
    expect(existsSync(file("scripts/process_gpt_assets.py"))).toBe(true);
    expect(existsSync(file("scripts/process_props.mjs"))).toBe(true);
    expect(existsSync(file("scripts/process_icons.mjs"))).toBe(true);
    expect(existsSync(file("scripts/process_enemy_frames.mjs"))).toBe(true);
    for (const [key, path] of Object.entries({
      ...SPRITE_FILES,
      ...PORTRAIT_FILES,
      ...ICON_FILES,
    }))
      expect(existsSync(file(`public/${path}`)), key).toBe(true);
  });
});
