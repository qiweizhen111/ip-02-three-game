/*
 * 作品名：潮汐拾光（Tide Collector）
 * 类型：Three.js 3D 小游戏，可完整玩一局（开始 / 计分 / 输赢 / 重开）
 * 代码分块：① 参数配置 ② 场景搭建 ③ 物体创建 ④ 游戏逻辑 ⑤ 输入与相机 ⑥ 主循环
 */

/* =========================================================
 * ① 参数配置：所有可调参数集中在此，方便修改
 * ========================================================= */
const CONFIG = {
  // 五色调色板（与作业一保持系列统一）
  colors: {
    deepSea:  0x0E1B2A, // 背景 / 海水
    teal:     0x2EC4B6, // 光珠 / 主强调
    mistBlue: 0x7A9BB0, // 岛屿结构 / 辅助
    coral:    0xFF6B5B, // 暗礁 / 警示
    ivory:    0xF2EDE4  // 玩家光球 / 高光
  },
  game: {
    roundSeconds: 60,    // 每局时长（秒）
    initialLives: 3,     // 初始生命
    collectScore: 10,    // 收集光珠得分
    hitPenalty: 20,      // 撞暗礁扣分
    invincibleSec: 1.2   // 受伤后无敌时间，避免连续扣血
  },
  world: {
    islandRadius: 13,    // 圆形岛屿半径
    waterSize: 90,       // 海面尺寸
    waterSegments: 32    // 海面网格细分（影响波动细腻度与性能）
  },
  player: {
    speed: 11,           // 移动速度（单位/秒）
    radius: 0.65,        // 碰撞半径
    boundary: 11.8       // 玩家可活动半径（略小于岛屿）
  },
  items: {
    orbCount: 9,         // 同时存在的光珠数量
    orbRadius: 0.55,     // 光珠碰撞半径
    reefCount: 5,        // 暗礁数量
    reefRadius: 0.9,     // 暗礁碰撞半径
    reefSpeed: 2.6       // 暗礁游荡速度
  },
  camera: {
    distance: 26,        // 初始相机距离
    minDistance: 14,
    maxDistance: 42,
    polarAngle: 0.92,    // 俯仰角（弧度）
    rotateSpeed: 0.006   // 拖拽旋转灵敏度
  }
};

/* =========================================================
 * ② 场景搭建：渲染器、场景、相机、光照、海面
 * ========================================================= */
const container = document.getElementById('scene-container');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(CONFIG.colors.deepSea);
scene.fog = new THREE.FogExp2(CONFIG.colors.deepSea, 0.018);

const camera = new THREE.PerspectiveCamera(
  55, window.innerWidth / window.innerHeight, 0.1, 200
);

// 光照：半球光 + 方向光（投影）+ 玩家点光源，层次分明
const hemisphereLight = new THREE.HemisphereLight(
  CONFIG.colors.ivory, CONFIG.colors.deepSea, 0.75
);
scene.add(hemisphereLight);

const directionalLight = new THREE.DirectionalLight(CONFIG.colors.ivory, 1.1);
directionalLight.position.set(18, 28, 12);
directionalLight.castShadow = true;
directionalLight.shadow.mapSize.set(1024, 1024);
directionalLight.shadow.camera.near = 1;
directionalLight.shadow.camera.far = 80;
directionalLight.shadow.camera.left = -20;
directionalLight.shadow.camera.right = 20;
directionalLight.shadow.camera.top = 20;
directionalLight.shadow.camera.bottom = -20;
scene.add(directionalLight);

const playerLight = new THREE.PointLight(CONFIG.colors.teal, 1.6, 14);
scene.add(playerLight);

// 海面：带顶点波动的半透明平面，营造潮汐氛围
const waterGeometry = new THREE.PlaneGeometry(
  CONFIG.world.waterSize, CONFIG.world.waterSize,
  CONFIG.world.waterSegments, CONFIG.world.waterSegments
);
waterGeometry.rotateX(-Math.PI / 2);
const waterMaterial = new THREE.MeshStandardMaterial({
  color: CONFIG.colors.deepSea,
  emissive: CONFIG.colors.teal,
  emissiveIntensity: 0.08,
  metalness: 0.35,
  roughness: 0.45,
  transparent: true,
  opacity: 0.92,
  flatShading: true
});
const water = new THREE.Mesh(waterGeometry, waterMaterial);
water.position.y = -0.65;
water.receiveShadow = true;
scene.add(water);

