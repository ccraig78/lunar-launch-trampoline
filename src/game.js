import * as THREE from "three";
import "./styles.css";

const canvas = document.querySelector("#world");
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x010207);
scene.fog = new THREE.FogExp2(0x04060b, 0.012);

const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 160);
camera.position.set(11.5, 7.2, 16.5);

const clock = new THREE.Clock();
const tempV = new THREE.Vector3();
const tempQ = new THREE.Quaternion();

const ui = {
  score: document.querySelector("#score"),
  best: document.querySelector("#best"),
  multiplier: document.querySelector("#multiplier"),
  altitude: document.querySelector("#altitude"),
  altFill: document.querySelector("#altFill"),
  runScore: document.querySelector("#runScore"),
  runLabel: document.querySelector("#runLabel"),
  runPanel: document.querySelector("#runPanel"),
  start: document.querySelector("#startScreen"),
  pause: document.querySelector("#pauseScreen"),
  flightTitle: document.querySelector("#flightTitle"),
  flightHint: document.querySelector("#flightHint"),
  flightDot: document.querySelector("#flightDot"),
  unlockCount: document.querySelector("#unlockCount"),
  toasts: document.querySelector("#toasts"),
  sound: document.querySelector("#soundButton"),
};

const state = {
  started: false,
  paused: false,
  muted: false,
  time: 0,
  score: Number(localStorage.getItem("lunar-launch-score") || 0),
  best: Number(localStorage.getItem("lunar-launch-best") || 0),
  y: 2.5,
  vy: 8.1,
  gravity: -4.25,
  baseY: 2.5,
  peakY: 2.5,
  runScore: 0,
  completedThisBounce: 0,
  combo: 0,
  multiplier: 1,
  currentTrick: null,
  trickElapsed: 0,
  coupledTwist: false,
  queue: [],
  crashed: false,
  crashElapsed: 0,
  crashSide: 1,
  landFlash: 0,
  highestUnlocked: 2,
};

const trickDefs = {
  a: { name: "FRONT FLIP", short: "FRONT FLIP", points: 250, duration: 0.82, axis: "x", turns: 1, unlock: 0, pose: "tuck" },
  s: { name: "BACK FLIP", short: "BACK FLIP", points: 300, duration: 0.9, axis: "x", turns: -1, unlock: 0, pose: "layout" },
  d: { name: "LUNAR TWIST", short: "360 TWIST", points: 450, duration: 0.72, axis: "y", turns: 1, unlock: 900, pose: "twist" },
  f: { name: "ORBITAL PIKE", short: "ORBITAL PIKE", points: 650, duration: 1.02, axis: "x", turns: -1, unlock: 2400, pose: "pike" },
  g: { name: "MOONWALK 720", short: "MOONWALK 720", points: 1000, duration: 1.25, axis: "combo", turns: 2, unlock: 5000, pose: "moonwalk" },
};

const flipKeys = new Set(["a", "s", "f"]);

const mats = {
  white: new THREE.MeshStandardMaterial({ color: 0xe8edf0, roughness: 0.48, metalness: 0.08 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x151a20, roughness: 0.5, metalness: 0.45 }),
  acid: new THREE.MeshStandardMaterial({
    color: 0xd9ff3f,
    emissive: 0x637800,
    emissiveIntensity: 0.48,
    roughness: 0.3,
  }),
  visor: new THREE.MeshPhysicalMaterial({
    color: 0x111823,
    metalness: 0.75,
    roughness: 0.12,
    clearcoat: 1,
    emissive: 0x112636,
    emissiveIntensity: 0.35,
  }),
  moon: new THREE.MeshStandardMaterial({ color: 0x747a7f, roughness: 1, metalness: 0 }),
  moonDark: new THREE.MeshStandardMaterial({ color: 0x3d4348, roughness: 1 }),
};

function mesh(geometry, material, shadows = true) {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = shadows;
  m.receiveShadow = shadows;
  return m;
}

function createStars() {
  const count = 1150;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = 45 + Math.random() * 90;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(THREE.MathUtils.randFloat(-0.15, 1));
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = Math.abs(r * Math.cos(phi)) + 2;
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    const c = 0.58 + Math.random() * 0.42;
    colors[i * 3] = c * (Math.random() > 0.86 ? 0.72 : 1);
    colors[i * 3 + 1] = c * (Math.random() > 0.86 ? 0.84 : 1);
    colors[i * 3 + 2] = c;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const stars = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.085,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    sizeAttenuation: true,
  }));
  scene.add(stars);
  return stars;
}

