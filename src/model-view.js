import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const STOREY = 3.2;

function hashString(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createFacadeTexture(storeys, options) {
  const settings = options || {};
  const cols = settings.cols || 4;
  const kind = settings.kind || "apartment";
  const wallA = settings.wallA || "#c45c26";
  const wallB = settings.wallB || "#e2b089";
  const colW = 256;
  const rowH = 56;
  const canvas = document.createElement("canvas");
  canvas.width = colW;
  canvas.height = rowH * storeys;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = wallA;
  ctx.fillRect(0, 0, colW, canvas.height);

  for (let floor = 0; floor < storeys; floor += 1) {
    const y = canvas.height - (floor + 1) * rowH;
    ctx.fillStyle = floor % 2 === 0 ? wallA : wallB;
    ctx.fillRect(0, y, colW, rowH);
    ctx.fillStyle = "rgba(32, 18, 12, 0.18)";
    ctx.fillRect(0, y + rowH - 3, colW, 3);

    const marginX = kind === "townhouse" ? 22 : 16;
    const marginY = 11;
    const gapX = kind === "townhouse" ? 16 : 8;
    const winW = (colW - marginX * 2 - gapX * (cols - 1)) / cols;
    const winH = rowH - marginY * 2;
    for (let col = 0; col < cols; col += 1) {
      if (kind === "townhouse" && floor === 0 && col === 0) {
        const doorW = winW * 0.85;
        const doorH = winH + marginY * 0.7;
        const x = marginX;
        const doorY = y + rowH - doorH - 2;
        ctx.fillStyle = "#2a1b14";
        ctx.fillRect(x, doorY, doorW, doorH);
        ctx.fillStyle = "#c9a06a";
        ctx.fillRect(x + doorW - 6, doorY + doorH * 0.55, 3, 4);
        continue;
      }
      const x = marginX + col * (winW + gapX);
      ctx.fillStyle = "#d9d0c4";
      ctx.fillRect(x - 1, y + marginY - 1, winW + 2, winH + 2);
      ctx.fillStyle = "#1a2633";
      ctx.fillRect(x, y + marginY, winW, winH);
      ctx.fillStyle = "rgba(200, 222, 236, 0.28)";
      ctx.fillRect(x + 2, y + marginY + 2, winW * 0.42, winH * 0.38);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function pitchedRoof(width, depth, rise, color) {
  const hw = width / 2;
  const hd = depth / 2;
  const positions = [
    -hw, 0, hd, hw, 0, hd, 0, rise, hd,
    hw, 0, -hd, -hw, 0, -hd, 0, rise, -hd,
    -hw, 0, hd, -hw, 0, -hd, 0, rise, -hd,
    -hw, 0, hd, 0, rise, -hd, 0, rise, hd,
    hw, 0, -hd, hw, 0, hd, 0, rise, hd,
    hw, 0, -hd, 0, rise, hd, 0, rise, -hd,
  ];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color: color,
      roughness: 0.62,
      metalness: 0.04,
    })
  );
}

function sizeFrom(building, fallbackW, fallbackD) {
  const w = Number(building && building.footprint_w) || fallbackW;
  const d = Number(building && building.footprint_d) || fallbackD;
  return [Math.max(6, Math.min(w, 120)), Math.max(5, Math.min(d, 80))];
}

function createApartment(storeys, building) {
  const group = new THREE.Group();
  const levels = Math.max(1, storeys);
  const [width, depth] = sizeFrom(
    building,
    15 + Math.min(levels, 12) * 0.25,
    12 + Math.min(levels, 12) * 0.15
  );
  const height = levels * STOREY;
  const front = createFacadeTexture(levels, { cols: 4, kind: "apartment" });
  const side = createFacadeTexture(levels, { cols: 3, kind: "apartment" });
  const wall = new THREE.MeshStandardMaterial({
    map: front,
    roughness: 0.72,
    metalness: 0.02,
  });
  const wallSide = new THREE.MeshStandardMaterial({
    map: side,
    roughness: 0.72,
    metalness: 0.02,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x6a3018,
    roughness: 0.7,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), [
    wallSide,
    wallSide,
    roofMat,
    roofMat,
    wall,
    wall,
  ]);
  body.position.y = height / 2;
  group.add(body);

  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.88, 0.7, depth * 0.88),
    roofMat
  );
  cap.position.y = height + 0.45;
  group.add(cap);

  const plant = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.28, 1.4, depth * 0.28),
    new THREE.MeshStandardMaterial({ color: 0x4d2614, roughness: 0.68 })
  );
  plant.position.y = height + 1.3;
  group.add(plant);

  return { group, height, width, depth, textures: [front, side] };
}

