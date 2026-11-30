// Тюнинг и баланс машин (этап 98: константы вынесены из systems/vehicles.js).
export const ACCEL = 9; // м/с²
export const MAX_SPEED = 22; // ~80 км/ч
export const BRAKE = 16;
export const DRAG = 0.9;
export const STEER = 1.9; // рад/с на полном ходу
export const FUEL_PER_M = 0.008; // ~8 л/100 км
export const TANK = 40;

// Баланс уязвимости (этап 98): машина — не капсула неуязвимости.
export const RAM_KILL_SPEED = 6; // таран убивает только выше этой скорости
export const RAM_PUSH_SPEED = 2; // ниже — отталкивает зомби, но не убивает
export const ENGINE_NOISE_BASE = 5; // радиус шума двигателя на холостых, м
export const ENGINE_NOISE_K = 0.9; // прибавка радиуса за м/с скорости
export const CAR_CHEW_DPS = 4; // урон машине от одного зомби рядом со стоящей, hp/с
