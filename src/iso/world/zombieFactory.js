import { mulberry32 } from "../core/rng.js";
import { ZTYPES } from "../data/zombies.js";

function seedFor(id) {
  let seed = 0;
  for (const char of id) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
  return seed;
}

export function createZombieState({ uid, x, y, type = "walker" }) {
  const definition = ZTYPES[type] || ZTYPES.walker;
  const random = mulberry32(seedFor(uid));
  return {
    uid,
    x,
    y,
    r: 0.35,
    type,
    hp: definition.hp,
    dead: false,
    pose: 0,
    animT: random() * 5,
    walkPh: random() * Math.PI * 2,
    tx: x,
    ty: y,
    retarget: 0,
    alertT: 0,
    questGroup: null,
    siege: false,
    winding: false,
    attackCd: 0,
    floor: 0,
    homeX: x,
    homeY: y,
    hurtT: 0,
    attackT: 0,
    attackTarget: null,
    burnT: 0,
    arrows: null,
    stuck: 0,
    detourT: 0,
    face: 1,
    dir: "right",
    moving: false,
    summonCd: null,
    propagated: false,
    npcFixT: 0,
    npcIgnoreT: 0,
  };
}
