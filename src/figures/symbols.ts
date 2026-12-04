import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HUMAN_REFERENCE_HEIGHT_METERS } from './animals';
import type { FigureMesh } from './types';

/**
 * Symbole nach z-original-material/original-files:
 * Nebel (System-Magie_Nebel_Digitaltest_V4), Tür (weisse_holztuer_3d_drehbar_V9)
 * und Mauer (rote_ziegelmauer_3d_drehbar_V9).
 * Jedes Symbol hat wie die Leuchtfigur eine unsichtbare Hülle zum Greifen,
 * für die Randprüfung und die Größe; die sichtbaren Teile hängen darunter.
 * Symbole haben keine Farbauswahl: Sie behalten die Farben der Vorlage.
 */

export const symbolModels = {
  fog: { name: 'Nebel', heightMeters: 1.9 },
  door: { name: 'Tür', heightMeters: 2.1 },
  wall: { name: 'Mauer', heightMeters: 2.0 },
};
export type SymbolType = keyof typeof symbolModels;

// Eigenleuchten wie bei Menschen und Tieren, damit das gedämpfte Raumlicht sie nicht zu dunkel macht.
const SYMBOL_GLOW = 0.55;

/** Wiederholbarer Zufall: Jede Mauer sieht gleich aus, auch in der Farbvorschau. */
function seededRandom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Weicher Nebelfleck: Kern deckend, weich auslaufend wie Verlauf plus blur() der Vorlage.
 * Bewusst nicht per Canvas-Verlauf: Mobile Browser (v. a. Safari) dithern Verläufe pro
 * Farbkanal, und beim Hochladen ohne vormultipliziertes Alpha wird dieses Rauschen an
 * den fast durchsichtigen Rändern stark verstärkt, das ergibt bunte Pixel im Nebel.
 * Hier bleibt die Farbe überall exakt weiß, nur Alpha verläuft.
 */
function fogPuffTexture(size = 128) {
  const stops: [number, number][] = [[0, 1], [0.3, 0.9], [0.65, 0.35], [1, 0]];
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const t = Math.min(1, Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2));
      let k = 1;
      while (k < stops.length - 1 && t > stops[k][0]) k++;
      const [t0, a0] = stops[k - 1];
      const [t1, a1] = stops[k];
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(255 * (a0 + (a1 - a0) * (t - t0) / (t1 - t0)));
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function glowing(material: THREE.MeshStandardMaterial) {
  material.emissive.copy(material.color);
  material.emissiveMap = material.map;
  material.emissiveIntensity = SYMBOL_GLOW;
  return material;
}

/** Unsichtbare Hülle aus den Grenzen des Modells; die Teile sind nicht einzeln greifbar. */
function wrapModel(type: SymbolType, model: THREE.Object3D, targetHeight: number, eyeFraction: number, hull?: THREE.Mesh) {
  model.updateMatrixWorld(true);
  const raw = new THREE.Box3().setFromObject(hull ?? model);
  const factor = targetHeight / (raw.max.y - raw.min.y);
  model.scale.setScalar(factor);
  model.position.y = -raw.min.y * factor;
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(hull ?? model);
  if (hull) {
    // Die Hülle bestimmt nur die Grenzen; Sprites würden sie als flache Quadrate verfälschen.
    model.remove(hull);
    hull.geometry.dispose();
    (hull.material as THREE.Material).dispose();
  }
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const geometry = new THREE.BoxGeometry(size.x, size.y, size.z);
  geometry.translate(center.x, center.y, center.z);
  geometry.computeBoundingBox();
  const root: FigureMesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
  );
  root.userData.figureType = type;
  // Blick nach vorn (+Z) von der Vorderkante aus.
  root.userData.eyeLocal = new THREE.Vector3(center.x, bounds.min.y + size.y * eyeFraction, bounds.max.z);
  model.traverse((object) => { object.raycast = () => {}; });
  root.add(model);
  return root;
}

