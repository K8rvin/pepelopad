import { ITEMS } from "../data/items.js";

const DRAW_ORDER = [
  "backpack",
  "legs",
  "feet",
  "body",
  "outer",
  "gloves",
  "head",
  "accessory",
];

const COLORS = {
  head: "#59634f",
  outer: "#4c5948",
  body: "#59615b",
  legs: "#424b4b",
  gloves: "#4b4439",
  feet: "#302f2b",
  accessory: "#8a7650",
  backpack: "#55523d",
};

function normalizeAppearance(slot, appearance, inheritedColor = null) {
  if (!appearance) return [];
  if (Array.isArray(appearance))
    return appearance.flatMap((entry) =>
      normalizeAppearance(slot, entry, inheritedColor),
    );
  if (typeof appearance === "string")
    return [
      {
        slot,
        token: appearance,
        color: inheritedColor || COLORS[slot],
      },
    ];
  const color = appearance.color || inheritedColor || COLORS[slot];
  if (appearance.tokens)
    return normalizeAppearance(slot, appearance.tokens, color);
  const token = appearance.token || appearance.kind || appearance.type;
  return token ? [{ slot, token, color }] : [];
}

export function appearanceTokens(equipment) {
  if (!equipment?.slots) return [];
  const result = [];
  for (const slot of DRAW_ORDER) {
    const instance = equipment.slots[slot];
    const def = instance && ITEMS[instance.id]?.equipment;
    if (!def || def.slot !== slot) continue;
    result.push(...normalizeAppearance(slot, def.appearance));
  }
  return result;
}

function ellipse(ctx, x, y, rx, ry, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function torso(ctx, color, long = false) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-12, -65);
  ctx.lineTo(12, -65);
  ctx.lineTo(long ? 16 : 14, long ? -28 : -38);
  ctx.lineTo(long ? -16 : -14, long ? -28 : -38);
  ctx.closePath();
  ctx.fill();
}

function drawToken(ctx, { slot, token, color }) {
  const kind = token.toLowerCase();
  if (slot === "backpack") {
    ctx.fillStyle = color;
    ctx.fillRect(-15, -62, 30, 34);
    ctx.fillRect(-18, -55, 4, 19);
    ctx.fillRect(14, -55, 4, 19);
    return;
  }
  if (slot === "legs") {
    ctx.fillStyle = color;
    ctx.fillRect(-12, -39, 10, kind.includes("short") ? 20 : 34);
    ctx.fillRect(2, -39, 10, kind.includes("short") ? 20 : 34);
    return;
  }
  if (slot === "feet") {
    ellipse(ctx, -8, -4, kind.includes("boot") ? 8 : 7, 4, color);
    ellipse(ctx, 8, -4, kind.includes("boot") ? 8 : 7, 4, color);
    if (kind.includes("boot")) {
      ctx.fillStyle = color;
      ctx.fillRect(-14, -14, 12, 10);
      ctx.fillRect(2, -14, 12, 10);
    }
    return;
  }
  if (slot === "body" || slot === "outer") {
    torso(ctx, color, kind.includes("coat") || kind.includes("long"));
    return;
  }
  if (slot === "gloves") {
    ellipse(ctx, -18, -42, 5, 7, color);
    ellipse(ctx, 18, -42, 5, 7, color);
    return;
  }
  if (slot === "head") {
    if (kind.includes("hood")) {
      ellipse(ctx, 0, -76, 15, 17, color);
      ellipse(ctx, 0, -75, 10, 12, "#292b28");
    } else if (kind.includes("cap")) {
      ellipse(ctx, 0, -84, 13, 7, color);
      ctx.fillStyle = color;
      ctx.fillRect(0, -83, 17, 3);
    } else {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, -81, 14, Math.PI, Math.PI * 2);
      ctx.lineTo(14, -78);
      ctx.lineTo(-14, -78);
      ctx.closePath();
      ctx.fill();
      if (kind.includes("helmet")) ctx.fillRect(-16, -80, 32, 4);
    }
    return;
  }
  if (kind.includes("glasses")) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.strokeRect(-11, -80, 9, 6);
    ctx.strokeRect(2, -80, 9, 6);
    return;
  }
  ctx.fillStyle = color;
  ctx.fillRect(-12, -68, 24, kind.includes("scarf") ? 7 : 3);
}

export function drawEquipment(ctx, equipment, x = 0, y = 0, zoom = 1) {
  const tokens = appearanceTokens(equipment);
  if (!tokens.length) return 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(zoom, zoom);
  for (const token of tokens) drawToken(ctx, token);
  ctx.restore();
  return tokens.length;
}
