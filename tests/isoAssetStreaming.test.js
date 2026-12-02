import { afterEach, describe, expect, it, vi } from "vitest";

async function setup() {
  vi.resetModules();
  const images = [];
  const idle = vi.fn();
  vi.stubGlobal("requestIdleCallback", idle);
  vi.stubGlobal(
    "Image",
    class {
      set src(value) {
        this._src = value;
        images.push(this);
      }

      get src() {
        return this._src;
      }
    },
  );
  vi.stubGlobal("document", {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        closePath: vi.fn(),
        fill: vi.fn(),
        ellipse: vi.fn(),
        stroke: vi.fn(),
      }),
    }),
  });
  const assets = await import("../src/iso/render/assets.js");
  return { assets, images, idle };
}

async function loadCore(assets, images) {
  const progress = [];
  const loading = assets.loadAssets((...args) => progress.push(args));
  expect(images).toHaveLength(74);
  for (const image of [...images]) image.onload();
  await loading;
  return progress;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("потоковая загрузка ассетов", () => {
  it("boot загружает 74 core-файла, но не обращается к lazy-группам", async () => {
    const { assets, images } = await setup();
    const progress = await loadCore(assets, images);
    const urls = images.map((image) => image.src);

    expect(urls).toHaveLength(74);
    expect(new Set(urls).size).toBe(74);
    expect(
      urls.some((url) =>
        /\/(furn_|decor_|base_|resident_|tent_|brute_|matka_)/.test(url),
      ),
    ).toBe(false);
    expect(
      urls.some((url) => /portrait_(vera|sanych|raya|masha)\.png$/.test(url)),
    ).toBe(false);
    expect(urls.some((url) => url.endsWith("/brute.png"))).toBe(true);
    expect(urls.some((url) => url.endsWith("/matka.png"))).toBe(true);
    expect(urls.some((url) => url.endsWith("/portrait_gg.png"))).toBe(true);
    expect(urls.some((url) => url.endsWith("/portrait_oleg.png"))).toBe(true);
    expect(progress.at(-1)).toEqual([1, "portraits"]);
    expect(assets.TEX.asphalt).toBeTruthy();
    expect(assets.SPRTEX.tree).toBeTruthy();
    expect(assets.SPRTEX.zombie).toBeTruthy();
    expect(assets.SPRTEX.portrait_gg).toBeTruthy();
    expect(assets.SPRTEX.furn_chair).toMatchObject({
      width: 128,
      height: 128,
    });
    expect(assets.assetGroupStatus("furniture")).toEqual({
      loaded: 0,
      total: 31,
      pending: 0,
    });
  });

  it("dedup возвращает один Promise и делает один request на ключ", async () => {
    const { assets, images } = await setup();
    await loadCore(assets, images);
    images.length = 0;

    const first = assets.ensureAssetGroup("furniture");
    const second = assets.ensureAssetGroup("furniture");
    expect(second).toBe(first);
    expect(images).toHaveLength(31);
    expect(new Set(images.map((image) => image.src)).size).toBe(31);
    expect(assets.assetGroupStatus("furniture")).toEqual({
      loaded: 0,
      total: 31,
      pending: 31,
    });

    images[0].onload();
    expect(assets.assetGroupStatus("furniture")).toEqual({
      loaded: 1,
      total: 31,
      pending: 30,
    });
    for (const image of images.slice(1)) image.onload();
    await first;

    expect(assets.assetGroupStatus("furniture")).toEqual({
      loaded: 31,
      total: 31,
      pending: 0,
    });
    const chair = images.find((image) => image.src.endsWith("furn_chair.png"));
    expect(assets.SPRTEX.furn_chair).toBe(chair);
    expect(assets.ensureAssetGroup("furniture")).toBe(first);
    expect(images).toHaveLength(31);
  });

  it("ошибка сети не reject'ит группу, а retry повторяет только failed key", async () => {
    const { assets, images } = await setup();
    await loadCore(assets, images);
    images.length = 0;

    const first = assets.ensureAssetGroup("base");
    expect(images).toHaveLength(11);
    for (const image of [...images]) {
      if (image.src.endsWith("resident_man.png")) image.onerror();
      else image.onload();
    }
    await expect(first).resolves.toBeUndefined();
    expect(assets.assetGroupStatus("base")).toEqual({
      loaded: 10,
      total: 11,
      pending: 0,
    });

    images.length = 0;
    const retry = assets.ensureAssetGroup("base");
    expect(retry).not.toBe(first);
    expect(assets.ensureAssetGroup("base")).toBe(retry);
    expect(images).toHaveLength(1);
    expect(images[0].src.endsWith("resident_man.png")).toBe(true);
    images[0].onload();
    await expect(retry).resolves.toBeUndefined();

    expect(assets.assetGroupStatus("base")).toEqual({
      loaded: 11,
      total: 11,
      pending: 0,
    });
    expect(assets.ensureAssetGroup("base")).toBe(retry);
    expect(images).toHaveLength(1);
  });

  it("warmup запускает furniture, base, brute, portraits по одной группе на idle", async () => {
    const { assets, images, idle } = await setup();
    await loadCore(assets, images);
    images.length = 0;

    for (const [index, count] of [31, 11, 16, 4].entries()) {
      expect(idle).toHaveBeenCalledTimes(index + 1);
      idle.mock.calls[index][0]();
      expect(images).toHaveLength(count);
      expect(idle).toHaveBeenCalledTimes(index + 1);
      for (const image of [...images]) image.onload();
      await assets.ensureAssetGroup(
        ["furniture", "base", "brute", "portraits"][index],
      );
      images.length = 0;
    }
    expect(idle).toHaveBeenCalledTimes(4);
    expect(images).toHaveLength(0);
  });
});