function createEarth() {
  const earth = mesh(
    new THREE.SphereGeometry(2.5, 64, 32),
    new THREE.ShaderMaterial({
      uniforms: {
        lightDir: { value: new THREE.Vector3(-0.3, 0.35, 1).normalize() },
      },
      vertexShader: `
        varying vec3 vNormalW;
        varying vec3 vPos;
        void main() {
          vNormalW = normalize(normalMatrix * normal);
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vNormalW;
        varying vec3 vPos;
        uniform vec3 lightDir;
        float hash(vec3 p) {
          p = fract(p * .1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }
        float noise(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f*f*(3.-2.*f);
          return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),
                         mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),
                         mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
        }
        void main() {
          vec3 n = normalize(vNormalW);
          float land = noise(normalize(vPos)*4.2) + .48*noise(normalize(vPos)*9.0);
          float bands = sin(vPos.y*4.0 + noise(vPos)*2.5)*.08;
          vec3 ocean = vec3(.025,.18,.35);
          vec3 ground = vec3(.12,.38,.16);
          vec3 cloud = vec3(.77,.88,.92);
          vec3 col = mix(ocean, ground, smoothstep(.72,.9,land+bands));
          col = mix(col, cloud, smoothstep(1.08,1.22,land + noise(vPos*2.)));
          float lit = max(dot(n, lightDir), 0.);
          float rim = pow(1.-max(dot(n,vec3(0,0,1)),0.),4.);
          col *= .10 + lit*.98;
          col += vec3(.08,.28,.52)*rim*.8;
          gl_FragColor = vec4(col,1.);
        }
      `,
    }),
    false
  );
  earth.position.set(-17, 17, -35);
  const glow = mesh(
    new THREE.SphereGeometry(2.68, 48, 24),
    new THREE.MeshBasicMaterial({
      color: 0x4ea5ff,
      transparent: true,
      opacity: 0.10,
      side: THREE.BackSide,
    }),
    false
  );
  earth.add(glow);
  scene.add(earth);
  return earth;
}

function createMoon() {
  const groundGeo = new THREE.PlaneGeometry(150, 150, 80, 80);
  const p = groundGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const dist = Math.hypot(x, y);
    const height =
      Math.sin(x * 0.18) * 0.18 +
      Math.cos(y * 0.23) * 0.12 +
      Math.sin((x + y) * 0.11) * 0.16 +
      Math.max(0, dist - 12) * 0.012;
    p.setZ(i, height);
  }
  groundGeo.computeVertexNormals();
  const ground = mesh(groundGeo, mats.moon);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.3;
  scene.add(ground);

  const craterData = [
    [-10, -7, 3.1, 0.35], [8, -9, 2.2, 0.25], [13, 3, 4.2, 0.38],
    [-17, 8, 4.8, 0.5], [4, 13, 2.8, 0.28], [-4, -16, 5.4, 0.42],
    [23, -4, 6.1, 0.55], [-25, -14, 7.2, 0.7],
  ];
  craterData.forEach(([x, z, r, depth]) => {
    const bowl = mesh(
      new THREE.CircleGeometry(r, 48),
      new THREE.MeshStandardMaterial({ color: 0x4b5054, roughness: 1 }),
      false
    );
    bowl.rotation.x = -Math.PI / 2;
    bowl.position.set(x, -0.14 - depth * 0.2, z);
    scene.add(bowl);
    const rim = mesh(new THREE.TorusGeometry(r, 0.12 + depth * 0.12, 8, 48), mats.moonDark, false);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(x, -0.03, z);
    rim.scale.y = 0.3;
    scene.add(rim);
  });

  for (let i = 0; i < 36; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 9 + Math.random() * 34;
    const rock = mesh(
      new THREE.DodecahedronGeometry(0.12 + Math.random() * 0.28, 0),
      Math.random() > 0.5 ? mats.moon : mats.moonDark
    );
    rock.scale.set(1, 0.5 + Math.random(), 0.7);
    rock.position.set(Math.cos(a) * r, -0.05, Math.sin(a) * r);
    rock.rotation.set(Math.random(), Math.random(), Math.random());
    scene.add(rock);
  }
}

