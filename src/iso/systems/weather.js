import { clamp, mulberry32 } from "../core/rng.js";

function clamp100(value) {
  return Math.max(0, Math.min(100, Number(value) || 0));
}

export function createWeather(seed = 11, saved = null) {
  return {
    seed,
    rain: clamp(Number(saved?.rain) || 0, 0, 1),
    targetRain: 0,
    fatigue: clamp100(saved?.fatigue),
    cold: clamp100(saved?.cold),
    blockKey: null,
    elapsed: 0,
  };
}

function targetFor(S, seed) {
  const key = `${S.day}:${Math.floor(S.tod / 4)}`;
  const random = mulberry32(
    (seed * 7919 + S.day * 101 + Math.floor(S.tod / 4)) >>> 0,
  );
  const roll = random();
  return { key, rain: roll < 0.42 ? 0.3 + random() * 0.7 : 0 };
}

export function weatherModifiers(weather) {
  const fatigue = clamp100(weather.fatigue);
  const cold = clamp100(weather.cold);
  const fatiguePenalty = Math.max(0, fatigue - 60) * 0.003;
  const coldPenalty = Math.max(0, cold - 50) * 0.002;
  return {
    speedK: clamp(1 - fatiguePenalty - coldPenalty, 0.7, 1),
    staminaK: clamp(1 - Math.max(0, fatigue - 50) * 0.008, 0.55, 1),
  };
}

export function updateWeather(
  weather,
  survival,
  player,
  combat,
  dt,
  { inside = false, insulation = 0 } = {},
) {
  weather.elapsed += dt;
  const target = targetFor(survival, weather.seed);
  if (target.key !== weather.blockKey) {
    weather.blockKey = target.key;
    weather.targetRain = target.rain;
  }
  weather.rain += (weather.targetRain - weather.rain) * Math.min(1, dt * 0.18);
  weather.fatigue = clamp100(weather.fatigue + (dt * 100) / 1440);
  const night = survival.tod >= 19 || survival.tod < 7;
  const insulationK = clamp(1 - Math.max(0, insulation) / 20, 0.25, 1);
  const previousCold = weather.cold;
  const coldTarget = inside
    ? 0
    : weather.rain * (night ? 100 : 45) * insulationK;
  weather.cold += (coldTarget - weather.cold) * Math.min(1, dt * 0.22);
  weather.cold = clamp100(weather.cold);
  const damagingCold = Math.max(previousCold, weather.cold, coldTarget);
  if (damagingCold > 85 && !combat.dead) {
    combat.playerHp = Math.max(
      0,
      combat.playerHp - (damagingCold - 85) * 0.02 * dt,
    );
    if (combat.playerHp <= 0) {
      combat.dead = true;
      combat.deadT = 0;
    }
  }
}

export function restWeather(weather, fullSleep = false, dt = 0) {
  weather.fatigue = fullSleep ? 0 : clamp100(weather.fatigue - dt * 0.35);
  if (fullSleep) weather.cold = 0;
}

export function serializeWeather(weather) {
  return {
    rain: clamp100(weather.rain * 100) / 100,
    fatigue: clamp100(weather.fatigue),
    cold: clamp100(weather.cold),
  };
}
