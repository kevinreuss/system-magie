import { createTexturedRoom } from './winterRoom';
import { NEUTRAL_ROOM_TEXTURES } from '../assets/textures/neutral';

// Neutralraum V1: 5,2 × 5,2 m, alle Wandbilder mit vollständigem Bildausschnitt.
export const plainRoom = createTexturedRoom('plain', 'Neutralraum', NEUTRAL_ROOM_TEXTURES, 2.6, false);
