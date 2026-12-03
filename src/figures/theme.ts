import * as THREE from 'three';
import type { FigureMesh } from './types';

/**
 * Themenfigur „Sucht“ nach z-original-material/original-files-3/Themenfigur_Grundkoerper_V44.html:
 * gestauchter, eiförmiger Grundkörper mit weichem Verlauf von Schwarz (−X) zu Weiß (+X).
 * Keine Augen und kein Pfeil. Beim Umfärben wird nur der weiße Teil zur neuen Farbe,
 * Schwarz bleibt schwarz: Der Verlauf liegt als Graustufentextur unter der Materialfarbe.
 */

// Maße der Vorlage (Modellkoordinaten, Mitte im Ursprung).
const RADIUS = 0.78;
const HALF_HEIGHT = 0.91;
const CAP_SHAPE = 0.62;
const LAT_SEGMENTS = 120;
const LON_SEGMENTS = 240;

/** Grundgröße: zwei Drittel der Menschenfigur. */
export const THEME_FIGURE_HEIGHT_RATIO = 2 / 3;

/**
 * Augpunkt in Modellkoordinaten der Vorlage, einmal berechnet und fest eingetragen.
 * Der Verlauf hat seine Mitte (t = 0,5, Übergang Schwarz/Weiß) genau bei x = 0.
 * Höhe wie bei der Menschenfigur: 2,045 / 2,2601 ≈ 90,5 % der Figurenhöhe,
 * also y = −0,91 + 0,905 · 1,82 ≈ 0,7368. Dort liegt die Oberfläche vorne bei z ≈ 0,5924.
 * Blickrichtung: +Z (vorne), entlang der Übergangslinie.
 */
const EYE_MODEL = new THREE.Vector3(0, 0.7368, 0.5924);

function buildThemeGeometry() {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= LAT_SEGMENTS; i++) {
    const lat = -Math.PI / 2 + Math.PI * i / LAT_SEGMENTS;
    const sin = Math.sin(lat);
    const cos = Math.max(0, Math.cos(lat));
    const ring = Math.pow(cos, 0.78);
    const height = HALF_HEIGHT * Math.sign(sin) * Math.pow(Math.abs(sin), CAP_SHAPE);
    for (let j = 0; j <= LON_SEGMENTS; j++) {
      const lon = 2 * Math.PI * j / LON_SEGMENTS;
      const x = RADIUS * ring * Math.cos(lon);
      positions.push(x, height, RADIUS * ring * Math.sin(lon));
      const nx = Math.cos(lon) * Math.pow(cos, 0.22);
      const nz = Math.sin(lon) * Math.pow(cos, 0.22);
      const ny = Math.sign(sin) * Math.pow(Math.abs(sin), 1 - CAP_SHAPE);
      const length = Math.hypot(nx, ny, nz) || 1;
      normals.push(nx / length, ny / length, nz / length);
      // Verlaufsposition wie im Shader der Vorlage, vor der Glättung.
      uvs.push((x / RADIUS + 0.48) / 0.96, 0.5);
    }
  }
  for (let i = 0; i < LAT_SEGMENTS; i++) {
    for (let j = 0; j < LON_SEGMENTS; j++) {
      const a = i * (LON_SEGMENTS + 1) + j, b = a + 1, c = a + LON_SEGMENTS + 1, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

/** Verlauf Schwarz → Weiß mit derselben Glättung und denselben Grenzwerten wie die Vorlage. */
function createGradientTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1;
  const ctx = canvas.getContext('2d')!;
  const pixels = ctx.createImageData(canvas.width, 1);
  for (let x = 0; x < canvas.width; x++) {
    const t = x / (canvas.width - 1);
    const smooth = t * t * (3 - 2 * t);
    const value = Math.round(255 * THREE.MathUtils.lerp(0.0314, 1, smooth));
    pixels.data.set([value, value, value, 255], x * 4);
  }
  ctx.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

export function createThemeFigureLibrary(humanModelHeight: number) {
  const targetHeight = humanModelHeight * THEME_FIGURE_HEIGHT_RATIO;
  const scale = targetHeight / (2 * HALF_HEIGHT);
  const geometry = buildThemeGeometry();
  // Fußpunkt auf y = 0 wie bei den anderen Figuren.
  geometry.translate(0, HALF_HEIGHT, 0);
  geometry.scale(scale, scale, scale);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const eyeLocal = EYE_MODEL.clone().add(new THREE.Vector3(0, HALF_HEIGHT, 0)).multiplyScalar(scale);
  const gradient = createGradientTexture();
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: gradient,
    // Wie bei der Menschenfigur etwas Eigenleuchten; über die Textur bleibt Schwarz dunkel.
    emissive: 0xffffff,
    emissiveMap: gradient,
    emissiveIntensity: 0.3,
    roughness: 0.75,
    metalness: 0,
  });
  return {
    sharedGeometries: new Set([geometry]),
    create(): FigureMesh {
      const mesh = new THREE.Mesh(geometry, material.clone());
      mesh.userData.figureType = 'theme';
      mesh.userData.eyeLocal = eyeLocal.clone();
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      gradient.dispose();
    },
  };
}

export function tintThemeFigure(mesh: FigureMesh, hex: number | null) {
  mesh.material.color.setHex(hex ?? 0xffffff);
  if (mesh.material instanceof THREE.MeshStandardMaterial) mesh.material.emissive.copy(mesh.material.color);
}