function createTrampoline() {
  const group = new THREE.Group();
  const radius = 3.05;
  const topY = 0.82;

  const rim = mesh(new THREE.TorusGeometry(radius, 0.13, 12, 72), mats.acid);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = topY;
  group.add(rim);

  const underRim = mesh(new THREE.TorusGeometry(radius + 0.1, 0.15, 12, 72), mats.dark);
  underRim.rotation.x = Math.PI / 2;
  underRim.position.y = topY - 0.16;
  group.add(underRim);

  const matGeo = new THREE.CircleGeometry(radius - 0.17, 72, 8);
  matGeo.rotateX(-Math.PI / 2);
  const matMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x14191d,
    roughness: 0.72,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  const mat = mesh(matGeo, matMaterial);
  mat.position.y = topY - 0.02;
  group.add(mat);

  const rings = [];
  [0.72, 1.42, 2.18].forEach((r, i) => {
    const ring = mesh(
      new THREE.TorusGeometry(r, i === 2 ? 0.028 : 0.018, 6, 60),
      new THREE.MeshBasicMaterial({ color: i === 2 ? 0xd9ff3f : 0x657068, transparent: true, opacity: 0.58 }),
      false
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = topY + 0.012;
    rings.push(ring);
    group.add(ring);
  });

  const legGeo = new THREE.CylinderGeometry(0.1, 0.13, 1.1, 10);
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const x = Math.cos(angle) * 2.82;
    const z = Math.sin(angle) * 2.82;
    const leg = mesh(legGeo, mats.dark);
    leg.position.set(x, 0.28, z);
    leg.rotation.z = Math.cos(angle) * 0.14;
    leg.rotation.x = -Math.sin(angle) * 0.14;
    group.add(leg);

    const foot = mesh(new THREE.BoxGeometry(0.48, 0.09, 0.18), mats.dark);
    foot.position.set(x * 1.03, -0.24, z * 1.03);
    foot.rotation.y = -angle;
    group.add(foot);
  }
  scene.add(group);
  return { group, mat, rings, topY };
}

function limbSegment(length, radius, material) {
  const segment = mesh(new THREE.CapsuleGeometry(radius, length - radius * 2, 8, 12), material);
  segment.position.y = -length / 2;
  return segment;
}

function createArm(side, rig) {
  const shoulder = new THREE.Group();
  shoulder.position.set(0.64 * side, 1.02, 0);
  rig.add(shoulder);
  const upper = limbSegment(0.75, 0.15, mats.white);
  shoulder.add(upper);

  const elbow = new THREE.Group();
  elbow.position.y = -0.72;
  shoulder.add(elbow);
  elbow.add(limbSegment(0.69, 0.13, mats.white));

  const hand = mesh(new THREE.SphereGeometry(0.16, 14, 10), mats.dark);
  hand.scale.set(0.8, 1.15, 0.7);
  hand.position.y = -0.69;
  elbow.add(hand);
  return { shoulder, elbow };
}

function createLeg(side, rig) {
  const hip = new THREE.Group();
  hip.position.set(0.3 * side, -0.1, 0);
  rig.add(hip);
  hip.add(limbSegment(0.86, 0.22, mats.white));

  const knee = new THREE.Group();
  knee.position.y = -0.82;
  hip.add(knee);
  knee.add(limbSegment(0.82, 0.18, mats.white));

  const boot = mesh(new THREE.CapsuleGeometry(0.18, 0.28, 8, 12), mats.dark);
  boot.rotation.x = Math.PI / 2;
  boot.position.set(0, -0.78, 0.13);
  knee.add(boot);
  return { hip, knee };
}

function createPlayer() {
  const root = new THREE.Group();
  const orientation = new THREE.Group();
  const rig = new THREE.Group();
  root.add(orientation);
  orientation.add(rig);

  const hips = mesh(new THREE.CapsuleGeometry(0.4, 0.22, 10, 16), mats.dark);
  hips.rotation.z = Math.PI / 2;
  hips.position.y = 0.06;
  rig.add(hips);

  const torso = mesh(new THREE.CapsuleGeometry(0.48, 0.52, 12, 18), mats.white);
  torso.position.y = 0.68;
  torso.scale.set(1.06, 1, 0.72);
  rig.add(torso);

  const chestStripe = mesh(new THREE.BoxGeometry(0.83, 0.13, 0.08), mats.acid);
  chestStripe.position.set(0, 0.82, 0.42);
  rig.add(chestStripe);

  const pack = mesh(new THREE.BoxGeometry(0.72, 0.78, 0.32), mats.dark);
  pack.position.set(0, 0.72, -0.48);
  pack.rotation.x = -0.05;
  rig.add(pack);

  const neck = mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.2, 14), mats.dark);
  neck.position.y = 1.35;
  rig.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.y = 1.65;
  rig.add(headPivot);
  const helmet = mesh(new THREE.SphereGeometry(0.47, 24, 18), mats.white);
  helmet.scale.set(1, 1.06, 0.95);
  headPivot.add(helmet);
  const visor = mesh(new THREE.SphereGeometry(0.395, 24, 16, -1.0, 2.0, 0.42, 1.55), mats.visor);
  visor.position.set(0, 0.04, 0.19);
  visor.rotation.x = -0.08;
  headPivot.add(visor);
  const helmetStripe = mesh(new THREE.BoxGeometry(0.1, 0.55, 0.05), mats.acid);
  helmetStripe.position.set(0, 0.16, -0.43);
  headPivot.add(helmetStripe);

  const leftArm = createArm(-1, rig);
  const rightArm = createArm(1, rig);
  const leftLeg = createLeg(-1, rig);
  const rightLeg = createLeg(1, rig);

  root.position.y = state.y;
  root.rotation.y = -0.23;
  scene.add(root);

  root.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  return { root, orientation, rig, headPivot, leftArm, rightArm, leftLeg, rightLeg };
}

