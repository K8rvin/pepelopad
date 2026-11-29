export const TENT_FOOTPRINT = [
  [-0.3, 0.25],
  [-0.3, -2.65],
  [-2.6, -2.65],
  [-2.6, 0.25],
];

export const CONTAINER_FOOTPRINTS = {
  dumpster: [-0.91, -1.3, 0.8, 1.3],
  crate: [-0.69, -0.87, 0.6, 0.93],
};

export const CAMP_FOOTPRINTS = {
  crate: CONTAINER_FOOTPRINTS.crate,
  fire: [-0.35, -0.55, 0.7, 0.7],
};

export const STORY_FOOTPRINTS = {
  target: [-0.3, -0.5, 0.6, 0.7],
  cache: CONTAINER_FOOTPRINTS.crate,
  barricade: CONTAINER_FOOTPRINTS.crate,
  generator: [-0.65, -0.6, 1.3, 0.9],
  bed: [-0.7, -1.1, 1.4, 1.6],
};

export const BASE_FOOTPRINTS = {
  garden: [-0.55, -0.45, 1.1, 0.9],
  flag: [-0.15, -0.15, 0.3, 0.3],
};

export const VEGETATION_FOOTPRINTS = {
  bush: [-0.3, -0.35, 0.6, 0.7],
  stump: [-0.25, -0.25, 0.5, 0.5],
  branch: [-0.45, -0.25, 0.9, 0.5],
};
