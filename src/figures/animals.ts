import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { FigureMesh } from './types';

/**
 * Tiermodelle aus animals/meshy-ai/optimiert: verkleinerte, Meshopt-komprimierte
 * Fassungen der Originale in animals/meshy-ai/modelle (erzeugt mit
 * `npm run optimize:animals`). Alle Modelle stehen mit Y nach oben
 * und schauen bereits nach +Z, wie die übrigen Figuren.
 * heightMeters: Gesamthöhe inklusive Kopf/Ohren (nicht Schulterhöhe).
 * eye: Mitte zwischen den Augen in Modellkoordinaten der GLB-Datei,
 * einmal aus der Seitenansicht abgelesen und fest eingetragen.
 */
const model = (name: string, heightMeters: number, eye: [number, number, number], url: URL) =>
  ({ name, heightMeters, eye, url: url.href });
export const animalModels = {
  // Stehender Hund, Widerrist etwa 0,58 m.
  dog: model('Hund', 0.8, [0, 0.476, 0.771], new URL('../../animals/meshy-ai/optimiert/hund.glb', import.meta.url)),
  // Sitzende Katze, bewusst 50 % größer als lebensecht (0,4 m).
  cat: model('Katze', 0.6, [0, 0.593, 0.84], new URL('../../animals/meshy-ai/optimiert/katze.glb', import.meta.url)),
  // Pferd, Widerrist etwa 1,6 m (71 % der Modellhöhe), Ohrspitzen bei 2,2 m.
  horse: model('Pferd', 2.2, [0, 0.458, 0.776], new URL('../../animals/meshy-ai/optimiert/pferd.glb', import.meta.url)),
};
export type AnimalType = keyof typeof animalModels;
export const animalTypes = Object.keys(animalModels) as AnimalType[];
export function isAnimalType(type: string): type is AnimalType { return Object.hasOwn(animalModels, type); }

// Eigenleuchten der Tiere mit ihrer eigenen Textur, wie bei den Menschenfiguren:
// Das gedämpfte Raumlicht allein lässt sie sonst zu dunkel wirken. Wert per Test ermittelt.
const ANIMAL_GLOW = 0.7;
function addGlow(material: THREE.Material) {
  if (!(material instanceof THREE.MeshStandardMaterial)) return;
  material.emissive.copy(material.color);
  material.emissiveMap = material.map;
  material.emissiveIntensity = ANIMAL_GLOW;
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

// Die optimierten Modelle speichern Punkte als quantisierte Ganzzahlen. Vor applyMatrix4
// in Float32 umwandeln, sonst würden transformierte Werte auf [-1, 1] abgeschnitten.
function dequantize(geometry: THREE.BufferGeometry) {
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    if (attribute.array instanceof Float32Array && !attribute.normalized) continue;
    const values = new Float32Array(attribute.count * attribute.itemSize);
    for (let i = 0; i < attribute.count; i++) {
      for (let c = 0; c < attribute.itemSize; c++) values[i * attribute.itemSize + c] = attribute.getComponent(i, c);
    }
    geometry.setAttribute(name, new THREE.BufferAttribute(values, attribute.itemSize));
  }
  return geometry;
}

function disposeModel(root: THREE.Object3D) {
  const textures = new Set<THREE.Texture>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
      material.dispose();
    }
  });
  textures.forEach((texture) => { texture.dispose(); });
}

// Total height including head/ears, not shoulder height; reference adult = 1.75 m.
export const HUMAN_REFERENCE_HEIGHT_METERS = 1.75;
export function createAnimalLibrary(humanModelHeight: number) {
  const templates = new Map<AnimalType, THREE.Group>();
  const pending = new Map<AnimalType, Promise<void>>();
  // Geometrien gehören der Bibliothek; Figuren teilen sie und geben nur ihre Materialien frei.
  const sharedGeometries = new Set<THREE.BufferGeometry>();
  let disposed = false;
  async function load(type: AnimalType) {
    if (templates.has(type)) return;
    if (pending.has(type)) return pending.get(type);
    const promise = (async () => {
      const gltf = await loader.loadAsync(animalModels[type].url);
      if (disposed) { disposeModel(gltf.scene); return; }
      gltf.scene.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(gltf.scene);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const targetHeight = humanModelHeight * animalModels[type].heightMeters / HUMAN_REFERENCE_HEIGHT_METERS;
      const factor = targetHeight / size.y;
      // Fußpunkt auf y = 0, mittig über dem Ursprung, auf Zielhöhe skaliert.
      const transform = new THREE.Matrix4().makeScale(factor, factor, factor)
        .multiply(new THREE.Matrix4().makeTranslation(-center.x, -bounds.min.y, -center.z));
      const template = new THREE.Group();
      gltf.scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const geometry = dequantize(object.geometry.clone()).applyMatrix4(
          new THREE.Matrix4().multiplyMatrices(transform, object.matrixWorld),
        );
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        sharedGeometries.add(geometry);
        const mesh = new THREE.Mesh(geometry, object.material);
        mesh.castShadow = mesh.receiveShadow = true;
        template.add(mesh);
        object.geometry.dispose();
      });
      template.userData.bounds = new THREE.Box3().setFromObject(template);
      template.userData.eyeLocal = new THREE.Vector3(...animalModels[type].eye).applyMatrix4(transform);
      templates.set(type, template);
    })();
    pending.set(type, promise);
    try { await promise; } finally { pending.delete(type); }
  }
  return {
    load,
    sharedGeometries,
    create(type: AnimalType): FigureMesh {
      const template = templates.get(type);
      if (!template) throw new Error(`${animalModels[type].name} ist noch nicht geladen.`);
      const bounds = template.userData.bounds as THREE.Box3;
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const geometry = new THREE.BoxGeometry(size.x, size.y, size.z);
      geometry.translate(center.x, center.y, center.z);
      geometry.computeBoundingBox();
      const root = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
      root.raycast = () => {};
      root.userData.figureType = type;
      root.userData.eyeLocal = template.userData.eyeLocal.clone();
      for (const object of template.children) {
        const original = object as THREE.Mesh;
        const mesh = original.clone();
        mesh.material = Array.isArray(original.material) ? original.material.map((m) => m.clone()) : original.material.clone();
        (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(addGlow);
        root.add(mesh);
      }
      return root;
    },
    dispose() {
      disposed = true;
      templates.forEach((template) => disposeModel(template));
      templates.clear();
      sharedGeometries.clear();
    },
  };
}