function createTownhouse(building) {
  const group = new THREE.Group();
  const hash = hashString(building.name + "|" + building.suburb);
  const lots = Number(building.lots);
  const units = Number.isFinite(lots) && lots >= 2 ? Math.min(8, Math.round(lots)) : 3 + (hash % 4);
  const storeys = Math.max(1, Number(building.storeys) || 2);
  const gap = 0.22;
  const [rowLength, rowDepth] = sizeFrom(building, units * 6.6, 10.2);
  const unitWidth = Math.max(4.5, (rowLength - (units - 1) * gap) / units);
  const unitDepth = Math.max(7, Math.min(rowDepth, 16));
  const wallPairs = [
    ["#c45c26", "#e2b089"],
    ["#a63d16", "#d19a74"],
  ];
  const textures = [];
  let maxHeight = 0;
  const totalWidth = units * unitWidth + (units - 1) * gap;
  for (let i = 0; i < units; i += 1) {
    const pal = wallPairs[i % 2];
    const height = storeys * STOREY + (i % 2 === 0 ? 0 : 0.55);
    maxHeight = Math.max(maxHeight, height);
    const front = createFacadeTexture(storeys, {
      cols: 2,
      kind: "townhouse",
      wallA: pal[0],
      wallB: pal[1],
    });
    textures.push(front);
    const wall = new THREE.MeshStandardMaterial({
      map: front,
      roughness: 0.74,
    });
    const side = new THREE.MeshStandardMaterial({
      color: pal[0],
      roughness: 0.74,
    });
    const unit = new THREE.Mesh(new THREE.BoxGeometry(unitWidth, height, unitDepth), [
      side,
      side,
      side,
      side,
      wall,
      wall,
    ]);
    const x = -totalWidth / 2 + unitWidth / 2 + i * (unitWidth + gap);
    unit.position.set(x, height / 2, 0);
    group.add(unit);
    const roof = pitchedRoof(unitWidth + 0.2, unitDepth + 0.35, 1.8, 0x4a3a32);
    roof.position.set(x, height, 0);
    group.add(roof);
  }
  return { group, height: maxHeight + 1.8, width: totalWidth, depth: unitDepth, textures };
}

function createGround(width, depth) {
  const group = new THREE.Group();
  const plane = new THREE.Mesh(
    new THREE.CircleGeometry(Math.max(width, depth) * 0.72, 48),
    new THREE.MeshStandardMaterial({
      color: 0xb7b09f,
      roughness: 1,
      metalness: 0,
    })
  );
  plane.rotation.x = -Math.PI / 2;
  group.add(plane);
  const shade = new THREE.Mesh(
    new THREE.CircleGeometry(Math.max(width, depth) * 0.42, 32),
    new THREE.MeshBasicMaterial({
      color: 0x2a241c,
      transparent: true,
      opacity: 0.16,
    })
  );
  shade.rotation.x = -Math.PI / 2;
  shade.position.y = 0.02;
  group.add(shade);
  return group;
}

let renderer;
let scene;
let camera;
let controls;
let frameId;
let stageEl;
let currentRoot;
let texturesInUse = [];
let resizeObserver;

function clearScene() {
  if (currentRoot) {
    scene.remove(currentRoot);
    currentRoot.traverse((obj) => {
      if (obj.geometry) {
        obj.geometry.dispose();
      }
      if (obj.material) {
        const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
        materials.forEach((mat) => mat.dispose());
      }
    });
    currentRoot = null;
  }
  texturesInUse.forEach((texture) => texture.dispose());
  texturesInUse = [];
}

function ensureScene(container) {
  if (renderer && stageEl === container) {
    return;
  }
  disposeBuildingModel();
  stageEl = container;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(36, 1, 0.1, 500);
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const hemi = new THREE.HemisphereLight(0xefe7d6, 0x6d675c, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e5, 1.05);
  sun.position.set(18, 28, 14);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xcfe0ee, 0.35);
  fill.position.set(-16, 8, -10);
  scene.add(fill);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 1.4;
  controls.enablePan = true;
  controls.addEventListener("start", () => {
    controls.autoRotate = false;
    allowAutoFit = false;
  });

  resizeObserver = new ResizeObserver(() => resizeBuildingModel());
  resizeObserver.observe(container);
}

