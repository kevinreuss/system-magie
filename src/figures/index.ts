import * as THREE from 'three';
import { animalModels, animalTypes, createAnimalLibrary, isAnimalType, type AnimalType } from './animals';
import { createHumanLibrary } from './human';
import { createLightFigureLibrary, tintLightFigure } from './light';
import { createThemeFigureLibrary, tintThemeFigure } from './theme';
import { createSymbolLibrary, symbolModels, type SymbolType } from './symbols';
import { FIGURE_WOOD_COLOR } from './colors';
import type { FigureMesh } from './types';
type Libraries = {
  animals: ReturnType<typeof createAnimalLibrary>;
  human: ReturnType<typeof createHumanLibrary>;
  humanV49: ReturnType<typeof createHumanLibrary>;
  light: ReturnType<typeof createLightFigureLibrary>;
  symbols: ReturnType<typeof createSymbolLibrary>;
  theme: ReturnType<typeof createThemeFigureLibrary>;
};
function tintHumanFigure(mesh: FigureMesh, hex: number | null) {
  mesh.material.color.setHex(hex ?? FIGURE_WOOD_COLOR);
  if (mesh.material instanceof THREE.MeshStandardMaterial)
    mesh.material.emissive.copy(mesh.material.color);
  for (const child of mesh.children as FigureMesh[]) {
    if (child.userData.isContrastMark)
      child.material.color.setHex(0x000000);
  }
}

/** Gruppen im Hinzufügen-Menü, in dieser Reihenfolge. */
export const figureCategories = {
  figures: 'Figuren',
  animals: 'Tiere',
  symbols: 'Symbole',
};
export type FigureCategory = keyof typeof figureCategories;
/** Eigenschaften in der Seitenleiste je Gruppe; Größe und Löschen haben alle. */
export const categoryFeatures: Record<FigureCategory, { color: boolean; name: boolean; figureView: boolean }> = {
  figures: { color: true, name: true, figureView: true },
  animals: { color: false, name: true, figureView: true },
  symbols: { color: false, name: false, figureView: false },
};
type FigureTypeEntry = {
  name: string;
  category: FigureCategory;
  create: (libraries: Libraries) => FigureMesh;
} & ({
  defaultColorName: string;
  tint: (mesh: FigureMesh, hex: number | null) => void;
  /** Farben aus der Auswahl, die wie der Standard aussehen würden. */
  hiddenColors?: number[];
} | { defaultColorName?: undefined; tint?: undefined; hiddenColors?: undefined });

const animalFigureTypes = Object.fromEntries(animalTypes.map((type) => [type, {
  name: animalModels[type].name,
  category: 'animals',
  create: (libraries: Libraries) => libraries.animals.create(type),
}])) as Record<AnimalType, FigureTypeEntry>;
const symbolFigureTypes = Object.fromEntries((Object.keys(symbolModels) as SymbolType[]).map((type) => [type, {
  name: symbolModels[type].name,
  category: 'symbols',
  create: (libraries: Libraries) => libraries.symbols.create(type),
}])) as Record<SymbolType, FigureTypeEntry>;
export const figureTypes = {
  human: {
    name: 'Mensch',
    category: 'figures',
    defaultColorName: 'Naturholz (Standard)',
    create: (libraries: Libraries) => libraries.human.create(),
    tint: tintHumanFigure,
  },
  humanV49: {
    name: 'Mensch geschwungen',
    category: 'figures',
    defaultColorName: 'Naturholz (Standard)',
    create: (libraries: Libraries) => libraries.humanV49.create(),
    tint: tintHumanFigure,
  },
  light: {
    name: 'Leuchtfigur',
    category: 'figures',
    defaultColorName: 'Originallicht (Standard)',
    create: (libraries: Libraries) =>
      libraries.light.createLightFigure(libraries.human.height),
    tint: tintLightFigure,
  },
  theme: {
    name: 'Sucht',
    category: 'figures',
    defaultColorName: 'Weiß (Standard)',
    hiddenColors: [0xffffff],
    create: (libraries: Libraries) => libraries.theme.create(),
    tint: tintThemeFigure,
  },
  ...animalFigureTypes,
  ...symbolFigureTypes,
} satisfies Record<string, FigureTypeEntry>;
export type FigureType = keyof typeof figureTypes;
/** Katalogeintrag mit dem gemeinsamen Typ, damit optionale Felder lesbar sind. */
export const figureType = (type: FigureType): FigureTypeEntry => figureTypes[type];
export function createFigureLibrary(renderer: THREE.WebGLRenderer) {
  const human = createHumanLibrary(renderer);
  const libraries = {
    animals: createAnimalLibrary(human.height),
    human,
    humanV49: createHumanLibrary(renderer, 'humanV49'),
    light: createLightFigureLibrary(),
    symbols: createSymbolLibrary(human.height),
    theme: createThemeFigureLibrary(human.height),
  };
  return {
    eye: libraries.human.eye,
    load: (type: FigureType) => isAnimalType(type) ? libraries.animals.load(type) : Promise.resolve(),
    create: (type: FigureType) => figureTypes[type].create(libraries),
    tint: (mesh: FigureMesh, type: FigureType, hex: number | null) =>
      figureType(type).tint?.(mesh, hex),
    disposeMesh(mesh: FigureMesh) {
      mesh.userData.disposeLightEffects?.();
      mesh.traverse((object) => {
        // Sprites teilen eine interne Geometrie; nur ihr Material gehört zur Figur.
        if (object instanceof THREE.Sprite) { object.material.dispose(); return; }
        if (!(object instanceof THREE.Mesh) && !(object instanceof THREE.Points)) return;
        if (
          !libraries.human.sharedGeometries.has(object.geometry) &&
          !libraries.humanV49.sharedGeometries.has(object.geometry) &&
          !libraries.theme.sharedGeometries.has(object.geometry) &&
          !libraries.animals.sharedGeometries.has(object.geometry)
        )
          object.geometry.dispose();
        const materials = Array.isArray(object.material)
          ? object.material
          : [object.material];
        materials.forEach((material) => material.dispose());
      });
    },
    dispose() {
      libraries.human.dispose();
      libraries.humanV49.dispose();
      libraries.light.dispose();
      libraries.animals.dispose();
      libraries.symbols.dispose();
      libraries.theme.dispose();
    },
  };
}
