import { createTexturedRoom } from './winterRoom';
import { ALPINE_ROOM_TEXTURES } from '../assets/textures/alpine';
import { buildFireplace } from './fireplace';

// Boden dunkler und weniger orange, damit sich Tischkante und Beine vom Boden abheben.
// Gleiche Faktoren je Kanal würden nur abdunkeln; mehr Blau nimmt Orange heraus.
export const ALPINE_FLOOR_TINT = 0x9a9cb0;
const room = createTexturedRoom('alpine', 'Almhütte', ALPINE_ROOM_TEXTURES, 2.6, false, { floor: ALPINE_FLOOR_TINT });
export const alpineRoom = {
  ...room,
  async build(...args: Parameters<typeof room.build>) {
    await room.build(...args);
    if (!args[1].aborted) await buildFireplace(...args);
  },
};
