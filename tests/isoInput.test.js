import { describe, expect, it } from "vitest";
import { nextWeaponIndex } from "../src/iso/core/input.js";

describe("колесико оружия: циклический перебор имеющегося", () => {
  const owned = ["bow", "bat", "knife"];

  it("вперёд и назад по кругу", () => {
    expect(nextWeaponIndex(owned, 0, 1)).toBe(1);
    expect(nextWeaponIndex(owned, 2, 1)).toBe(0);
    expect(nextWeaponIndex(owned, 0, -1)).toBe(2);
    expect(nextWeaponIndex(owned, 1, -1)).toBe(0);
  });

  it("текущего оружия нет в списке (не подобрано): вперёд — первое, назад — последнее", () => {
    expect(nextWeaponIndex(owned, -1, 1)).toBe(0);
    expect(nextWeaponIndex(owned, -1, -1)).toBe(2);
  });

  it("один предмет: всегда он", () => {
    expect(nextWeaponIndex(["bow"], 0, 1)).toBe(0);
    expect(nextWeaponIndex(["bow"], 0, -1)).toBe(0);
    expect(nextWeaponIndex(["bow"], -1, 1)).toBe(0);
  });
});