// --- Nebel: weiche, aufrecht stehende Schwaden wie die radialen Verläufe der Vorlage ---
// [x %, y % von oben, Deckkraft, äußerer Radius %] aus #fog:before.
const FOG_PUFFS: [number, number, number, number][] = [
  [48, 12, 0.62, 28],
  [25, 29, 0.66, 33],
  [72, 34, 0.6, 35],
  [43, 49, 0.68, 40],
  [68, 62, 0.56, 36],
  [35, 77, 0.53, 32],
  [57, 88, 0.46, 30],
];

function createFog(textures: SymbolTextures) {
  const model = new THREE.Group();
  const h = 1;
  const w = h * 150 / 220;
  const random = seededRandom(7);
  const puff = (x: number, y: number, z: number, sx: number, sy: number, opacity: number, order: number) => {
    const material = new THREE.SpriteMaterial({
      map: textures.fogPuff,
      color: 0xf4f9ff,
      opacity,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.set(x, y, z);
    sprite.scale.set(sx, sy, 1);
    sprite.renderOrder = order;
    model.add(sprite);
  };
  // Großer, schwacher Schleier aus #fog:after.
  puff(0, h * 0.52, 0, w * 1.05, h * 1.1, 0.3, 2);
  for (const [x, y, opacity, radius] of FOG_PUFFS) {
    const r = radius / 100;
    puff((x / 100 - 0.5) * w, (1 - y / 100) * h, (random() - 0.5) * w * 0.35,
      2 * r * w * 1.25, 2 * r * h * 1.1, opacity, 3);
  }
  // Nebel wirft bewusst keinen Schatten aufs Brett.
  // Hülle für Greifen und Randprüfung: Breite und Höhe des Nebelbilds.
  const hull = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.45), new THREE.MeshBasicMaterial({ visible: false }));
  hull.position.y = h / 2;
  model.add(hull);
  return { model, hull };
}