function createDust() {
  const count = 70;
  const positions = new Float32Array(count * 3);
  const speeds = [];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 2.6 + Math.random() * 3;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = Math.random() * 0.6;
    positions[i * 3 + 2] = Math.sin(a) * r;
    speeds.push(0.04 + Math.random() * 0.1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const dust = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xc8d0cc,
    size: 0.035,
    transparent: true,
    opacity: 0.38,
  }));
  scene.add(dust);
  return { dust, speeds };
}

const stars = createStars();
const earth = createEarth();
createMoon();
const trampoline = createTrampoline();
const player = createPlayer();
const lunarDust = createDust();

const hemi = new THREE.HemisphereLight(0x9bb9dd, 0x1c2021, 1.25);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xf7f5e8, 4.5);
sun.position.set(-12, 18, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 50;
sun.shadow.camera.left = -13;
sun.shadow.camera.right = 13;
sun.shadow.camera.top = 18;
sun.shadow.camera.bottom = -9;
sun.shadow.bias = -0.0002;
scene.add(sun);
const rimLight = new THREE.PointLight(0xd9ff3f, 18, 12, 2);
rimLight.position.set(-4, 4, -2);
scene.add(rimLight);

let audioCtx;
function initAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === "suspended") audioCtx.resume();
}

function tone(frequency, duration, type = "sine", volume = 0.05, delay = 0) {
  if (state.muted || !audioCtx) return;
  const start = audioCtx.currentTime + delay;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.03);
}

function soundBounce(good = true) {
  if (good) {
    tone(90, 0.32, "sine", 0.09);
    tone(180, 0.16, "triangle", 0.035, 0.03);
  } else {
    tone(72, 0.38, "sawtooth", 0.055);
    tone(48, 0.42, "square", 0.03, 0.04);
  }
}

function soundTrick() {
  tone(360, 0.09, "triangle", 0.025);
  tone(520, 0.08, "triangle", 0.02, 0.07);
}

function soundLand() {
  tone(420, 0.1, "triangle", 0.035);
  tone(660, 0.14, "sine", 0.03, 0.08);
  tone(920, 0.18, "sine", 0.018, 0.16);
}

function formatScore(value) {
  return Math.round(value).toString().padStart(6, "0");
}

function toast(title, sub, fail = false) {
  const el = document.createElement("div");
  el.className = `toast${fail ? " fail" : ""}`;
  el.innerHTML = `<strong>${title}</strong><span>${sub}</span>`;
  ui.toasts.replaceChildren(el);
  setTimeout(() => el.remove(), 1500);
}

function cardFor(key) {
  return document.querySelector(`.trick-card[data-key="${key}"]`);
}

function updateUnlocks(announce = true) {
  let count = 0;
  Object.entries(trickDefs).forEach(([key, trick]) => {
    const card = cardFor(key);
    const wasLocked = card.classList.contains("locked");
    const unlocked = state.score >= trick.unlock;
    if (unlocked) {
      count += 1;
      card.classList.remove("locked");
      card.classList.add("ready");
      if (wasLocked && announce) {
        card.classList.add("unlocking");
        setTimeout(() => card.classList.remove("unlocking"), 900);
        card.querySelector("small").textContent = `+${trick.points}`;
        card.querySelector("i").className = "";
        toast("TRICK UNLOCKED", `${trick.name} // ${key.toUpperCase()} KEY`);
        tone(530, 0.2, "triangle", 0.04);
        tone(790, 0.25, "triangle", 0.04, 0.12);
      }
    }
  });
  state.highestUnlocked = count;
  ui.unlockCount.textContent = `${count} / 5 ONLINE`;
}

