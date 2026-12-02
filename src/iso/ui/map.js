// Изометрическая карта: кэшированный город, исследование и пользовательские метки.
import { ROAD, PITCH } from "../world/cityGen.js";
import { campDef } from "../systems/camps.js";

// изометрическая проекция мира в экран карты (2:1, как рендер)
export function worldToMap(wx, wy, view) {
  const ix = (wx - wy) * 32,
    iy = (wx + wy) * 16;
  const cx = (view.cx - view.cy) * 32,
    cy = (view.cx + view.cy) * 16;
  return {
    x: (ix - cx) * view.scale + view.w / 2,
    y: (iy - cy) * view.scale + view.h / 2,
  };
}

export function mapToWorld(mx, my, view) {
  const ix = (mx - view.w / 2) / view.scale + (view.cx - view.cy) * 32;
  const iy = (my - view.h / 2) / view.scale + (view.cx + view.cy) * 16;
  return { x: (ix / 32 + iy / 16) / 2, y: (iy / 16 - ix / 32) / 2 };
}

export function clampView(view, SIZE) {
  return {
    ...view,
    scale: Math.min(0.3, Math.max(0.002, view.scale)),
    cx: Math.min(SIZE, Math.max(0, view.cx)),
    cy: Math.min(SIZE, Math.max(0, view.cy)),
  };
}

const POI_COLOR = {
  Парк: "#78a85d",
  Супермаркет: "#ffbd52",
  Школа: "#68a9d2",
  Больница: "#e37768",
  Полиция: "#939de0",
  АЗС: "#e6a34d",
  Мотель: "#d7ad4f",
  Автомастерская: "#a4afb8",
};
const POI_LETTER = {
  Парк: "П",
  Супермаркет: "М",
  Школа: "Ш",
  Больница: "Б",
  Полиция: "О",
  АЗС: "З",
  Мотель: "М",
  Автомастерская: "А",
};
const FILTERS = [
  { key: "quests", label: "Цели" },
  { key: "poi", label: "POI" },
  { key: "camps", label: "Лагеря" },
  { key: "base", label: "База" },
  { key: "companion", label: "Спутник" },
  { key: "car", label: "Машина" },
  { key: "threats", label: "Угрозы" },
];
const CACHE_SCALE = 0.05;
const EXPLORE_CELL = 16;
const TAU = Math.PI * 2;

function quad(g, v, x1, y1, x2, y2) {
  const a = worldToMap(x1, y1, v),
    b = worldToMap(x2, y1, v),
    c = worldToMap(x2, y2, v),
    d = worldToMap(x1, y2, v);
  g.beginPath();
  g.moveTo(a.x, a.y);
  g.lineTo(b.x, b.y);
  g.lineTo(c.x, c.y);
  g.lineTo(d.x, d.y);
  g.closePath();
}

function entityPoint(entity) {
  return {
    x: entity.x + (entity.w || 0) / 2,
    y: entity.y + (entity.h || 0) / 2,
  };
}

function makeCanvas(doc) {
  return doc.createElement("canvas");
}

