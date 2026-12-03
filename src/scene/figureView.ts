import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { FigureMesh } from '../figures/types';
export function createFigureView(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  eye: {
    x: number;
    y: number;
    z: number;
  },
  onChange: () => void,
) {
  const { x: EYE_X, y: EYE_Y, z: EYE_Z } = eye;
  const startCameraPos = camera.position.clone();
  const startCameraQuat = camera.quaternion.clone();
  const startControlsTarget = controls.target.clone();
  const sceneFov = camera.fov;
  /** Sichtfeld der Figurensicht (vertikal, Grad); die Raumansicht behält ihr eigenes. */
  const FIGURE_VIEW_FOV = 50;
  function applyFov(fov: number) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  /** Figurensicht: Mitte zwischen den Augen, Blick wie Pfeil (+lokal Z); nur umschauen, kein Zoom/Pan */
  let figureViewPlacement: THREE.Group | null = null;
  // Links/rechts dreht die Figur selbst (rotation.y); nur Hoch/Runter ist reiner Kamerablick.
  let figureViewPitch = 0;
  const _fvEyeL = new THREE.Vector3();
  const _fvEyeR = new THREE.Vector3();
  const _fvEyeMid = new THREE.Vector3();
  const _fvFwd = new THREE.Vector3();
  const _fvRight = new THREE.Vector3();
  const _fvUp = new THREE.Vector3(0, 1, 0);
  const _fvQuat = new THREE.Quaternion();
  /** Die eigene Figur ist in ihrer Sicht unsichtbar, sonst steckt die Kamera teils in ihr. */
  function setPlacementVisible(visible: boolean) {
    if (figureViewPlacement) figureViewPlacement.visible = visible;
  }
  function exitFigureView() {
    setPlacementVisible(true);
    figureViewPlacement = null;
    camera.position.copy(startCameraPos);
    camera.quaternion.copy(startCameraQuat);
    controls.target.copy(startControlsTarget);
    camera.up.set(0, 1, 0);
    applyFov(sceneFov);
    controls.enabled = true;
    controls.enableZoom = true;
    controls.enablePan = false;
    onChange();
  }
  function enterFigureView(p: THREE.Group) {
    if (!p?.userData?.mesh) return;
    setPlacementVisible(true);
    figureViewPlacement = p;
    setPlacementVisible(false);
    figureViewPitch = 0;
    controls.enabled = false;
    controls.enableZoom = false;
    controls.enablePan = false;
    applyFov(FIGURE_VIEW_FOV);
    updateFigureViewCamera();
    onChange();
  }
  function updateFigureViewCamera() {
    if (!figureViewPlacement) return;
    const mesh = figureViewPlacement.userData.mesh as FigureMesh;
    mesh.updateWorldMatrix(true, true);
    if (mesh.userData.eyeLocal) {
      _fvEyeMid.copy(mesh.userData.eyeLocal).applyMatrix4(mesh.matrixWorld);
    } else {
      _fvEyeL.set(-EYE_X, EYE_Y, EYE_Z).applyMatrix4(mesh.matrixWorld);
      _fvEyeR.set(EYE_X, EYE_Y, EYE_Z).applyMatrix4(mesh.matrixWorld);
      _fvEyeMid.copy(_fvEyeL).add(_fvEyeR).multiplyScalar(0.5);
    }
    mesh.getWorldQuaternion(_fvQuat);
    _fvFwd.set(0, 0, 1).applyQuaternion(_fvQuat).normalize();
    _fvRight.crossVectors(_fvUp, _fvFwd);
    if (_fvRight.lengthSq() < 1e-10) _fvRight.set(1, 0, 0);
    else _fvRight.normalize();
    _fvFwd.applyAxisAngle(_fvRight, figureViewPitch).normalize();
    camera.position.copy(_fvEyeMid);
    camera.up.copy(_fvUp);
    camera.lookAt(
      _fvEyeMid.x + _fvFwd.x,
      _fvEyeMid.y + _fvFwd.y,
      _fvEyeMid.z + _fvFwd.z,
    );
  }
  return {
    get activeId(): number | null {
      return figureViewPlacement?.userData.figureId ?? null;
    },
    enter: enterFigureView,
    exit: exitFigureView,
    update: updateFigureViewCamera,
    look(dx: number, dy: number) {
      // Wie Drehen in der normalen Ansicht: nur die Richtung ändert sich, nicht der Platz.
      if (figureViewPlacement) figureViewPlacement.rotation.y -= dx * 0.005;
      figureViewPitch = THREE.MathUtils.clamp(
        figureViewPitch + dy * 0.005,
        -Math.PI / 2 + 0.12,
        Math.PI / 2 - 0.12,
      );
      updateFigureViewCamera();
    },
  };
}