function resetPose() {
  const { leftArm, rightArm, leftLeg, rightLeg, headPivot, rig } = player;
  rig.position.set(0, 0, 0);
  rig.rotation.set(0, 0, 0);
  leftArm.shoulder.rotation.set(0, 0, 0.13);
  rightArm.shoulder.rotation.set(0, 0, -0.13);
  leftArm.elbow.rotation.set(0, 0, 0.04);
  rightArm.elbow.rotation.set(0, 0, -0.04);
  leftLeg.hip.rotation.set(0, 0, 0.02);
  rightLeg.hip.rotation.set(0, 0, -0.02);
  leftLeg.knee.rotation.set(0, 0, 0);
  rightLeg.knee.rotation.set(0, 0, 0);
  headPivot.rotation.set(0, 0, 0);
}

function setTrickPose(pose, p) {
  const { leftArm, rightArm, leftLeg, rightLeg, headPivot, rig } = player;
  const inOut = Math.sin(Math.min(1, p) * Math.PI);
  if (pose === "tuck") {
    leftLeg.hip.rotation.x = rightLeg.hip.rotation.x = -2.0 * inOut;
    leftLeg.knee.rotation.x = rightLeg.knee.rotation.x = 2.35 * inOut;
    leftArm.shoulder.rotation.x = rightArm.shoulder.rotation.x = -1.25 * inOut;
    leftArm.shoulder.rotation.z = 0.42 * inOut;
    rightArm.shoulder.rotation.z = -0.42 * inOut;
    leftArm.elbow.rotation.x = rightArm.elbow.rotation.x = -1.5 * inOut;
    headPivot.rotation.x = -0.35 * inOut;
  } else if (pose === "layout") {
    leftArm.shoulder.rotation.z = 2.78 * inOut;
    rightArm.shoulder.rotation.z = -2.78 * inOut;
    leftLeg.hip.rotation.x = rightLeg.hip.rotation.x = 0.25 * inOut;
    rig.rotation.z = Math.sin(p * Math.PI * 2) * 0.08;
  } else if (pose === "twist") {
    leftArm.shoulder.rotation.x = -1.38 * inOut;
    rightArm.shoulder.rotation.x = -1.38 * inOut;
    leftArm.elbow.rotation.z = -1.65 * inOut;
    rightArm.elbow.rotation.z = 1.65 * inOut;
    leftLeg.hip.rotation.z = 0.12 * inOut;
    rightLeg.hip.rotation.z = -0.12 * inOut;
    headPivot.rotation.y = 0.48 * Math.sin(p * Math.PI * 2);
  } else if (pose === "pike") {
    leftLeg.hip.rotation.x = rightLeg.hip.rotation.x = -1.85 * inOut;
    leftLeg.knee.rotation.x = rightLeg.knee.rotation.x = 0.12 * inOut;
    leftArm.shoulder.rotation.x = rightArm.shoulder.rotation.x = -1.55 * inOut;
    leftArm.elbow.rotation.x = rightArm.elbow.rotation.x = -0.45 * inOut;
    headPivot.rotation.x = -0.25 * inOut;
  } else if (pose === "moonwalk") {
    leftArm.shoulder.rotation.z = 2.55 * inOut;
    rightArm.shoulder.rotation.z = -2.55 * inOut;
    leftLeg.hip.rotation.x = Math.sin(p * Math.PI * 4) * 0.75 * inOut;
    rightLeg.hip.rotation.x = -Math.sin(p * Math.PI * 4) * 0.75 * inOut;
    leftLeg.knee.rotation.x = Math.max(0, Math.sin(p * Math.PI * 4)) * 1.1 * inOut;
    rightLeg.knee.rotation.x = Math.max(0, -Math.sin(p * Math.PI * 4)) * 1.1 * inOut;
    headPivot.rotation.y = Math.sin(p * Math.PI * 4) * 0.3;
  }
}

function canUse(key) {
  return trickDefs[key] && state.score >= trickDefs[key].unlock;
}

function inputTrick(key) {
  if (!state.started || state.paused || state.crashed) return;
  const trick = trickDefs[key];
  if (!trick) return;
  if (!canUse(key)) {
    toast("SYSTEM LOCKED", `${trick.unlock.toLocaleString()} POINTS REQUIRED`, true);
    tone(85, 0.13, "square", 0.025);
    return;
  }
  if (state.y <= state.baseY + 0.28 && state.vy < 0) {
    toast("TOO LATE", "COMMIT EARLIER", true);
    return;
  }
  if (state.currentTrick) {
    const currentKey = state.currentTrick;
    const isCorkscrewInput =
      (flipKeys.has(currentKey) && key === "d") ||
      (currentKey === "d" && flipKeys.has(key));

    if (isCorkscrewInput) {
      coupleTwist(currentKey === "d" ? key : currentKey);
      return;
    }

    if (state.queue.length < 2 && !state.queue.includes(key)) {
      state.queue.push(key);
      cardFor(key).classList.add("active");
      cardFor(key).style.setProperty("--progress", "9%");
      ui.flightHint.textContent = `QUEUED: ${trick.name}`;
      tone(250 + state.queue.length * 90, 0.08, "triangle", 0.02);
    }
    return;
  }
  startTrick(key);
}