function animateWater(elapsed) {
  const positions = waterGeometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const px = positions.getX(i);
    const pz = positions.getZ(i);
    const wave = Math.sin(px * 0.28 + elapsed * 1.3) * 0.18
               + Math.cos(pz * 0.32 - elapsed * 1.0) * 0.16;
    positions.setY(i, wave);
  }
  positions.needsUpdate = true;
  waterGeometry.computeVertexNormals();
}

/* =========================================================
 * ③ 物体创建：岛屿、玩家光球、光珠、暗礁、装饰环
 * ========================================================= */

/** 创建圆形潮汐岛与同心装饰环 */
function createIsland() {
  const islandGroup = new THREE.Group();

  // 主岛体：圆柱 + 金属质感材质
  const baseGeometry = new THREE.CylinderGeometry(
    CONFIG.world.islandRadius, CONFIG.world.islandRadius + 1.2, 1.6, 64
  );
  const baseMaterial = new THREE.MeshStandardMaterial({
    color: CONFIG.colors.mistBlue,
    metalness: 0.45,
    roughness: 0.55
  });
  const base = new THREE.Mesh(baseGeometry, baseMaterial);
  base.position.y = -0.8;
  base.receiveShadow = true;
  islandGroup.add(base);

  // 岛面：略浅的圆盘，方便看清物体落点
  const topGeometry = new THREE.CylinderGeometry(
    CONFIG.world.islandRadius - 0.3, CONFIG.world.islandRadius - 0.3, 0.12, 64
  );
  const topMaterial = new THREE.MeshStandardMaterial({
    color: CONFIG.colors.deepSea,
    metalness: 0.3,
    roughness: 0.75
  });
  const top = new THREE.Mesh(topGeometry, topMaterial);
  top.position.y = 0.06;
  top.receiveShadow = true;
  islandGroup.add(top);

  // 同心装饰环：给岛面增加层次与"潮汐刻度"感
  [4, 8, 12].forEach((radius, index) => {
    const ringGeometry = new THREE.TorusGeometry(radius, 0.06, 8, 96);
    ringGeometry.rotateX(Math.PI / 2);
    const ringMaterial = new THREE.MeshStandardMaterial({
      color: CONFIG.colors.teal,
      emissive: CONFIG.colors.teal,
      emissiveIntensity: index === 1 ? 0.5 : 0.22,
      metalness: 0.6,
      roughness: 0.3
    });
    const ring = new THREE.Mesh(ringGeometry, ringMaterial);
    ring.position.y = 0.14;
    islandGroup.add(ring);
  });

  scene.add(islandGroup);
}
createIsland();

/** 创建玩家：发光球体 + 光环 + 地面投影圆 */
function createPlayer() {
  const group = new THREE.Group();

  const coreGeometry = new THREE.SphereGeometry(0.62, 32, 24);
  const coreMaterial = new THREE.MeshStandardMaterial({
    color: CONFIG.colors.ivory,
    emissive: CONFIG.colors.teal,
    emissiveIntensity: 0.65,
    metalness: 0.25,
    roughness: 0.2
  });
  const core = new THREE.Mesh(coreGeometry, coreMaterial);
  core.castShadow = true;
  group.add(core);

  const haloGeometry = new THREE.TorusGeometry(0.95, 0.05, 8, 48);
  haloGeometry.rotateX(Math.PI / 2);
  const haloMaterial = new THREE.MeshStandardMaterial({
    color: CONFIG.colors.teal,
    emissive: CONFIG.colors.teal,
    emissiveIntensity: 0.9
  });
  const halo = new THREE.Mesh(haloGeometry, haloMaterial);
  group.add(halo);

  group.position.set(0, 0.9, 0);
  scene.add(group);
  return { group, core, halo };
}
const player = createPlayer();