// --- Tür: weiße Holztür mit Rahmen, Kleeblatt-Ausschnitt, etwa 18° geöffnet ---
function createDoor(textures: SymbolTextures) {
  const door = new THREE.Group();
  const white = glowing(new THREE.MeshStandardMaterial({ color: 0xfaf8f2, map: textures.grain, roughness: 0.82, side: THREE.DoubleSide }));
  const whiteEdge = glowing(new THREE.MeshStandardMaterial({ color: 0xe1dcd1, map: textures.grain, roughness: 0.86, side: THREE.DoubleSide }));
  const metal = new THREE.MeshStandardMaterial({ color: 0x9a9a96, metalness: 0.65, roughness: 0.32 });
  function block(parent: THREE.Object3D, w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const H = 3.05, W = 1.72, frame = 0.14, depth = 0.18;
  block(door, frame, H, depth, white, -W / 2 + frame / 2, H / 2, 0);
  block(door, frame, H, depth, white, W / 2 - frame / 2, H / 2, 0);
  block(door, W, frame, depth, white, 0, H - frame / 2, 0);
  block(door, W, frame, depth, white, 0, frame / 2, 0);
  block(door, W, 0.055, 0.22, whiteEdge, 0, 0.0275, 0);
  const hinge = new THREE.Group();
  hinge.position.set(-W / 2 + frame, frame + 0.012, 0);
  door.add(hinge);
  const doorW = W - 2 * frame - 0.035, doorH = H - 2 * frame - 0.024, doorD = 0.075;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0); shape.lineTo(doorW, 0); shape.lineTo(doorW, doorH); shape.lineTo(0, doorH); shape.closePath();
  // Vierblättriges Kleeblatt als echte Durchgangsöffnung.
  const clover = new THREE.Path();
  const cx = doorW * 0.52, cy = doorH * 0.79, petalOuter = 0.17, valley = 0.0625;
  const rotate = (x: number, y: number, a: number) =>
    [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)] as const;
  const curve = (c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number, a: number) => {
    const c1 = rotate(c1x, c1y, a), c2 = rotate(c2x, c2y, a), p = rotate(x, y, a);
    clover.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], p[0], p[1]);
  };
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2;
    if (k === 0) clover.moveTo(...rotate(valley / Math.SQRT2, -valley / Math.SQRT2, a));
    curve(0.10, -0.065, 0.17, -0.10, petalOuter, 0, a);
    curve(0.17, 0.10, 0.10, 0.065, valley / Math.SQRT2, valley / Math.SQRT2, a);
  }
  clover.closePath();
  shape.holes.push(clover);
  const leaf = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: doorD, bevelEnabled: false, curveSegments: 20 }), white);
  leaf.position.z = -doorD / 2;
  leaf.castShadow = leaf.receiveShadow = true;
  hinge.add(leaf);
  const rail = 0.045;
  for (const z of [doorD / 2 + 0.008, -doorD / 2 - 0.008]) {
    for (const x of [rail / 2, doorW - rail / 2]) block(hinge, rail, doorH - 0.12, 0.025, whiteEdge, x, doorH / 2, z);
    for (const y of [0.10, doorH / 2, doorH - 0.10]) block(hinge, doorW - 0.08, rail, 0.025, whiteEdge, doorW / 2, y, z);
  }
  for (const y of [0.28, H * 0.5, H - 0.28]) block(door, 0.045, 0.12, 0.21, metal, -W / 2 + frame, y, 0);
  const handleY = H * 0.51, handleX = doorW - 0.16;
  for (const z of [doorD / 2 + 0.035, -doorD / 2 - 0.035]) {
    block(hinge, 0.075, 0.13, 0.018, metal, handleX, handleY, z);
    const lever = block(hinge, 0.16, 0.025, 0.025, metal, handleX - 0.045, handleY - 0.025, z + (z > 0 ? 0.025 : -0.025));
    lever.rotation.y = z > 0 ? 0 : Math.PI;
  }
  hinge.rotation.y = -Math.PI / 10;
  return door;
}

// --- Mauer: rote Ziegelmauer, Mörtel nur in den Fugen ---
const BRICK_COLORS = [0xb94e2e, 0xc25735, 0xad4529, 0xc76540, 0xb85030, 0xbd5835];

function createWall(textures: SymbolTextures) {
  const wall = new THREE.Group();
  const random = seededRandom(42);
  const brickW = 1.18, brickH = 0.53, brickD = 0.52, gapX = 0.045, gapY = 0.105, rows = 12, count = 6;
  const rowStep = brickH + gapY, step = brickW + gapX;
  const brickGeometries: THREE.BufferGeometry[][] = BRICK_COLORS.map(() => []);
  const mortarGeometries: THREE.BufferGeometry[] = [];
  const matrix = new THREE.Matrix4();
  const box = (w: number, h: number, d: number, transform: THREE.Matrix4) =>
    new THREE.BoxGeometry(w, h, d).applyMatrix4(transform);
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? -step / 2 : 0;
    const y = brickH / 2 + r * rowStep;
    if (r > 0) {
      const rowWidth = count * brickW + (count - 1) * gapX;
      const prevOffset = (r - 1) % 2 === 0 ? -step / 2 : 0;
      const overlap = rowWidth - Math.abs(offset - prevOffset);
      mortarGeometries.push(box(overlap, gapY, brickD, matrix.makeTranslation((offset + prevOffset) / 2, r * rowStep - gapY / 2, 0)));
    }
    for (let j = 0; j < count; j++) {
      const x = offset + (j - (count - 1) / 2) * step;
      const colorIndex = Math.floor(random() * BRICK_COLORS.length);
      const transform = new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, 0),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, (random() - 0.5) * 0.008)),
        new THREE.Vector3(0.98 + random() * 0.035, 0.97 + random() * 0.045, 1),
      );
      brickGeometries[colorIndex].push(box(brickW, brickH, brickD, transform));
      if (j < count - 1) mortarGeometries.push(box(gapX, brickH, brickD, matrix.makeTranslation(x + step / 2, y, 0)));
    }
  }
  BRICK_COLORS.forEach((_, index) => {
    if (!brickGeometries[index].length) return;
    const material = glowing(new THREE.MeshStandardMaterial({ map: textures.bricks[index], roughness: 0.96 }));
    const mesh = new THREE.Mesh(mergeGeometries(brickGeometries[index]), material);
    brickGeometries[index].forEach((geometry) => geometry.dispose());
    mesh.castShadow = mesh.receiveShadow = true;
    wall.add(mesh);
  });
  const mortar = new THREE.Mesh(
    mergeGeometries(mortarGeometries),
    glowing(new THREE.MeshStandardMaterial({ color: 0x88776b, roughness: 1 })),
  );
  mortarGeometries.forEach((geometry) => geometry.dispose());
  mortar.receiveShadow = true;
  wall.add(mortar);
  return wall;
}