function coupleTwist(flipKey) {
  if (state.coupledTwist) return;

  const wasTwisting = state.currentTrick === "d";
  if (wasTwisting) {
    state.currentTrick = flipKey;
    cardFor(flipKey).classList.add("active");
  } else {
    cardFor("d").classList.add("active");
  }

  state.coupledTwist = true;
  state.trickElapsed = Math.min(state.trickElapsed, 0.1);
  ui.flightTitle.textContent = `${trickDefs[flipKey].name} + TWIST`;
  ui.flightHint.textContent = "CORKSCREW ROTATION LOCKED";
  ui.flightDot.style.background = "var(--acid)";
  toast("CORKSCREW!", `${trickDefs[flipKey].short} + 360 TWIST`);
  tone(470, 0.1, "triangle", 0.03);
  tone(710, 0.14, "triangle", 0.025, 0.08);
}

function startTrick(key) {
  state.currentTrick = key;
  state.trickElapsed = 0;
  state.coupledTwist = false;
  const trick = trickDefs[key];
  const card = cardFor(key);
  card.classList.add("active");
  ui.flightTitle.textContent = trick.name;
  ui.flightHint.textContent = state.vy > 0 ? "ROTATION COMMITTED" : "LANDING WINDOW CLOSING";
  ui.flightDot.style.background = state.vy > 0 ? "var(--acid)" : "#ff8a3d";
  soundTrick();
}

function finishTrick() {
  const key = state.currentTrick;
  const trick = trickDefs[key];
  const corkscrew = state.coupledTwist && flipKeys.has(key);
  const trickCount = corkscrew ? 2 : 1;
  const basePoints = trick.points + (corkscrew ? trickDefs.d.points : 0);
  const trickName = corkscrew ? `${trick.short} + TWIST` : trick.short;
  cardFor(key).classList.remove("active");
  cardFor(key).style.removeProperty("--progress");
  if (corkscrew) {
    cardFor("d").classList.remove("active");
    cardFor("d").style.removeProperty("--progress");
  }
  state.completedThisBounce += trickCount;
  state.combo += trickCount;
  state.multiplier = Math.min(3, 1 + Math.floor((state.combo - 1) / 2) * 0.25);
  const earned = Math.round(basePoints * state.multiplier * (1 + (state.completedThisBounce - trickCount) * 0.15));
  state.runScore += earned;
  ui.runScore.textContent = `+${state.runScore}`;
  ui.runLabel.textContent = `${state.completedThisBounce} TRICK${state.completedThisBounce === 1 ? "" : "S"} // UNBANKED`;
  ui.runPanel.classList.remove("hot");
  void ui.runPanel.offsetWidth;
  ui.runPanel.classList.add("hot");
  ui.multiplier.textContent = `×${state.multiplier.toFixed(2).replace(/0$/, "")}`;
  toast(trickName, `+${earned} // ${state.completedThisBounce} TRICK CHAIN`);
  tone(590 + state.completedThisBounce * 80, 0.11, "sine", 0.025);
  state.currentTrick = null;
  state.trickElapsed = 0;
  state.coupledTwist = false;
  player.orientation.rotation.set(0, 0, 0);

  if (state.queue.length) {
    const next = state.queue.shift();
    cardFor(next).classList.remove("active");
    setTimeout(() => {
      if (!state.crashed && state.started && state.y > state.baseY + 0.15) startTrick(next);
    }, 45);
  } else {
    ui.flightTitle.textContent = "TRICK COMPLETE";
    ui.flightHint.textContent = "PREPARE TO LAND";
    ui.flightDot.style.background = "var(--acid)";
  }
}