/** 生成单个可收集光珠：八面体 + 自发光 + 光晕环 */
function createOrb() {
  const group = new THREE.Group();
  const geometry = new THREE.OctahedronGeometry(0.48, 0);
  const material = new THREE.MeshStandardMaterial({
    color: CONFIG.colors.teal,
    emissive: CONFIG.colors.teal,
    emissiveIntensity: 0.7,
    metalness: 0.3,
    roughness: 0.25
  });
  const crystal = new THREE.Mesh(geometry, material);
  crystal.castShadow = true;
  group.add(crystal);

  const auraGeometry = new THREE.TorusGeometry(0.72, 0.03, 6, 32);
  auraGeometry.rotateX(Math.PI / 2);
  const auraMaterial = new THREE.MeshBasicMaterial({ color: CONFIG.colors.ivory });
  const aura = new THREE.Mesh(auraGeometry, auraMaterial);
  group.add(aura);

  group.position.set(0, 0.9, 0);
  scene.add(group);
  return { group, crystal, phase: Math.random() * Math.PI * 2 };
}

/** 生成单个赤色暗礁：十二面体 + 尖刺感，作为障碍 */
function createReef() {
  const group = new THREE.Group();
  const geometry = new THREE.DodecahedronGeometry(0.78, 0);
  const material = new THREE.MeshStandardMaterial({
    color: CONFIG.colors.coral,
    emissive: CONFIG.colors.coral,
    emissiveIntensity: 0.32,
    metalness: 0.4,
    roughness: 0.6,
    flatShading: true
  });
  const rock = new THREE.Mesh(geometry, material);
  rock.castShadow = true;
  group.add(rock);

  const ringGeometry = new THREE.TorusGeometry(1.05, 0.04, 6, 32);
  ringGeometry.rotateX(Math.PI / 2);
  const ringMaterial = new THREE.MeshBasicMaterial({
    color: CONFIG.colors.coral, transparent: true, opacity: 0.65
  });
  const ring = new THREE.Mesh(ringGeometry, ringMaterial);
  ring.position.y = -0.35;
  group.add(ring);

  group.position.set(0, 0.9, 0);
  scene.add(group);

  // 随机游荡方向与速度
  const angle = Math.random() * Math.PI * 2;
  return {
    group,
    rock,
    vx: Math.cos(angle) * CONFIG.items.reefSpeed,
    vz: Math.sin(angle) * CONFIG.items.reefSpeed
  };
}

const orbs = Array.from({ length: CONFIG.items.orbCount }, createOrb);
const reefs = Array.from({ length: CONFIG.items.reefCount }, createReef);

/** 在岛屿内随机取一个位置（避开玩家出生点附近） */
function randomIslandPosition(minDistFromCenter = 2.2) {
  const angle = Math.random() * Math.PI * 2;
  const radius = minDistFromCenter
    + Math.random() * (CONFIG.player.boundary - 1.5 - minDistFromCenter);
  return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
}

/** 重置所有光珠与暗礁的位置 */
function scatterItems() {
  orbs.forEach((orb) => {
    const pos = randomIslandPosition(2.4);
    orb.group.position.set(pos.x, 0.9, pos.z);
    orb.group.visible = true;
  });
  reefs.forEach((reef) => {
    const pos = randomIslandPosition(3.0);
    reef.group.position.set(pos.x, 0.9, pos.z);
    const angle = Math.random() * Math.PI * 2;
    reef.vx = Math.cos(angle) * CONFIG.items.reefSpeed;
    reef.vz = Math.sin(angle) * CONFIG.items.reefSpeed;
  });
}
scatterItems();

/* =========================================================
 * ④ 游戏逻辑：状态、计分、碰撞、胜负、重开
 * ========================================================= */
const ui = {
  hud: document.getElementById('hud'),
  tip: document.getElementById('controls-tip'),
  startScreen: document.getElementById('start-screen'),
  endScreen: document.getElementById('end-screen'),
  score: document.getElementById('score-value'),
  time: document.getElementById('time-value'),
  life: document.getElementById('life-value'),
  endTitle: document.getElementById('end-title'),
  endReason: document.getElementById('end-reason'),
  finalScore: document.getElementById('final-score-value')
};