const VIEW_DIR = new THREE.Vector3(1, 0.58, 1).normalize();
const FIT_MARGIN = 1.22;
let fitSubject = null;
let allowAutoFit = false;

function fitCameraToObject(object) {
  if (!camera || !controls || !object) {
    return;
  }
  object.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) {
    return;
  }
  const center = box.getCenter(new THREE.Vector3());
  const corners = [
    new THREE.Vector3(box.min.x, box.min.y, box.min.z),
    new THREE.Vector3(box.min.x, box.min.y, box.max.z),
    new THREE.Vector3(box.min.x, box.max.y, box.min.z),
    new THREE.Vector3(box.min.x, box.max.y, box.max.z),
    new THREE.Vector3(box.max.x, box.min.y, box.min.z),
    new THREE.Vector3(box.max.x, box.min.y, box.max.z),
    new THREE.Vector3(box.max.x, box.max.y, box.min.z),
    new THREE.Vector3(box.max.x, box.max.y, box.max.z),
  ];
  const dir = VIEW_DIR.clone();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(worldUp, dir).normalize();
  const up = new THREE.Vector3().crossVectors(dir, right).normalize();
  let maxX = 0;
  let maxY = 0;
  for (let i = 0; i < corners.length; i += 1) {
    const offset = corners[i].sub(center);
    maxX = Math.max(maxX, Math.abs(offset.dot(right)));
    maxY = Math.max(maxY, Math.abs(offset.dot(up)));
  }
  camera.fov = 36;
  const aspect = Math.max(0.2, camera.aspect || 1);
  const halfFovY = THREE.MathUtils.degToRad(camera.fov) / 2;
  const halfFovX = Math.atan(Math.tan(halfFovY) * aspect);
  const distance =
    Math.max(maxY / Math.tan(halfFovY), maxX / Math.tan(halfFovX)) * FIT_MARGIN;
  camera.position.copy(center).addScaledVector(dir, distance);
  camera.near = Math.max(0.1, distance / 80);
  camera.far = Math.max(500, distance * 8);
  camera.updateProjectionMatrix();
  controls.target.copy(center);
  controls.minDistance = Math.max(2, distance * 0.35);
  controls.maxDistance = distance * 5;
  controls.update();
}

function tick() {
  if (!renderer) {
    return;
  }
  controls.update();
  renderer.render(scene, camera);
  frameId = requestAnimationFrame(tick);
}

export function showBuildingModel(building, container) {
  ensureScene(container);
  clearScene();
  const isTownhouse = building.type === "townhouse";
  const model = isTownhouse
    ? createTownhouse(building)
    : createApartment(Number(building.storeys) || 3, building);
  texturesInUse = model.textures || [];
  const root = new THREE.Group();
  root.add(createGround(model.width, model.depth));
  root.add(model.group);
  scene.add(root);
  currentRoot = root;
  fitSubject = model.group;
  allowAutoFit = true;
  controls.autoRotate = true;
  resizeBuildingModel();
  requestAnimationFrame(() => {
    resizeBuildingModel();
  });
  if (!frameId) {
    frameId = requestAnimationFrame(tick);
  }
}

export function hideBuildingModel() {
  if (frameId) {
    cancelAnimationFrame(frameId);
    frameId = 0;
  }
}

export function resizeBuildingModel() {
  if (!renderer || !stageEl) {
    return;
  }
  const width = Math.max(1, stageEl.clientWidth);
  const height = Math.max(1, stageEl.clientHeight);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
  if (allowAutoFit && fitSubject) {
    fitCameraToObject(fitSubject);
  }
}

export function disposeBuildingModel() {
  hideBuildingModel();
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
  clearScene();
  if (controls) {
    controls.dispose();
    controls = null;
  }
  if (renderer) {
    if (renderer.domElement && renderer.domElement.parentNode) {
      renderer.domElement.parentNode.removeChild(renderer.domElement);
    }
    renderer.dispose();
    renderer = null;
  }
  scene = null;
  camera = null;
  stageEl = null;
  fitSubject = null;
  allowAutoFit = false;
}

export function setModelSpin(on) {
  if (controls) {
    controls.autoRotate = Boolean(on);
  }
}