function land() {
  const failed = Boolean(state.currentTrick || state.queue.length);
  if (failed) {
    const trick = state.currentTrick ? trickDefs[state.currentTrick] : trickDefs[state.queue[0]];
    const failedName = state.coupledTwist ? `${trick?.name || "FLIP"} + TWIST` : trick?.name || "TRICK";
    state.crashed = true;
    state.crashElapsed = 0;
    state.crashSide = state.currentTrick === "s" ? -1 : 1;
    state.vy = 5.15;
    state.runScore = 0;
    state.completedThisBounce = 0;
    state.combo = 0;
    state.multiplier = 1;
    state.queue.length = 0;
    document.querySelectorAll(".trick-card").forEach((c) => {
      c.classList.remove("active");
      c.style.removeProperty("--progress");
    });
    toast("ROUGH LANDING", `${failedName} NOT COMPLETED`, true);
    ui.runScore.textContent = "+0";
    ui.runLabel.textContent = "RUN LOST // RECOVER";
    ui.multiplier.textContent = "×1.0";
    ui.flightTitle.textContent = "SUIT IMPACT";
    ui.flightHint.textContent = "BOUNCE HEIGHT REDUCED";
    ui.flightDot.style.background = "#ff4b3e";
    soundBounce(false);
    state.currentTrick = null;
    state.coupledTwist = false;
  } else {
    const hadTricks = state.runScore > 0;
    if (hadTricks) {
      const landingBonus = 100 * state.completedThisBounce;
      const bank = state.runScore + landingBonus;
      state.score += bank;
      state.best = Math.max(state.best, state.score);
      localStorage.setItem("lunar-launch-score", String(state.score));
      localStorage.setItem("lunar-launch-best", String(state.best));
      toast("STUCK IT!", `+${bank} BANKED // LANDING +${landingBonus}`);
      soundLand();
      updateUnlocks();
    } else {
      soundBounce(true);
    }
    const heightBoost = Math.min(1.4, state.completedThisBounce * 0.2);
    state.vy = 8.15 + heightBoost;
    state.runScore = 0;
    state.completedThisBounce = 0;
    ui.runScore.textContent = "+0";
    ui.runLabel.textContent = hadTricks ? "SCORE BANKED" : "READY";
    ui.flightTitle.textContent = hadTricks ? "CLEAN LANDING" : "AIRBORNE";
    ui.flightHint.textContent = "START EARLY · CHAIN SMART";
    ui.flightDot.style.background = "var(--acid)";
  }
  state.y = state.baseY;
  state.landFlash = 1;
}

function updatePhysics(dt) {
  if (!state.started || state.paused) return;
  state.vy += state.gravity * dt;
  state.y += state.vy * dt;
  state.peakY = Math.max(state.peakY, state.y);

  if (state.y <= state.baseY && state.vy < 0) {
    land();
    state.peakY = state.baseY;
  }

  if (state.crashed) {
    state.crashElapsed += dt;
    if (state.crashElapsed > 0.72) {
      state.crashed = false;
      player.orientation.rotation.set(0, 0, 0);
      ui.flightTitle.textContent = "RECOVERY COMPLETE";
      ui.flightHint.textContent = "BUILD YOUR HEIGHT BACK";
      ui.flightDot.style.background = "var(--acid)";
    }
  }

  if (state.currentTrick) {
    const trick = trickDefs[state.currentTrick];
    state.trickElapsed += dt;
    const activeDuration = state.coupledTwist ? Math.max(trick.duration, trickDefs.d.duration) + 0.08 : trick.duration;
    const progress = Math.min(1, state.trickElapsed / activeDuration);
    cardFor(state.currentTrick).style.setProperty("--progress", `${progress * 100}%`);
    if (state.coupledTwist) cardFor("d").style.setProperty("--progress", `${progress * 100}%`);
    if (trick.axis === "x") {
      player.orientation.rotation.x = trick.turns * Math.PI * 2 * easeInOut(progress);
      if (state.coupledTwist) {
        player.orientation.rotation.y = Math.PI * 2 * easeInOut(progress);
      }
    } else if (trick.axis === "y") {
      player.orientation.rotation.y = trick.turns * Math.PI * 2 * easeInOut(progress);
    } else {
      player.orientation.rotation.x = -Math.PI * 4 * easeInOut(progress);
      player.orientation.rotation.y = Math.PI * 2 * Math.sin(progress * Math.PI);
      player.orientation.rotation.z = Math.sin(progress * Math.PI * 2) * 0.25;
    }
    resetPose();
    setTrickPose(trick.pose, progress);
    if (state.coupledTwist) {
      const corkscrewPose = Math.sin(progress * Math.PI);
      player.headPivot.rotation.y = Math.sin(progress * Math.PI * 2) * 0.35;
      player.leftArm.elbow.rotation.z -= corkscrewPose * 0.7;
      player.rightArm.elbow.rotation.z += corkscrewPose * 0.7;
    }
    if (progress >= 1) finishTrick();
  } else if (!state.crashed) {
    resetPose();
    const airPhase = THREE.MathUtils.clamp((state.y - state.baseY) / 6.8, 0, 1);
    player.leftArm.shoulder.rotation.x = -0.32 * airPhase;
    player.rightArm.shoulder.rotation.x = -0.32 * airPhase;
    player.leftLeg.knee.rotation.x = 0.1 * airPhase;
    player.rightLeg.knee.rotation.x = 0.1 * airPhase;
    player.rig.position.y = Math.sin(state.time * 5) * 0.015;
  }
}

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function updatePlayer(dt) {
  player.root.position.y = state.y;
  if (state.crashed) {
    const target = state.crashSide * Math.PI / 2;
    const crashIn = Math.min(1, state.crashElapsed / 0.16);
    const recover = Math.max(0, (state.crashElapsed - 0.34) / 0.38);
    player.orientation.rotation.x = THREE.MathUtils.lerp(target * crashIn, 0, recover);
    resetPose();
    player.leftArm.shoulder.rotation.z = 1.3;
    player.rightArm.shoulder.rotation.z = -1.3;
    player.leftLeg.hip.rotation.x = 0.45;
    player.rightLeg.hip.rotation.x = -0.3;
  }
  state.landFlash = Math.max(0, state.landFlash - dt * 3.2);
  mats.acid.emissiveIntensity = 0.48 + state.landFlash * 1.8;
}