const game = {
  state: 'menu',       // menu | playing | ended
  score: 0,
  lives: CONFIG.game.initialLives,
  timeLeft: CONFIG.game.roundSeconds,
  invincible: 0
};

function updateHUD() {
  ui.score.textContent = game.score;
  ui.time.textContent = Math.ceil(game.timeLeft) + 's';
  ui.life.textContent = '♥ '.repeat(game.lives).trim() || '—';
}

function startGame() {
  game.state = 'playing';
  game.score = 0;
  game.lives = CONFIG.game.initialLives;
  game.timeLeft = CONFIG.game.roundSeconds;
  game.invincible = 0;
  player.group.position.set(0, 0.9, 0);
  scatterItems();
  updateHUD();
  ui.startScreen.classList.add('hidden');
  ui.endScreen.classList.add('hidden');
  ui.hud.classList.remove('hidden');
  ui.tip.classList.remove('hidden');
}

function endGame(reason) {
  game.state = 'ended';
  ui.hud.classList.add('hidden');
  ui.tip.classList.add('hidden');
  ui.endReason.textContent = reason;
  ui.finalScore.textContent = game.score;
  ui.endTitle.textContent = game.score >= 120 ? '潮汐大师！' : '本局结束';
  ui.endScreen.classList.remove('hidden');
}

/** 限制玩家在圆形岛屿范围内活动 */
function clampToIsland(object) {
  const dist = Math.hypot(object.position.x, object.position.z);
  if (dist > CONFIG.player.boundary) {
    const scale = CONFIG.player.boundary / dist;
    object.position.x *= scale;
    object.position.z *= scale;
  }
}

/** 检测两个物体在水平面的距离是否小于碰撞半径之和 */
function isColliding(posA, radiusA, posB, radiusB) {
  const dx = posA.x - posB.x;
  const dz = posA.z - posB.z;
  return Math.hypot(dx, dz) < radiusA + radiusB;
}

function updateGameLogic(delta) {
  if (game.state !== 'playing') return;

  // 倒计时
  game.timeLeft -= delta;
  if (game.invincible > 0) game.invincible -= delta;
  if (game.timeLeft <= 0) {
    game.timeLeft = 0;
    updateHUD();
    endGame('时间到！本局共收集潮汐之光，得分为上方结果。');
    return;
  }

  // 键盘控制玩家移动
  let moveX = 0, moveZ = 0;
  if (keys['KeyW'] || keys['ArrowUp'])    moveZ -= 1;
  if (keys['KeyS'] || keys['ArrowDown'])  moveZ += 1;
  if (keys['KeyA'] || keys['ArrowLeft'])  moveX -= 1;
  if (keys['KeyD'] || keys['ArrowRight']) moveX += 1;
  const length = Math.hypot(moveX, moveZ);
  if (length > 0) {
    player.group.position.x += (moveX / length) * CONFIG.player.speed * delta;
    player.group.position.z += (moveZ / length) * CONFIG.player.speed * delta;
    clampToIsland(player.group.position);
  }

  // 玩家光环缓慢旋转，点光源跟随
  player.halo.rotation.z += delta * 1.5;
  playerLight.position.copy(player.group.position).add(new THREE.Vector3(0, 1.5, 0));

  // 无敌闪烁反馈
  player.core.visible = game.invincible <= 0 || Math.floor(game.invincible * 12) % 2 === 0;

  // 光珠自转、浮动与收集判定
  for (const orb of orbs) {
    orb.crystal.rotation.y += delta * 1.6;
    orb.crystal.rotation.x += delta * 0.8;
    orb.group.position.y = 0.9 + Math.sin(elapsedTime * 2 + orb.phase) * 0.18;
    if (isColliding(player.group.position, CONFIG.player.radius,
                    orb.group.position, CONFIG.items.orbRadius)) {
      game.score += CONFIG.game.collectScore;
      const pos = randomIslandPosition(2.4);
      orb.group.position.set(pos.x, 0.9, pos.z);
    }
  }

  // 暗礁游荡、反弹与碰撞判定
  for (const reef of reefs) {
    reef.rock.rotation.x += delta * 0.9;
    reef.rock.rotation.y += delta * 1.2;
    reef.group.position.x += reef.vx * delta;
    reef.group.position.z += reef.vz * delta;
    // 撞到岛边界则反弹
    const dist = Math.hypot(reef.group.position.x, reef.group.position.z);
    if (dist > CONFIG.player.boundary) {
      const nx = reef.group.position.x / dist;
      const nz = reef.group.position.z / dist;
      const dot = reef.vx * nx + reef.vz * nz;
      reef.vx -= 2 * dot * nx;
      reef.vz -= 2 * dot * nz;
      reef.group.position.x = nx * CONFIG.player.boundary;
      reef.group.position.z = nz * CONFIG.player.boundary;
    }
    if (game.invincible <= 0 &&
        isColliding(player.group.position, CONFIG.player.radius,
                    reef.group.position, CONFIG.items.reefRadius)) {
      game.score = Math.max(0, game.score - CONFIG.game.hitPenalty);
      game.lives -= 1;
      game.invincible = CONFIG.game.invincibleSec;
      if (game.lives <= 0) {
        updateHUD();
        endGame('生命耗尽，被赤色暗礁击溃了。再来一局试试！');
        return;
      }
    }
  }

  updateHUD();
}

