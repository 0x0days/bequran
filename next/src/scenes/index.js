// Scene registry. Each entry is lazily loaded, so a lesson only downloads its own world.
export const SCENES = {
  calligraphy: () => import('./calligraphy.js'),
  globe: () => import('./globe.js'),
  orbits: () => import('./orbits.js'),
  cosmos: () => import('./cosmos.js'),
  'sky-layers': () => import('./sky-layers.js'),
  'earth-interior': () => import('./earth-interior.js'),
  forge: () => import('./forge.js'),
  monument: () => import('./monument.js'),
  swarm: () => import('./swarm.js'),
  weave: () => import('./weave.js'),
  embryo: () => import('./embryo.js'),
  helix: () => import('./helix.js'),
  brain: () => import('./brain.js'),
  balance: () => import('./balance.js'),
};
