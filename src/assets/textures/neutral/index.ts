import wall from './wall.jpg';
import floor from './floor.jpg';
import ceiling from './ceiling.jpg';
// Neutralraum V1: vier gleiche helle Wände, heller Holzboden und passende Decke.
export const NEUTRAL_ROOM_TEXTURES: Record<string, string> = {
  winterWindow: wall,
  winterDoor: wall,
  winterSlats: wall,
  winterShelf: wall,
  floor,
  ceiling,
};