type SymbolTextures = ReturnType<typeof createTextures>;
function createTextures() {
  const random = seededRandom(3);
  const fogPuff = fogPuffTexture();
  const grain = canvasTexture(256, 512, (ctx) => {
    ctx.fillStyle = '#f7f4ed';
    ctx.fillRect(0, 0, 256, 512);
    for (let x = 0; x < 256; x += 2) {
      const wave = Math.sin(x * 0.075) * 3.2 + Math.sin(x * 0.021) * 4.5 + Math.sin(x * 0.19) * 0.8;
      ctx.strokeStyle = `rgba(139,119,91,${0.045 + (Math.sin(x * 0.31) + 1) * 0.018})`;
      ctx.lineWidth = 0.7 + (Math.sin(x * 0.13) + 1) * 0.45;
      ctx.beginPath(); ctx.moveTo(x + wave, 0); ctx.bezierCurveTo(x + wave - 3, 140, x + wave + 4, 350, x + wave + 1, 512); ctx.stroke();
    }
    for (let k = 0; k < 9; k++) {
      const x = 18 + k * 27;
      ctx.strokeStyle = 'rgba(166,146,116,0.075)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.bezierCurveTo(x - 7, 160, x + 8, 330, x - 2, 512); ctx.stroke();
    }
  });
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  const bricks = BRICK_COLORS.map((hex) => canvasTexture(256, 128, (ctx) => {
    ctx.fillStyle = '#' + hex.toString(16).padStart(6, '0');
    ctx.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 1000; i++) {
      const r = random() * 1.8 + 0.2;
      ctx.globalAlpha = random() * 0.17;
      ctx.fillStyle = random() > 0.5 ? '#f1b39a' : '#55271b';
      ctx.beginPath(); ctx.ellipse(random() * 256, random() * 128, r * 1.4, r, random(), 0, Math.PI * 2); ctx.fill();
    }
  }));
  return { fogPuff, grain, bricks };
}

export function createSymbolLibrary(humanModelHeight: number) {
  let textures: SymbolTextures | null = null;
  const heightFor = (type: SymbolType) => humanModelHeight * symbolModels[type].heightMeters / HUMAN_REFERENCE_HEIGHT_METERS;
  return {
    create(type: SymbolType): FigureMesh {
      textures ??= createTextures();
      if (type === 'fog') {
        const { model, hull } = createFog(textures);
        return wrapModel(type, model, heightFor(type), 0.6, hull);
      }
      return wrapModel(type, type === 'door' ? createDoor(textures) : createWall(textures), heightFor(type), 0.6);
    },
    dispose() {
      if (!textures) return;
      textures.fogPuff.dispose();
      textures.grain.dispose();
      textures.bricks.forEach((texture) => texture.dispose());
      textures = null;
    },
  };
}