export function createMap({ minimapCanvas, bigRoot, city }) {
  const SIZE = city.SIZE;
  const doc = bigRoot.ownerDocument || document;
  const mm = minimapCanvas.getContext("2d");
  const MM = 168;
  minimapCanvas.width = MM;
  minimapCanvas.height = MM;

  bigRoot.innerHTML = `
    <style>
      #bigmap .map-panel { position:absolute; top:48px; left:16px; width:292px; padding:12px; box-sizing:border-box; color:#ece5d0; background:rgba(12,17,17,.94); border:1px solid #46534b; border-radius:4px; box-shadow:0 8px 30px #0008; }
      #bigmap .map-search { width:100%; box-sizing:border-box; padding:8px 10px; color:#f4efdf; background:#202a28; border:1px solid #59685d; border-radius:3px; outline:none; font:13px monospace; }
      #bigmap .map-search:focus { border-color:#d0904e; box-shadow:0 0 0 2px #d0904e33; }
      #bigmap .map-filters { display:flex; flex-wrap:wrap; gap:5px; margin-top:10px; }
      #bigmap .map-filter, #bigmap .map-tool, #bigmap .map-result, #bigmap .map-delete { border:1px solid #536157; border-radius:3px; color:#d8d4c7; background:#28322d; cursor:pointer; font:11px monospace; }
      #bigmap .map-filter { padding:5px 7px; }
      #bigmap .map-filter[aria-pressed="false"] { opacity:.48; background:#171d1a; text-decoration:line-through; }
      #bigmap .map-filter:hover, #bigmap .map-tool:hover, #bigmap .map-result:hover { color:#fff; border-color:#c28348; background:#39443a; }
      #bigmap .map-results { display:grid; gap:4px; margin-top:8px; }
      #bigmap .map-results:empty { display:none; }
      #bigmap .map-result { padding:7px 8px; text-align:left; }
      #bigmap .map-result small { display:block; margin-top:3px; color:#98a397; }
      #bigmap .map-tools { position:absolute; right:16px; top:52px; display:flex; gap:6px; }
      #bigmap .map-tool { min-width:34px; height:32px; padding:0 9px; background:rgba(26,34,29,.95); font-size:13px; }
      #bigmap .map-marker { position:absolute; left:16px; bottom:58px; display:flex; gap:6px; padding:9px; background:rgba(12,17,17,.95); border:1px solid #754b67; border-radius:4px; }
      #bigmap .map-marker[hidden] { display:none; }
      #bigmap .map-marker input { width:180px; padding:7px; color:#f4dce9; background:#292029; border:1px solid #875b78; border-radius:3px; font:12px monospace; }
      #bigmap .map-delete { padding:0 10px; color:#f0a7b8; border-color:#754b67; background:#38242e; }
      #bigmap .map-tooltip { position:absolute; z-index:3; max-width:250px; padding:8px 10px; pointer-events:none; color:#ece5d0; background:rgba(8,12,12,.96); border:1px solid #657469; border-radius:3px; box-shadow:0 3px 15px #0009; font:12px monospace; }
      #bigmap .map-tooltip[hidden] { display:none; }
      #bigmap .map-tooltip strong, #bigmap .map-tooltip span { display:block; }
      #bigmap .map-tooltip span { margin-top:4px; color:#aeb8ab; }
      #bigmap #bigmapTitle { z-index:2; }
      #bigmap #bigmapExplored { margin-left:12px; color:#86958a; font-size:10px; letter-spacing:0; }
      #bigmap #bigmapLegend { bottom:14px; max-width:70%; flex-wrap:wrap; gap:7px 13px; }
      #bigmap #bigmapHint { bottom:34px; }
      #bigmap #bigmapCoords { position:absolute; right:16px; bottom:14px; color:#9ca79a; font:10px monospace; pointer-events:none; }
      @media (max-width:700px) { #bigmap .map-panel { width:250px; } #bigmap #bigmapHint { display:none; } #bigmap #bigmapLegend { max-width:60%; } }
    </style>
    <canvas id="bigmapCv" aria-label="Карта города"></canvas>
    <div id="bigmapTitle">КАРТА РАЙОНА <span id="bigmapExplored"></span></div>
    <button id="bigmapClose" aria-label="Закрыть карту">×</button>
    <section class="map-panel" aria-label="Поиск и фильтры карты">
      <input id="bigmapSearch" class="map-search" type="search" placeholder="Найти POI…" autocomplete="off" aria-label="Поиск POI">
      <div id="bigmapSearchResults" class="map-results" role="listbox"></div>
      <div class="map-filters" role="group" aria-label="Слои карты">
        ${FILTERS.map(
          (f) =>
            `<button type="button" id="bigmapFilter-${f.key}" class="map-filter" data-filter="${f.key}" aria-pressed="true">${f.label}</button>`,
        ).join("")}
      </div>
    </section>
    <div class="map-tools" aria-label="Управление видом">
      <button type="button" id="bigmapZoomIn" class="map-tool" title="Приблизить" aria-label="Приблизить">+</button>
      <button type="button" id="bigmapZoomOut" class="map-tool" title="Отдалить" aria-label="Отдалить">−</button>
      <button type="button" id="bigmapCenterPlayer" class="map-tool">К игроку</button>
      <button type="button" id="bigmapFit" class="map-tool">Весь район</button>
    </div>
    <form id="bigmapMarkerForm" class="map-marker" hidden>
      <input id="bigmapMarkerName" maxlength="40" aria-label="Название метки" placeholder="Название метки">
      <button type="button" id="bigmapMarkerDelete" class="map-delete">Удалить</button>
    </form>
    <div id="bigmapTooltip" class="map-tooltip" hidden><strong id="bigmapTooltipName"></strong><span id="bigmapTooltipMeta"></span></div>
    <div id="bigmapLegend">
      <span><i style="background:#fff"></i>Вы</span>
      <span><i style="background:#ffbd52"></i>Основная цель</span>
      <span><i style="background:#79d5e3"></i>Побочная</span>
      <span><i style="background:#e58b4b"></i>Лагерь</span>
      <span><i style="background:#83d273"></i>База</span>
      <span><i style="background:#ed7daf"></i>Метка</span>
      <span><i style="background:#e35f52"></i>Угроза</span>
    </div>
    <div id="bigmapHint">ЛКМ — метка · колесо — масштаб · перетаскивание — обзор · M / Esc — закрыть</div>
    <div id="bigmapCoords"></div>`;

  const bigCv = bigRoot.querySelector("#bigmapCv");
  const bg = bigCv.getContext("2d");
  const search = bigRoot.querySelector("#bigmapSearch");
  const searchResults = bigRoot.querySelector("#bigmapSearchResults");
  const tooltip = bigRoot.querySelector("#bigmapTooltip");
  const tooltipName = bigRoot.querySelector("#bigmapTooltipName");
  const tooltipMeta = bigRoot.querySelector("#bigmapTooltipMeta");
  const markerForm = bigRoot.querySelector("#bigmapMarkerForm");
  const markerName = bigRoot.querySelector("#bigmapMarkerName");
  const coords = bigRoot.querySelector("#bigmapCoords");
  const exploredLabel = bigRoot.querySelector("#bigmapExplored");
  const filterButtons = Object.fromEntries(
    FILTERS.map((f) => [
      f.key,
      bigRoot.querySelector(`#bigmapFilter-${f.key}`),
    ]),
  );
  const filters = Object.fromEntries(FILTERS.map((f) => [f.key, true]));
  const fogCanvas = makeCanvas(doc);
  const fog = fogCanvas.getContext("2d");
  const chunkCache = new Map();
  const buildingBuckets = new Map();
  const unitView = { cx: 0, cy: 0, scale: 1, w: 0, h: 0 };
  const chunksN = Math.ceil(SIZE / PITCH);
  const exploreW = Math.ceil(SIZE / EXPLORE_CELL);
  const exploreH = exploreW;
  const explored = new Uint8Array(exploreW * exploreH);
  const pois = city.buildings.filter((b) => b.poi);
  let exploredCount = 0;
  let bigOpen = false;
  let hasView = false;
  let view = { cx: SIZE / 2, cy: SIZE / 2, scale: 0.01, w: 800, h: 600 };
  let marker = null;
  let state = null;
  let acc = 0;
  let drag = null;
  let hitTargets = [];
  let hovered = null;

  for (const b of city.buildings) {
    const x0 = Math.max(0, Math.floor(b.x / PITCH));
    const y0 = Math.max(0, Math.floor(b.y / PITCH));
    const x1 = Math.min(chunksN - 1, Math.floor((b.x + b.w) / PITCH));
    const y1 = Math.min(chunksN - 1, Math.floor((b.y + b.h) / PITCH));
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++) {
        const key = `${cx},${cy}`;
        if (!buildingBuckets.has(key)) buildingBuckets.set(key, []);
        buildingBuckets.get(key).push(b);
      }
  }

  function isoBounds(x0, y0, x1, y1) {
    return {
      left: (x0 - y1) * 32,
      right: (x1 - y0) * 32,
      top: (x0 + y0) * 16,
      bottom: (x1 + y1) * 16,
    };
  }

  function getChunk(cx, cy) {
    const key = `${cx},${cy}`;
    if (chunkCache.has(key)) return chunkCache.get(key);
    const x0 = cx * PITCH,
      y0 = cy * PITCH,
      x1 = Math.min(SIZE, x0 + PITCH),
      y1 = Math.min(SIZE, y0 + PITCH);
    const bounds = isoBounds(x0, y0, x1, y1);
    const pad = 3;
    const canvas = makeCanvas(doc);
    canvas.width =
      Math.ceil((bounds.right - bounds.left) * CACHE_SCALE) + pad * 2;
    canvas.height =
      Math.ceil((bounds.bottom - bounds.top) * CACHE_SCALE) + pad * 2;
    const g = canvas.getContext("2d");
    g.setTransform(
      CACHE_SCALE,
      0,
      0,
      CACHE_SCALE,
      pad - bounds.left * CACHE_SCALE,
      pad - bounds.top * CACHE_SCALE,
    );
    quad(g, unitView, x0, y0, x1, y1);
    g.save();
    g.clip();
    g.fillStyle = "#1b2420";
    g.fill();
    g.fillStyle = "#35403f";
    for (let k = 0; k <= city.nb; k++) {
      const rx0 = Math.max(x0, k * PITCH),
        rx1 = Math.min(x1, k * PITCH + ROAD),
        ry0 = Math.max(y0, k * PITCH),
        ry1 = Math.min(y1, k * PITCH + ROAD);
      if (rx1 > rx0) {
        quad(g, unitView, rx0, y0, rx1, y1);
        g.fill();
      }
      if (ry1 > ry0) {
        quad(g, unitView, x0, ry0, x1, ry1);
        g.fill();
      }
    }
    for (const b of buildingBuckets.get(key) || []) {
      quad(g, unitView, b.x, b.y, b.x + b.w, b.y + b.h);
      g.fillStyle = b.poi ? POI_COLOR[b.poi] || "#a59d82" : "#58635b";
      g.fill();
      g.strokeStyle = b.poi ? "#17201dcc" : "#29332dcc";
      g.lineWidth = 1 / CACHE_SCALE;
      g.stroke();
    }
    g.restore();
    const chunk = { canvas, bounds, pad };
    chunkCache.set(key, chunk);
    return chunk;
  }

  function drawStatic(g, v) {
    g.fillStyle = "#09100f";
    g.fillRect(0, 0, v.w, v.h);
    quad(g, v, 0, 0, SIZE, SIZE);
    g.fillStyle = "#18211d";
    g.fill();
    const centerX = (v.cx - v.cy) * 32,
      centerY = (v.cx + v.cy) * 16;
    const ratio = v.scale / CACHE_SCALE;
    for (let cy = 0; cy < chunksN; cy++)
      for (let cx = 0; cx < chunksN; cx++) {
        const x0 = cx * PITCH,
          y0 = cy * PITCH,
          x1 = Math.min(SIZE, x0 + PITCH),
          y1 = Math.min(SIZE, y0 + PITCH);
        const bounds = isoBounds(x0, y0, x1, y1);
        const left = (bounds.left - centerX) * v.scale + v.w / 2;
        const right = (bounds.right - centerX) * v.scale + v.w / 2;
        const top = (bounds.top - centerY) * v.scale + v.h / 2;
        const bottom = (bounds.bottom - centerY) * v.scale + v.h / 2;
        if (right < -8 || left > v.w + 8 || bottom < -8 || top > v.h + 8)
          continue;
        const chunk = getChunk(cx, cy);
        g.drawImage(
          chunk.canvas,
          left - chunk.pad * ratio,
          top - chunk.pad * ratio,
          chunk.canvas.width * ratio,
          chunk.canvas.height * ratio,
        );
      }
  }

  function drawRoads(g, v) {
    g.fillStyle = "rgba(80,94,91,.38)";
    for (let k = 0; k <= city.nb; k++) {
      quad(g, v, k * PITCH, 0, k * PITCH + ROAD, SIZE);
      g.fill();
      quad(g, v, 0, k * PITCH, SIZE, k * PITCH + ROAD);
      g.fill();
    }
  }

  function exploreAt(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const px = Math.floor(x / EXPLORE_CELL),
      py = Math.floor(y / EXPLORE_CELL);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const cx = px + dx,
          cy = py + dy;
        if (cx < 0 || cy < 0 || cx >= exploreW || cy >= exploreH) continue;
        const i = cy * exploreW + cx;
        if (!explored[i]) {
          explored[i] = 1;
          exploredCount++;
        }
      }
  }

  function drawFog(g, v, visibility, floor = 0) {
    if (visibility?.enhanced) return;
    if (fogCanvas.width !== v.w) fogCanvas.width = v.w;
    if (fogCanvas.height !== v.h) fogCanvas.height = v.h;
    fog.globalCompositeOperation = "source-over";
    fog.clearRect(0, 0, v.w, v.h);
    quad(fog, v, 0, 0, SIZE, SIZE);
    fog.fillStyle = "rgba(3,8,10,.88)";
    fog.fill();
    fog.globalCompositeOperation = "destination-out";
    fog.fillStyle = "#000";
    for (let i = 0; i < explored.length; i++) {
      if (!explored[i]) continue;
      const x = (i % exploreW) * EXPLORE_CELL,
        y = Math.floor(i / exploreW) * EXPLORE_CELL;
      quad(
        fog,
        v,
        x,
        y,
        Math.min(SIZE, x + EXPLORE_CELL),
        Math.min(SIZE, y + EXPLORE_CELL),
      );
      fog.fill();
    }
    fog.globalCompositeOperation = "source-over";
    g.drawImage(fogCanvas, 0, 0);
    if (visibility) {
      fog.globalCompositeOperation = "source-over";
      fog.clearRect(0, 0, v.w, v.h);
      quad(fog, v, 0, 0, SIZE, SIZE);
      fog.fillStyle = "rgba(3,8,10,.56)";
      fog.fill();
      fog.globalCompositeOperation = "destination-out";
      for (let cy = 0; cy < exploreH; cy++)
        for (let cx = 0; cx < exploreW; cx++) {
          const x = cx * EXPLORE_CELL;
          const y = cy * EXPLORE_CELL;
          if (
            !visibility.isVisiblePoint(
              x + EXPLORE_CELL / 2,
              y + EXPLORE_CELL / 2,
              floor,
            )
          )
            continue;
          quad(
            fog,
            v,
            x,
            y,
            Math.min(SIZE, x + EXPLORE_CELL),
            Math.min(SIZE, y + EXPLORE_CELL),
          );
          fog.fill();
        }
      fog.globalCompositeOperation = "source-over";
      g.drawImage(fogCanvas, 0, 0);
    }
    drawRoads(g, v);
  }

  function playerAngle(player) {
    if (player.dir && typeof player.dir === "object") {
      const dx = (player.dir.x || 0) - (player.dir.y || 0),
        dy = ((player.dir.x || 0) + (player.dir.y || 0)) / 2;
      if (dx || dy) return Math.atan2(dy, dx);
    }
    if (player.dir === "up") return -Math.PI / 2;
    if (player.dir === "down") return Math.PI / 2;
    if (player.dir === "left") return Math.PI;
    if (player.dir === "right") return 0;
    return (player.face ?? 1) < 0 ? Math.PI : 0;
  }

  function icon(g, x, y, kind, r, extra = {}) {
    g.save();
    g.translate(x, y);
    if (kind === "player") {
      g.rotate(playerAngle(extra) + Math.PI / 2);
      g.fillStyle = "#0a1012";
      g.beginPath();
      g.arc(0, 0, r + 3, 0, TAU);
      g.fill();
      g.fillStyle = "#f8f5e9";
      g.beginPath();
      g.moveTo(0, -r - 4);
      g.lineTo(r + 1, r + 2);
      g.lineTo(0, r * 0.45);
      g.lineTo(-r - 1, r + 2);
      g.closePath();
      g.fill();
    } else if (kind === "quest") {
      g.fillStyle = "#ffbd52";
      g.strokeStyle = "#281b0b";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, -r - 2);
      g.lineTo(r + 2, 0);
      g.lineTo(0, r + 2);
      g.lineTo(-r - 2, 0);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = "#17130c";
      g.font = `bold ${r + 3}px monospace`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("!", 0, 1);
    } else if (kind === "side") {
      g.strokeStyle = "#79d5e3";
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.stroke();
      g.beginPath();
      g.moveTo(-r - 3, 0);
      g.lineTo(r + 3, 0);
      g.moveTo(0, -r - 3);
      g.lineTo(0, r + 3);
      g.stroke();
    } else if (kind === "camp") {
      g.fillStyle = "#e58b4b";
      g.strokeStyle = "#301d11";
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(0, -r - 2);
      g.lineTo(r + 2, r + 1);
      g.lineTo(-r - 2, r + 1);
      g.closePath();
      g.fill();
      g.stroke();
    } else if (kind === "base") {
      g.fillStyle = "#83d273";
      g.strokeStyle = "#162513";
      g.lineWidth = 1.5;
      g.fillRect(-r, -r, r * 2, r * 2);
      g.strokeRect(-r, -r, r * 2, r * 2);
      g.fillStyle = "#162513";
      g.fillRect(-1, -r + 2, 2, r * 2 - 4);
    } else if (kind === "marker") {
      g.fillStyle = "#ed7daf";
      g.strokeStyle = "#321525";
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(0, -r - 4);
      g.bezierCurveTo(r + 5, -r - 4, r + 5, 1, 0, r + 5);
      g.bezierCurveTo(-r - 5, 1, -r - 5, -r - 4, 0, -r - 4);
      g.fill();
      g.stroke();
      g.fillStyle = "#321525";
      g.beginPath();
      g.arc(0, -r + 1, 2, 0, TAU);
      g.fill();
    } else if (kind === "companion") {
      g.fillStyle = "#101713";
      g.beginPath();
      g.arc(0, 0, r + 2, 0, TAU);
      g.fill();
      g.fillStyle = "#b7ed68";
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.fill();
      g.fillStyle = "#25321b";
      g.fillRect(-1, -r + 2, 2, r * 2 - 4);
    } else if (kind === "car") {
      g.fillStyle = "#9db5c3";
      g.strokeStyle = "#182329";
      g.lineWidth = 1.5;
      g.fillRect(-r - 2, -r + 1, r * 2 + 4, r * 2 - 2);
      g.strokeRect(-r - 2, -r + 1, r * 2 + 4, r * 2 - 2);
      g.fillStyle = "#263840";
      g.fillRect(-r + 1, -r + 3, r * 2 - 2, r);
    } else if (kind === "poi") {
      g.fillStyle = extra.color || "#d8cfb5";
      g.strokeStyle = "#111917";
      g.lineWidth = 2;
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.fill();
      g.stroke();
      g.fillStyle = "#15201c";
      g.font = `bold ${Math.max(8, r + 2)}px monospace`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(extra.letter || "•", 0, 0.5);
    }
    g.restore();
  }

  function addHit(v, p, wx, wy, name, kind, radius = 12) {
    hitTargets.push({ x: p.x, y: p.y, wx, wy, name, kind, radius });
  }

  function visible(p, v, margin = 30) {
    return !(
      p.x < -margin ||
      p.x > v.w + margin ||
      p.y < -margin ||
      p.y > v.h + margin
    );
  }

  function placeLabels(g, v, labels) {
    const occupied = [
      { x: 8, y: 42, w: 316, h: 225 },
      { x: v.w - 330, y: 42, w: 322, h: 48 },
    ];
    g.font = "bold 11px monospace";
    g.textBaseline = "middle";
    labels.sort((a, b) => a.priority - b.priority || a.y - b.y);
    for (const label of labels) {
      const width = g.measureText(label.text).width + 10;
      const candidates = [
        { x: label.x - width / 2, y: label.y - 24 },
        { x: label.x - width / 2, y: label.y + 13 },
        { x: label.x + 11, y: label.y - 6 },
        { x: label.x - width - 11, y: label.y - 6 },
        { x: label.x - width / 2, y: label.y - 38 },
      ];
      const rect = candidates.find((r) => {
        if (r.x < 5 || r.y < 44 || r.x + width > v.w - 5 || r.y + 18 > v.h - 35)
          return false;
        return !occupied.some(
          (o) =>
            r.x < o.x + o.w &&
            r.x + width > o.x &&
            r.y < o.y + o.h &&
            r.y + 18 > o.y,
        );
      });
      if (!rect) continue;
      occupied.push({ ...rect, w: width, h: 18 });
      g.fillStyle = "rgba(7,12,12,.82)";
      g.fillRect(rect.x, rect.y, width, 18);
      g.fillStyle = label.color;
      g.textAlign = "left";
      g.fillText(label.text, rect.x + 5, rect.y + 9);
    }
  }

  function drawWorld(g, v, s, detailed) {
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    g.clearRect(0, 0, v.w, v.h);
    drawStatic(g, v);
    drawFog(g, v, s.visibility, s.player.floor || 0);
    hitTargets = detailed ? [] : hitTargets;
    const labels = [];
    const label = (text, p, color, priority = 5) => {
      if (detailed) labels.push({ text, x: p.x, y: p.y, color, priority });
    };
    const player = s.player;

    if (filters.threats && s.zombies) {
      let n = 0;
      for (const z of s.zombies) {
        if (z.dead || (s.visibility && !s.visibility.isVisible(z))) continue;
        const distance = Math.hypot(z.x - player.x, z.y - player.y);
        if (distance > 150) continue;
        const p = worldToMap(z.x, z.y, v);
        if (!visible(p, v, 5)) continue;
        const active = z.alerted || z.aggro || z.state === "chase";
        g.fillStyle = active ? "#ff6656" : "rgba(218,82,70,.78)";
        g.beginPath();
        g.arc(p.x, p.y, detailed ? (active ? 3.5 : 2.3) : 1.8, 0, TAU);
        g.fill();
        if (detailed) addHit(v, p, z.x, z.y, z.name || "Зомби", "Угроза", 8);
        if (++n >= 300) break;
      }
    }

    if (filters.poi)
      for (const b of pois) {
        const w = entityPoint(b),
          p = worldToMap(w.x, w.y, v);
        if (!visible(p, v)) continue;
        const r = detailed ? 7 : 3.5;
        icon(g, p.x, p.y, "poi", r, {
          color: POI_COLOR[b.poi],
          letter: POI_LETTER[b.poi],
        });
        if (detailed) {
          addHit(v, p, w.x, w.y, b.poi, "Место интереса", 13);
          if (v.scale > 0.008) label(b.poi, p, POI_COLOR[b.poi] || "#ddd", 6);
        }
      }

    if (filters.camps && s.camps)
      for (const c of s.camps) {
        const p = worldToMap(c.x, c.y, v);
        if (!visible(p, v)) continue;
        const name = campDef(c)?.name || "Лагерь";
        icon(g, p.x, p.y, "camp", detailed ? 6 : 3.5);
        if (detailed) {
          addHit(v, p, c.x, c.y, name, "Лагерь выживших");
          label(name, p, "#e8a16e", 4);
        }
      }

    if (filters.base && s.base?.founded) {
      const p = worldToMap(s.base.x, s.base.y, v);
      if (visible(p, v)) {
        icon(g, p.x, p.y, "base", detailed ? 6 : 3.5);
        if (detailed) {
          addHit(v, p, s.base.x, s.base.y, "База", "Убежище");
          label("База", p, "#9ce58a", 2);
        }
      }
    }

    if (
      filters.car &&
      s.car &&
      (!s.visibility || s.visibility.isVisible(s.car))
    ) {
      const w = entityPoint(s.car),
        p = worldToMap(w.x, w.y, v);
      if (visible(p, v)) {
        icon(g, p.x, p.y, "car", detailed ? 6 : 3.5);
        if (detailed) {
          addHit(v, p, w.x, w.y, s.car.name || "Автомобиль", "Транспорт");
          label("Машина", p, "#b8cfdb", 5);
        }
      }
    }

    if (
      filters.companion &&
      s.companion &&
      (!s.visibility || s.visibility.isVisible(s.companion))
    ) {
      const p = worldToMap(s.companion.x, s.companion.y, v);
      if (visible(p, v)) {
        const name = s.companion.name || "Спутник";
        icon(g, p.x, p.y, "companion", detailed ? 5 : 3.5);
        if (detailed) {
          addHit(v, p, s.companion.x, s.companion.y, name, "Спутник");
          label(name, p, "#b7ed68", 3);
        }
      }
    }

    if (
      filters.quests &&
      s.sideQuestTarget &&
      s.sideQuestTarget !== s.questTarget
    ) {
      const w = entityPoint(s.sideQuestTarget),
        p = worldToMap(w.x, w.y, v);
      if (visible(p, v)) {
        icon(g, p.x, p.y, "side", detailed ? 7 : 4);
        if (detailed) {
          addHit(v, p, w.x, w.y, "Побочная цель", "Задание");
          label("Побочная", p, "#9be5ee", 1);
        }
      }
    }

    if (filters.quests && s.questTarget) {
      const w = entityPoint(s.questTarget),
        p = worldToMap(w.x, w.y, v);
      if (visible(p, v)) {
        const pulse = detailed ? 2 + Math.sin(performance.now() / 250) : 0;
        icon(g, p.x, p.y, "quest", (detailed ? 7 : 4) + pulse);
        if (detailed) {
          addHit(v, p, w.x, w.y, "Основная цель", "Задание", 15);
          label("Основная цель", p, "#ffca70", 0);
        }
      }
    }

    if (marker) {
      const p = worldToMap(marker.x, marker.y, v),
        pp = worldToMap(player.x, player.y, v);
      g.save();
      g.strokeStyle = "rgba(237,125,175,.72)";
      g.lineWidth = detailed ? 1.5 : 1;
      g.setLineDash(detailed ? [6, 5] : [3, 4]);
      g.beginPath();
      g.moveTo(pp.x, pp.y);
      g.lineTo(p.x, p.y);
      g.stroke();
      g.restore();
      if (visible(p, v)) {
        icon(g, p.x, p.y, "marker", detailed ? 6 : 4);
        if (detailed) {
          addHit(v, p, marker.x, marker.y, marker.name, "Ваша метка", 14);
          label(marker.name, p, "#f29bc0", 1);
        }
      }
    }

    const pp = worldToMap(player.x, player.y, v);
    icon(g, pp.x, pp.y, "player", detailed ? 6 : 4, player);
    if (detailed) {
      addHit(v, pp, player.x, player.y, "Вы", "Положение игрока", 14);
      label("Вы", pp, "#fff", 0);
    }
    if (detailed) placeLabels(g, v, labels);
  }

  function drawMinimap(s) {
    const v = {
      cx: s.player.x,
      cy: s.player.y,
      scale: MM / (240 * 48),
      w: MM,
      h: MM,
    };
    drawWorld(mm, v, s, false);
    mm.strokeStyle = "#71806a";
    mm.lineWidth = 1;
    mm.strokeRect(0.5, 0.5, MM - 1, MM - 1);
    mm.fillStyle = "rgba(6,10,9,.75)";
    mm.fillRect(MM - 64, MM - 16, 64, 16);
    mm.fillStyle = "#c0bca7";
    mm.font = "9px monospace";
    mm.textAlign = "right";
    mm.textBaseline = "alphabetic";
    mm.fillText("M — карта", MM - 5, MM - 5);
  }

  function updateExploredLabel() {
    exploredLabel.textContent = `исследовано ${Math.round((exploredCount / explored.length) * 100)}%`;
  }

  function redraw() {
    if (!bigOpen || !state) return;
    drawWorld(bg, view, state, true);
    updateExploredLabel();
    if (hovered) showTooltip(hovered);
  }

  function update(dt, s) {
    state = s;
    if (!s?.player) return;
    exploreAt(s.player.x, s.player.y);
    acc += Math.max(0, dt || 0);
    if (acc < 0.2) return;
    acc %= 0.2;
    drawMinimap(s);
    redraw();
  }

  function fitBig() {
    bigCv.width = Math.max(320, bigRoot.clientWidth || innerWidth);
    bigCv.height = Math.max(240, bigRoot.clientHeight || innerHeight);
    view.w = bigCv.width;
    view.h = bigCv.height;
  }

  function resetBigView() {
    view.cx = SIZE / 2;
    view.cy = SIZE / 2;
    view.scale =
      Math.min(view.w / (2 * SIZE * 32), view.h / (2 * SIZE * 16)) * 0.92;
    view = clampView(view, SIZE);
  }

  function centerOn(x, y, scale = null) {
    view.cx = x;
    view.cy = y;
    if (scale !== null) view.scale = scale;
    view = clampView(view, SIZE);
    hovered = null;
    tooltip.hidden = true;
    redraw();
  }

  function open() {
    if (bigOpen) return;
    bigOpen = true;
    bigRoot.style.display = "block";
    fitBig();
    if (!hasView) resetBigView();
    hasView = true;
    syncMarkerEditor();
    redraw();
  }

  function close() {
    bigOpen = false;
    drag = null;
    hovered = null;
    tooltip.hidden = true;
    bigRoot.style.display = "none";
  }

  function setMarker(data) {
    if (!data || !Number.isFinite(data.x) || !Number.isFinite(data.y)) {
      marker = null;
    } else {
      marker = {
        x: Math.max(0, Math.min(SIZE, data.x)),
        y: Math.max(0, Math.min(SIZE, data.y)),
        name:
          String(data.name || "")
            .trim()
            .slice(0, 40) || "Моя метка",
      };
    }
    syncMarkerEditor();
    redraw();
  }

  function getMarker() {
    return marker ? { ...marker } : null;
  }

  function syncMarkerEditor() {
    markerForm.hidden = !marker;
    markerName.value = marker?.name || "";
  }

  function getState() {
    const cells = [];
    for (let i = 0; i < explored.length; i++) if (explored[i]) cells.push(i);
    return { version: 1, marker: getMarker(), explored: cells };
  }

  function restoreState(data) {
    explored.fill(0);
    exploredCount = 0;
    if (data && Array.isArray(data.explored))
      for (const i of data.explored) {
        if (
          !Number.isInteger(i) ||
          i < 0 ||
          i >= explored.length ||
          explored[i]
        )
          continue;
        explored[i] = 1;
        exploredCount++;
      }
    setMarker(data?.marker || null);
    updateExploredLabel();
    redraw();
  }

  function showTooltip(target) {
    if (!state?.player) return;
    const distance = Math.hypot(
      target.wx - state.player.x,
      target.wy - state.player.y,
    );
    tooltipName.textContent = target.name;
    tooltipMeta.textContent = `${target.kind} · ${Math.round(distance)} м`;
    tooltip.hidden = false;
    const x = Math.min(innerWidth - tooltip.offsetWidth - 10, target.sx + 14);
    const y = Math.min(innerHeight - tooltip.offsetHeight - 10, target.sy + 14);
    tooltip.style.left = `${Math.max(8, x)}px`;
    tooltip.style.top = `${Math.max(8, y)}px`;
  }

  function updateHover(e) {
    const r = bigCv.getBoundingClientRect();
    const mx = e.clientX - r.left,
      my = e.clientY - r.top;
    let best = null,
      bestD = Infinity;
    for (const target of hitTargets) {
      const d = Math.hypot(mx - target.x, my - target.y);
      if (d <= target.radius && d < bestD) {
        best = target;
        bestD = d;
      }
    }
    hovered = best ? { ...best, sx: e.clientX, sy: e.clientY } : null;
    if (hovered) showTooltip(hovered);
    else tooltip.hidden = true;
    const w = mapToWorld(mx, my, view);
    coords.textContent = `X ${Math.round(w.x)} · Y ${Math.round(w.y)}`;
  }

  function zoomAt(factor, mx = view.w / 2, my = view.h / 2) {
    const before = mapToWorld(mx, my, view);
    view.scale *= factor;
    view = clampView(view, SIZE);
    const after = mapToWorld(mx, my, view);
    view.cx += before.x - after.x;
    view.cy += before.y - after.y;
    view = clampView(view, SIZE);
    redraw();
  }

  function renderSearch() {
    const query = search.value.trim().toLocaleLowerCase("ru");
    searchResults.innerHTML = "";
    if (!query) return;
    const matches = pois
      .filter((b) => b.poi.toLocaleLowerCase("ru").includes(query))
      .slice(0, 6);
    for (const b of matches) {
      const button = doc.createElement("button");
      button.type = "button";
      button.className = "map-result";
      button.dataset.poiId = String(b.id);
      button.setAttribute("role", "option");
      const name = doc.createElement("span");
      name.textContent = b.poi;
      const meta = doc.createElement("small");
      meta.textContent = `X ${Math.round(b.x + b.w / 2)} · Y ${Math.round(b.y + b.h / 2)}`;
      button.append(name, meta);
      searchResults.append(button);
    }
    if (!matches.length) {
      const empty = doc.createElement("div");
      empty.className = "map-result";
      empty.textContent = "Ничего не найдено";
      searchResults.append(empty);
    }
  }

  bigRoot.querySelector("#bigmapClose").addEventListener("click", close);
  bigRoot.querySelector("#bigmapCenterPlayer").addEventListener("click", () => {
    if (state?.player)
      centerOn(state.player.x, state.player.y, Math.max(view.scale, 0.025));
  });
  bigRoot.querySelector("#bigmapFit").addEventListener("click", () => {
    resetBigView();
    centerOn(view.cx, view.cy);
  });
  bigRoot
    .querySelector("#bigmapZoomIn")
    .addEventListener("click", () => zoomAt(1.25));
  bigRoot
    .querySelector("#bigmapZoomOut")
    .addEventListener("click", () => zoomAt(0.8));
  for (const f of FILTERS)
    filterButtons[f.key].addEventListener("click", () => {
      filters[f.key] = !filters[f.key];
      filterButtons[f.key].setAttribute("aria-pressed", String(filters[f.key]));
      hovered = null;
      tooltip.hidden = true;
      redraw();
    });
  search.addEventListener("input", renderSearch);
  searchResults.addEventListener("click", (e) => {
    const button = e.target.closest("button[data-poi-id]");
    if (!button) return;
    const b = pois.find((p) => p.id === Number(button.dataset.poiId));
    if (!b) return;
    const w = entityPoint(b);
    centerOn(w.x, w.y, Math.max(view.scale, 0.035));
    searchResults.innerHTML = "";
  });
  bigRoot
    .querySelector("#bigmapMarkerDelete")
    .addEventListener("click", () => setMarker(null));
  markerForm.addEventListener("submit", (e) => e.preventDefault());
  markerName.addEventListener("input", () => {
    if (!marker) return;
    marker.name = markerName.value.slice(0, 40);
    redraw();
  });
  markerName.addEventListener("blur", () => {
    if (!marker) return;
    marker.name = marker.name.trim() || "Моя метка";
    markerName.value = marker.name;
    redraw();
  });
  bigRoot.addEventListener("keydown", (e) => {
    if (e.target === search || e.target === markerName) e.stopPropagation();
  });

  bigCv.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    const r = bigCv.getBoundingClientRect();
    const w = mapToWorld(e.clientX - r.left, e.clientY - r.top, view);
    drag = { wx: w.x, wy: w.y, moved: 0, sx: e.clientX, sy: e.clientY };
    tooltip.hidden = true;
  });
  addEventListener("mousemove", (e) => {
    if (!bigOpen) return;
    if (!drag) {
      if (e.target === bigCv) updateHover(e);
      else {
        hovered = null;
        tooltip.hidden = true;
      }
      return;
    }
    drag.moved = Math.max(
      drag.moved,
      Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy),
    );
    const r = bigCv.getBoundingClientRect();
    const mx = e.clientX - r.left,
      my = e.clientY - r.top;
    const ixT = (drag.wx - drag.wy) * 32,
      iyT = (drag.wx + drag.wy) * 16;
    const A = (ixT - (mx - view.w / 2) / view.scale) / 32;
    const B = (iyT - (my - view.h / 2) / view.scale) / 16;
    view.cx = (A + B) / 2;
    view.cy = (B - A) / 2;
    view = clampView(view, SIZE);
    redraw();
  });
  addEventListener("mouseup", (e) => {
    if (!drag || !bigOpen) return;
    if (drag.moved < 4 && e.button === 0) {
      const r = bigCv.getBoundingClientRect();
      const w = mapToWorld(e.clientX - r.left, e.clientY - r.top, view);
      setMarker(w);
    }
    drag = null;
  });
  bigCv.addEventListener("mouseleave", () => {
    if (!drag) {
      hovered = null;
      tooltip.hidden = true;
    }
  });
  bigCv.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const r = bigCv.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.15 : 0.87, e.clientX - r.left, e.clientY - r.top);
    },
    { passive: false },
  );
  addEventListener("resize", () => {
    if (!bigOpen) return;
    fitBig();
    redraw();
  });
  minimapCanvas.addEventListener("click", open);

  return {
    update,
    open,
    close,
    toggle: () => (bigOpen ? close() : open()),
    isOpen: () => bigOpen,
    getMarker,
    setMarker,
    getState,
    restoreState,
  };
}
