import { w2s } from "../core/geo.js";
import {
  FISTS,
  MELEE_ARC,
  MELEE_SWING_TIME,
  NPC_WEAPONS,
  WEAPONS,
} from "../data/weapons.js";

const SWING_HEIGHT = 1.25;
export const PLAYER_ATTACK_FRAMES = {
  knife: { key: "survivor_knife_attack", anchorX: 0.4051094890510949 },
  bat: { key: "survivor_bat_attack", anchorX: 0.428927680798005 },
};
const BLADE_METERS = {
  bat: 0.85,
  baton: 0.8,
  axe: 0.8,
  crowbar: 0.85,
  hammer: 0.65,
  knife: 0.45,
};

export function meleeSwingGeometry(actor, swing, phase) {
  const t = Math.max(0, Math.min(1, phase));
  const kind = swing.swingWeapon || "knife";
  const weapon = WEAPONS[kind] || NPC_WEAPONS[kind] || FISTS;
  const range = swing.swingRange ?? weapon.range;
  const blade = BLADE_METERS[kind] || BLADE_METERS.knife;
  const thrust = kind === "knife";
  const angle = thrust
    ? swing.swingAng
    : swing.swingAng - MELEE_ARC + 2 * MELEE_ARC * t * t;
  const extension = Math.sin(Math.PI * t);
  const reach = thrust ? range - blade * (1 - extension) : range;
  const point = (radius, a) => ({
    x: actor.x + Math.cos(a) * radius,
    y: actor.y + Math.sin(a) * radius,
  });
  return {
    shoulder: point(extension * 0.3, swing.swingAng),
    hand: point(Math.max(0.2, reach - blade), angle),
    tip: point(reach, angle),
  };
}

export function drawMeleeSwing(
  ctx,
  actor,
  swing,
  toX,
  toY,
  zoom,
  style = "weapon",
) {
  const t = 1 - swing.swingT / MELEE_SWING_TIME;
  const project = (p) => {
    const s = w2s(p.x, p.y, SWING_HEIGHT);
    return { x: toX(s.x), y: toY(s.y) };
  };
  if (style === "arc") {
    const kind = swing.swingWeapon || "knife";
    const weapon = WEAPONS[kind] || NPC_WEAPONS[kind] || FISTS;
    const range = swing.swingRange ?? weapon.range;
    const k = swing.swingT / MELEE_SWING_TIME;
    ctx.strokeStyle = `rgba(236,229,208,${0.75 * k})`;
    ctx.lineWidth = 3 * zoom;
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const a = swing.swingAng - MELEE_ARC + (2 * MELEE_ARC * i) / 24;
      const p = project({
        x: actor.x + Math.cos(a) * range,
        y: actor.y + Math.sin(a) * range,
      });
      if (!i) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    return 1;
  }
  const kind = swing.swingWeapon || "knife";
  const geometry = meleeSwingGeometry(actor, swing, t);
  const shoulder = project(geometry.shoulder);
  const hand = project(geometry.hand);
  const tip = project(geometry.tip);
  ctx.save();
  ctx.strokeStyle = "#414640";
  ctx.lineWidth = 4 * zoom;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(shoulder.x, shoulder.y);
  ctx.lineTo(hand.x, hand.y);
  ctx.stroke();
  ctx.restore();
  for (const [back, alpha] of [
    [0.12, 0.16],
    [0.06, 0.28],
  ]) {
    const ghost = meleeSwingGeometry(actor, swing, Math.max(0, t - back));
    const gh = project(ghost.hand);
    const gt = project(ghost.tip);
    ctx.save();
    ctx.strokeStyle = `rgba(236,229,208,${alpha})`;
    ctx.lineWidth = (["bat", "baton", "axe"].includes(kind) ? 5 : 3) * zoom;
    ctx.beginPath();
    ctx.moveTo(gh.x, gh.y);
    ctx.lineTo(gt.x, gt.y);
    ctx.stroke();
    ctx.restore();
  }
  const len = Math.hypot(tip.x - hand.x, tip.y - hand.y);
  const screenAngle = Math.atan2(tip.y - hand.y, tip.x - hand.x);
  ctx.save();
  ctx.translate(hand.x, hand.y);
  ctx.rotate(screenAngle);
  if (kind === "bat" || kind === "baton") {
    ctx.fillStyle = kind === "bat" ? "#8a6a42" : "#41474b";
    ctx.beginPath();
    ctx.moveTo(4 * zoom, -2 * zoom);
    ctx.lineTo(len, -4 * zoom);
    ctx.lineTo(len, 4 * zoom);
    ctx.lineTo(4 * zoom, 2 * zoom);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = kind === "bat" ? "#5a4228" : "#24292c";
    ctx.fillRect(0, -1.5 * zoom, 6 * zoom, 3 * zoom);
  } else if (kind === "axe") {
    ctx.fillStyle = "#765234";
    ctx.fillRect(2 * zoom, -2 * zoom, len - 2 * zoom, 4 * zoom);
    ctx.fillStyle = "#b8bec2";
    ctx.beginPath();
    ctx.moveTo(len - 9 * zoom, -3 * zoom);
    ctx.lineTo(len - 4 * zoom, -10 * zoom);
    ctx.lineTo(len, -7 * zoom);
    ctx.lineTo(len, 5 * zoom);
    ctx.lineTo(len - 4 * zoom, 8 * zoom);
    ctx.lineTo(len - 9 * zoom, 3 * zoom);
    ctx.closePath();
    ctx.fill();
  } else if (kind === "crowbar") {
    ctx.strokeStyle = "#59636a";
    ctx.lineWidth = 3 * zoom;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(4 * zoom, 0);
    ctx.lineTo(len, 0);
    ctx.quadraticCurveTo(len, 0, len, -6 * zoom);
    ctx.stroke();
    ctx.lineCap = "butt";
  } else if (kind === "hammer") {
    ctx.fillStyle = "#765234";
    ctx.fillRect(2 * zoom, -2 * zoom, len - 4 * zoom, 4 * zoom);
    ctx.fillStyle = "#626b70";
    ctx.fillRect(len - 7 * zoom, -6 * zoom, 7 * zoom, 12 * zoom);
  } else {
    ctx.fillStyle = "#c8ccd0";
    ctx.beginPath();
    ctx.moveTo(5 * zoom, -1.5 * zoom);
    ctx.lineTo(len, 0);
    ctx.lineTo(5 * zoom, 1.5 * zoom);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#3a2c1c";
    ctx.fillRect(0, -1.5 * zoom, 5 * zoom, 3 * zoom);
  }
  ctx.restore();
  return 4;
}
