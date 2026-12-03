/**
 * Entwicklerseite: rendert die Vorschaubilder für das Hinzufügen-Menü.
 * Aufruf mit `npm run dev`, dann /tools/figure-icons.html öffnen.
 * Die Bilder werden fest als Dateien eingecheckt, damit das Menü
 * keine Tiermodelle laden muss, bevor man ein Tier hinzufügt.
 */
import * as THREE from 'three';
import { createFigureLibrary, figureTypes, type FigureType } from '../src/figures';
import { winterRoom } from '../src/rooms/winterRoom';

const SIZE = 192;
// Blick schräg von vorn rechts und leicht von oben, wie die Farbvorschau.
const VIEW_DIRECTION = new THREE.Vector3(0.8, 0.35, 1).normalize();
const FOV = 30;
/** Anteil des Bildes, den die Figur einnimmt. */
const FILL = 0.9;

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(SIZE, SIZE);
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
winterRoom.setupLighting(scene, renderer);
scene.background = null;
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.001, 100);
const library = createFigureLibrary(renderer);

function visiblePoints(root: THREE.Mesh) {
  const points: THREE.Vector3[] = [];
  const add = (geometry: THREE.BufferGeometry, matrix: THREE.Matrix4) => {
    const positions = geometry.getAttribute('position');
    const step = Math.max(1, Math.floor(positions.count / 20000));
    for (let i = 0; i < positions.count; i += step)
      points.push(new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(matrix));
  };
  // Menschen, Sucht und Leuchtfigur: Die Geometrie der Figur ist ihre Silhouette
  // (bei der Leuchtfigur ohne den breiten Lichtschein am Boden).
  if (!(root.geometry instanceof THREE.BoxGeometry)) add(root.geometry, root.matrixWorld);
  // Nebel: Sprites haben keine festen Punkte, daher die Grenzen der Hülle.
  else if (root.userData.figureType === 'fog') {
    const box = root.geometry.boundingBox!;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z])
      points.push(new THREE.Vector3(x, y, z));
  // Tiere, Tür, Mauer: alle sichtbaren Teile unter der unsichtbaren Hülle.
  } else root.traverse((object) => {
    if (object !== root && object instanceof THREE.Mesh) add(object.geometry, object.matrixWorld);
  });
  return points;
}

const icons: Record<string, string> = {};
const list = document.getElementById('icons')!;
for (const type of Object.keys(figureTypes) as FigureType[]) {
  await library.load(type);
  const mesh = library.create(type);
  library.tint(mesh, type, null);
  scene.add(mesh);
  mesh.updateMatrixWorld(true);
  // Bildausschnitt an die sichtbaren Punkte der Figur anpassen (bei langen Tieren
  // ragen die Ecken der Bounding-Box sonst weit vor). Ohne Punkte, z. B. beim
  // Nebel aus Sprites, gelten die Ecken der Bounding-Box.
  const box = mesh.geometry.boundingBox!;
  const center = box.getCenter(new THREE.Vector3());
  const points = visiblePoints(mesh);
  let distance = box.getBoundingSphere(new THREE.Sphere()).radius / Math.sin(THREE.MathUtils.degToRad(FOV / 2));
  const projected = new THREE.Vector3();
  for (let i = 0; i < 4; i++) {
    camera.position.copy(center).addScaledVector(VIEW_DIRECTION, distance);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    let extent = 0;
    for (const point of points) {
      projected.copy(point).project(camera);
      extent = Math.max(extent, Math.abs(projected.x), Math.abs(projected.y));
    }
    distance *= extent / FILL;
  }
  renderer.render(scene, camera);
  icons[type] = renderer.domElement.toDataURL('image/png');
  scene.remove(mesh);
  library.disposeMesh(mesh);
  const figure = document.createElement('figure');
  figure.innerHTML = `<img src="${icons[type]}" alt=""><a download="${type}.png" href="${icons[type]}">${type}.png</a>`;
  list.append(figure);
}
(window as unknown as { figureIcons: Record<string, string> }).figureIcons = icons;
document.getElementById('status')!.textContent = 'Fertig.';