function updateWorld(dt) {
  stars.rotation.y += dt * 0.003;
  earth.rotation.y += dt * 0.012;
  trampoline.rings.forEach((ring, i) => {
    ring.material.opacity = 0.45 + Math.sin(state.time * 2 + i) * 0.12;
  });

  const distToMat = Math.abs(state.y - state.baseY);
  const compression = Math.max(0, 1 - distToMat / 0.48) * Math.min(1, Math.abs(state.vy) / 6);
  trampoline.mat.scale.setScalar(1 + compression * 0.025);
  trampoline.mat.position.y = trampoline.topY - 0.02 - compression * 0.18;

  const pos = lunarDust.dust.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let y = pos.getY(i) + lunarDust.speeds[i] * dt;
    if (y > 0.9) y = 0;
    pos.setY(i, y);
  }
  pos.needsUpdate = true;

  const targetLookY = THREE.MathUtils.clamp(4.1 + (state.y - state.baseY) * 0.26, 4.1, 5.8);
  const targetCamY = THREE.MathUtils.clamp(7.0 + (state.y - state.baseY) * 0.17, 7, 8.5);
  camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY, dt * 2.2);
  camera.lookAt(0, targetLookY, 0);
}

function updateUI() {
  const alt = Math.max(0, state.y - state.baseY);
  ui.altitude.textContent = alt.toFixed(1);
  ui.altFill.style.height = `${Math.min(100, (alt / 8) * 100)}%`;
  ui.score.textContent = formatScore(state.score);
  ui.best.textContent = formatScore(state.best);
}

function launch() {
  if (state.started) return;
  initAudio();
  state.started = true;
  state.vy = 8.25;
  state.y = state.baseY;
  ui.start.classList.add("hidden");
  ui.flightTitle.textContent = "LIFTOFF";
  ui.flightHint.textContent = "PRESS A OR S TO START A TRICK";
  tone(110, 0.35, "sine", 0.06);
  tone(440, 0.35, "triangle", 0.035, 0.16);
  setTimeout(() => toast("MISSION LIVE", "CHAIN TRICKS · STICK THE LANDING"), 450);
}

function togglePause(force) {
  if (!state.started) return;
  state.paused = typeof force === "boolean" ? force : !state.paused;
  ui.pause.classList.toggle("hidden", !state.paused);
  if (!state.paused) clock.getDelta();
}

function onKey(event) {
  const key = event.key.toLowerCase();
  if ([" ", "a", "s", "d", "f", "g", "p", "escape"].includes(key)) event.preventDefault();
  if (event.repeat) return;
  if ((key === " " || key === "enter") && !state.started) return launch();
  if (key === "p" || key === "escape") return togglePause();
  if (state.paused) return;
  inputTrick(key);
}

document.querySelector("#launchButton").addEventListener("click", launch);
document.querySelector("#resumeButton").addEventListener("click", () => togglePause(false));
document.addEventListener("keydown", onKey);
document.querySelectorAll(".trick-card").forEach((card) => {
  card.addEventListener("click", () => inputTrick(card.dataset.key));
});
ui.sound.addEventListener("click", () => {
  initAudio();
  state.muted = !state.muted;
  ui.sound.classList.toggle("muted", state.muted);
  if (!state.muted) tone(440, 0.1, "triangle", 0.03);
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

updateUnlocks(false);
updateUI();
ui.best.textContent = formatScore(state.best);

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.035);
  if (!state.paused) state.time += dt;
  updatePhysics(dt);
  updatePlayer(dt);
  updateWorld(dt);
  updateUI();
  renderer.render(scene, camera);
}

animate();