/* =========================================================
 * ⑤ 输入与相机：键盘移动、鼠标拖拽旋转、滚轮缩放
 * ========================================================= */
const keys = {};
window.addEventListener('keydown', (e) => { keys[e.code] = true; });
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

// 轨道相机参数（围绕岛屿中心旋转）
const orbit = {
  azimuth: Math.PI * 0.25,
  polar: CONFIG.camera.polarAngle,
  distance: CONFIG.camera.distance,
  dragging: false,
  lastX: 0,
  lastY: 0
};

function updateCamera() {
  const sinP = Math.sin(orbit.polar);
  camera.position.set(
    orbit.distance * sinP * Math.sin(orbit.azimuth),
    orbit.distance * Math.cos(orbit.polar),
    orbit.distance * sinP * Math.cos(orbit.azimuth)
  );
  camera.lookAt(0, 0, 0);
}
updateCamera();

renderer.domElement.addEventListener('pointerdown', (e) => {
  orbit.dragging = true;
  orbit.lastX = e.clientX;
  orbit.lastY = e.clientY;
});
window.addEventListener('pointerup', () => { orbit.dragging = false; });
window.addEventListener('pointermove', (e) => {
  if (!orbit.dragging) return;
  orbit.azimuth -= (e.clientX - orbit.lastX) * CONFIG.camera.rotateSpeed;
  orbit.polar = Math.max(0.35, Math.min(1.35,
    orbit.polar - (e.clientY - orbit.lastY) * CONFIG.camera.rotateSpeed));
  orbit.lastX = e.clientX;
  orbit.lastY = e.clientY;
  updateCamera();
});
renderer.domElement.addEventListener('wheel', (e) => {
  e.preventDefault();
  orbit.distance = Math.max(CONFIG.camera.minDistance,
    Math.min(CONFIG.camera.maxDistance, orbit.distance + e.deltaY * 0.02));
  updateCamera();
}, { passive: false });

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

document.getElementById('start-btn').addEventListener('click', startGame);
document.getElementById('restart-btn').addEventListener('click', startGame);

/* =========================================================
 * ⑥ 主循环：requestAnimationFrame 驱动，稳定 60fps
 * ========================================================= */
const clock = new THREE.Clock();
let elapsedTime = 0;

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05); // 限制单帧步长，防止切后台后跳变
  elapsedTime += delta;

  animateWater(elapsedTime);
  updateGameLogic(delta);

  // 菜单/结束状态下也让场景缓慢自转，保持画面活力
  if (game.state !== 'playing') {
    orbit.azimuth += delta * 0.12;
    updateCamera();
  }

  renderer.render(scene, camera);
}
animate();
