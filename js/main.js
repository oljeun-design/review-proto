// I'llsle 재심사 프로토타입 v1 — 폰 AR 가이드형 체험 (카메라 + 자이로 3DoF)
import * as THREE from 'three';
import { Look } from './look.js?v=13';
import { NaruVideo, VideoButterfly, CATEGORY_NAME, CATS, Trail, Reticle, makeLaptopDesk } from './scene.js?v=13';
import { ui } from './ui.js?v=13';
import { Wave, PeerOn, PeerGaze, Fx, Panel, PANEL, GAZE_T, waveArrival, NEAR_D } from './stayon.js?v=13';

const VERSION = 'v13';
const DEG = Math.PI / 180;
const Q = new URLSearchParams(location.search);
const CFG = {
  deskH: +Q.get('h') || 0.35,          // 눈(폰)~책상 면 높이 가정 (m)
  camFovLong: +Q.get('fov') || 65,     // 폰 후면 카메라 긴 변 화각 (도)
  forceMode: Q.get('mode'),            // 'phone' | 'laptop'
  debug: Q.has('debug'),
  flyYaw: 25 * DEG,                    // 내 나비: 정면 기준 왼쪽 25°
  flyPitch: 30 * DEG,                  //          위 30°
  flyDist: 0.9,
  gazeTime: 1.0,                       // 바라보기 선택 시간 (초)
};

// ── 렌더러 · 장면 ──
const canvas = document.getElementById('gl');
const video = document.getElementById('cam');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.02, 30);
camera.position.set(0, 0, 0);

const look = new Look(document.getElementById('touch'), camera);
// 나루·내 나비: 블렌더 확정본 렌더 영상 (맥 illside_comp/proto_web/ 의 스크립트로 렌더)
const naru = new NaruVideo({
  idle: 'assets/naru_idle_1.0.mp4',   // 비활성: 잔불 + 반짝임
  open: 'assets/naru_open_1.0.mp4',   // 활성화되는 과정
  loop: 'assets/naru_loop_1.1.mp4',   // 활성: 나루대 · 스노우볼 4 · 나비 파티클 (잔불은 뺌)
  ball: 'assets/naru_ball_1.1.mp4',   // 잔불만 — 활성 상태에서 따로 움직임
  inner: Object.fromEntries(CATS.map((k) => [k, `assets/naru_in_${k}_1.1.mp4`])),   // 스노우볼 안이 보이는 렌더
});
const fly = new VideoButterfly('assets/bf_loop_1.1.mp4');
const trail = new Trail(scene);
const reticle = new Reticle();
scene.add(naru.group, fly.group, reticle.group);
// ── Stay On: 타인 On (G1 3.0 렌더 — 심지 = 카테고리 색. 같은 카테고리(집중하기)는 가깝고 또렷, 다른 카테고리는 멀고 옅게)
const wave = new Wave(); scene.add(wave.mesh);
const PEERS_DEF = [   // 사방에(12/07 요청). yaw +: 왼쪽, 정면 = 나루를 놓은 방향, 내 On 자리(25°·30°)는 피함
  // 같은 카테고리(집중하기, 라벤더 심지) — 다른 On보다 가깝고 또렷, 그래도 멀리 작게(v13: 바라보면 다가오며 커지는 차이가 보이게)
  { src: 'assets/peer_idle_focus_1.0.mp4', cat: 'focus', yaw: -24, pitch: 4, dist: 2.6, phase: 0.0 },
  { src: 'assets/peer_idle_focusB_1.0.mp4', cat: 'focus', yaw: 6, pitch: 8, dist: 2.3, phase: 1.7 },
  { src: 'assets/peer_idle_focus_1.0.mp4', cat: 'focus', yaw: 50, pitch: 3, dist: 3.0, phase: 3.1 },
  { src: 'assets/peer_idle_focusB_1.0.mp4', cat: 'focus', yaw: 105, pitch: 6, dist: 2.8, phase: 0.9 },
  { src: 'assets/peer_idle_focus_1.0.mp4', cat: 'focus', yaw: -78, pitch: 9, dist: 2.9, phase: 2.6 },
  { src: 'assets/peer_idle_focusB_1.0.mp4', cat: 'focus', yaw: 165, pitch: 4, dist: 3.2, phase: 4.0 },
  { src: 'assets/peer_idle_focus_1.0.mp4', cat: 'focus', yaw: -140, pitch: 6, dist: 2.7, phase: 5.2 },
  // 다른 카테고리 · 카테고리 없음 — 더 멀고 옅게
  { src: 'assets/peer_idle_none_1.0.mp4', cat: 'none', yaw: -52, pitch: 13, dist: 4.4, dim: 0.7, phase: 4.4 },
  { src: 'assets/peer_idle_breath_1.0.mp4', cat: 'breath', yaw: 75, pitch: 14, dist: 4.8, dim: 0.6, phase: 2.2 },
  { src: 'assets/peer_idle_none_1.0.mp4', cat: 'none', yaw: 135, pitch: 12, dist: 4.6, dim: 0.7, phase: 1.1 },
  { src: 'assets/peer_idle_breath_1.0.mp4', cat: 'breath', yaw: -112, pitch: 15, dist: 5.0, dim: 0.6, phase: 3.7 },
  { src: 'assets/peer_idle_none_1.0.mp4', cat: 'none', yaw: -175, pitch: 11, dist: 4.7, dim: 0.65, phase: 0.4 },
];
const peers = PEERS_DEF.map((d) => new PeerOn(d.src, { pos: new THREE.Vector3(), cat: d.cat, dim: d.dim || 1, phase: d.phase }));
peers.forEach((p) => scene.add(p.group));
const peerGaze = new PeerGaze('assets/peer_gaze_1.0.mp4', 'assets/peer_lock_1.0.mp4');
scene.add(peerGaze.group);
const fx = new Fx(document.getElementById('fx'));
const panel = new Panel(document.getElementById('panel'));
const lapseEl = document.getElementById('lapse');
naru.group.visible = false;
reticle.group.visible = false;

let mode = 'phone';
let camActive = false;

// ── 화각: 카메라 영상(object-fit: cover)과 3D가 같은 크기로 보이게 ──
function updateFov() {
  const W = window.innerWidth, H = window.innerHeight, aspect = W / H;
  camera.aspect = aspect;
  let vfov;
  if (camActive && video.videoWidth) {
    const va = video.videoWidth / video.videoHeight;
    const t = Math.tan((CFG.camFovLong * DEG) / 2);
    const tw = va >= 1 ? t : t * va;      // 영상 가로 반각 tan
    const th = va >= 1 ? t / va : t;      // 영상 세로 반각 tan
    vfov = 2 * Math.atan(aspect > va ? tw / aspect : th);
  } else {
    vfov = (aspect < 1 ? 62 : 50) * DEG;
  }
  camera.fov = vfov / DEG;
  camera.updateProjectionMatrix();
  renderer.setSize(W, H, false);
}
window.addEventListener('resize', updateFov);
video.addEventListener('loadedmetadata', updateFov);
updateFov();

async function startCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    video.srcObject = stream;
    await video.play().catch(() => {});
    return true;
  } catch (e) {
    return false;
  }
}

// ── 공간 계산 ──
const _f = new THREE.Vector3();
function camForward(out = _f) { return out.set(0, 0, -1).applyQuaternion(camera.quaternion); }
function yawOf(v) { return Math.atan2(-v.x, -v.z); }
function dirFrom(yaw, pitch, out = new THREE.Vector3()) {
  return out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
}
// 화면 중앙이 책상 면(수평, 눈 아래 deskH)과 만나는 점
const aim = { pos: new THREE.Vector3(), ok: false, tooFlat: false };
function updateAim() {
  const f = camForward();
  const down = Math.asin(THREE.MathUtils.clamp(-f.y, -1, 1));
  const minDown = Math.atan2(CFG.deskH, 1.2);       // 1.2m 보다 멀면 제한
  aim.tooFlat = down < minDown;
  const d = THREE.MathUtils.clamp(CFG.deskH / Math.tan(Math.max(down, minDown)), 0.18, 1.2);
  const yaw = yawOf(f);
  aim.pos.set(-Math.sin(yaw) * d, -CFG.deskH, -Math.cos(yaw) * d);
  aim.ok = true;
}

// ── 상태 ──
const S = {
  stage: 'start',
  placed: false,
  baseYaw: 0,
  naruScale: 1,
  pinchFrom: 1,
  aligning: false,
  ignite: null,      // { t, from, to, c1, c2 }
  flyArrived: false,
  gaze: { key: null, t: 0 },
  t: 0,
  stageT: 0,        // 단계 들어온 뒤 시간 (안내 읽을 틈)
  palmT: 0, flyPulse: -1, pg: null,
};

const HINTS = {
  place: {
    main: '책상 위 빈 곳 한 점을 화면 가운데에 맞춰 주세요',
    sub: '글래스에서는 책상 면을 알아서 찾아요 · 여기선 맞춘 뒤 화면을 탭',
    tip: '두 손가락으로 벌리거나 모으면 크기 조절',
  },
  realign: {
    main: '나루 자리를 다시 화면 가운데에 맞추고 탭하세요',
    sub: '글래스에서는 공간에 고정돼요 · 여기선 화면이 틀어지면 이렇게 다시 맞춰요',
    tip: '두 손가락으로 크기 조절',
  },
  glow: {
    main: '잔불 — 근처에서 지금 무언가를 하는 사람들의 온기예요',
    sub: '글래스에서는 바라보면 · 여기선 잔불을 화면 가운데에 1초',
  },
  opening: {
    main: '나루가 열려요',
    sub: '사람들이 지금 하고 있는 일들이 떠올라요',
  },
  tide: {
    main: '나루 — 지금 다른 혼자들이 하고 있는 일이에요',
    sub: "글래스에서는 바라보면 · 여기선 '집중하기'를 화면 가운데에 1초",
  },
  carry: {
    main: "잔불이 '집중하기'로 옮겨가요",
    sub: '고른 일에 잔불이 닿으면 내 불씨가 켜져요',
  },
  ignite: {
    main: '내 불씨가 나비가 되어 곁으로 날아갔어요',
    sub: '글래스에서는 고개를 살짝 들면 · 여기선 폰을 왼쪽 위로',
  },
  igniteLook: {
    main: '내 나비를 찾아 바라보세요',
    sub: '글래스에서는 고개를 살짝 들면 · 여기선 폰을 왼쪽 위로',
  },
};

Object.assign(HINTS, {
  summon: {
    main: '집중이 끊겼어요. 같은 일을 하는 사람들의 On을 곁으로 불러와요',
    sub: '글래스에서는 손바닥을 펴 내려다보면 · 여기선 폰을 손바닥 쪽으로 내리고 잠시',
    tip: '손이 바쁘면 화면을 길게 눌러도 돼요',
  },
  flutter: {
    main: '주변에 같은 일을 하는 On들이 떠올랐어요',
    sub: '글래스에서는 바라보면 · 여기선 고개를 들어 사방을 둘러보고, 라벤더빛 On 하나를 화면 가운데에',
  },
  approach: {
    main: '시선이 닿은 On이 깨어나 곁으로 와요',
    sub: '바라본 만큼만 가까워지고, 누구인지는 드러나지 않아요',
  },
  cardgaze: {
    main: '계속 바라보면 이 On의 지금이 열려요',
    sub: '글래스에서는 바라보면 · 여기선 On을 화면 가운데에 잠시',
  },
  like: {
    main: '공감을 보내 볼까요',
    sub: '글래스에서는 하트를 보고 손끝을 튕기면 · 여기선 하트를 화면 가운데에 잠시',
  },
  liked: {
    tag: '여기까지예요',
    main: '공감이 닿았어요',
    sub: '답장이나 대화로 이어지지 않는, 가벼운 공감이에요',
    actions: [{ label: '처음부터', onClick: () => resetFlow() }],
  },
});

function hintFor(stage) {
  if (S.aligning) return HINTS.realign;
  if (stage === 'ignite') return S.flyArrived ? HINTS.igniteLook : (S.ignite && S.ignite.bloomed ? HINTS.ignite : HINTS.carry);
  if (stage === 'found') {
    return {
      main: '집중하는 동안 내 나비는 시야 위쪽에 머물러요',
      sub: '글래스에서는 고개를 내리면 비켜나요 · 여기선 폰을 다시 책상 쪽으로',
      actions: [{ label: '시간 흐르기', primary: true, onClick: () => go('lapse') }, { label: '처음부터', onClick: resetFlow }],
    };
  }
  return HINTS[stage] || { main: '', sub: '' };
}

function go(stage) {
  S.stage = stage;
  S.stageT = 0;
  S.gaze = { key: null, t: 0 };
  ui.setGaze(0);
  if (stage === 'place') {
    S.placed = false;
    naru.group.visible = true;
    naru.setState('idle');
    naru.setOpacity(0.45);
    reticle.group.visible = true;
  }
  if (stage === 'opening') naru.setState('open');
  if (stage === 'ignite') startIgnite();
  if (stage === 'lapse') {
    lapseEl.querySelector('p').textContent = '40분 후, 집중이 끊긴 순간';
    lapseEl.hidden = false; requestAnimationFrame(() => lapseEl.classList.add('on'));
    setTimeout(() => { lapseEl.classList.remove('on'); setTimeout(() => { lapseEl.hidden = true; if (S.stage === 'lapse') go('summon'); }, 650); }, 2600);
  }
  if (stage === 'summon') { S.palmT = 0; }
  if (stage === 'card') panel.show();
  if (stage === 'like') { S.heartT = 0; S.liking = false; }
  ui.setHint(hintFor(stage));
}

function resetFlow() {
  fly.group.visible = false;
  wave.mesh.visible = false; wave.t = -1;
  peers.forEach((p) => { p.state = 'hidden'; p.group.visible = false; p.hidden = false; p.sprite.video.pause(); });
  peerGaze.cancel(); peerGaze.group.visible = false; peerGaze.phase = 'off'; peerGaze.lock.video.pause();
  panel.hide(); S.pg = null; S.liking = false; S.heartT = 0;
  S.ignite = null; S.flyArrived = false; S.aligning = false;
  ui.realign.hidden = true;
  S.hitKey = null;
  go('place');
}

// ── 놓기 / 다시 맞추기 ──
function placeNaru() {
  updateAim();
  naru.group.position.copy(aim.pos);
  S.baseYaw = yawOf(camForward());
  reticle.group.visible = false;
  naru.setOpacity(1);
  S.placed = true;
  ui.realign.hidden = false;
  if (S.aligning) {
    S.aligning = false;
    if (S.ignite && S.ignite.done) fly.group.position.copy(flyAnchor());
    ui.setHint(hintFor(S.stage));
  } else {
    go('glow');
  }
}
function startRealign() {
  if (S.stage === 'start') return;
  S.aligning = true;
  reticle.group.visible = true;
  naru.setOpacity(0.45);
  ui.setHint(hintFor(S.stage));
}
naru.onOpened = () => { if (S.stage === 'opening') go('tide'); };
ui.realign.addEventListener('click', (e) => { e.stopPropagation(); startRealign(); });

function flyAnchor(out = new THREE.Vector3()) {
  return dirFrom(S.baseYaw + CFG.flyYaw, CFG.flyPitch, out).multiplyScalar(CFG.flyDist);
}

// ── 점화: 불씨 → 나비 → 왼쪽 위로 ──
// 점화: 잔불이 '집중하기' 스노우볼로 옮겨감 → 닿아서 살짝 일렁이며 합쳐짐(스노우볼이 한 번 밝아짐) → 그 자리에서 On이 피어나 왼쪽 위로
const CARRY = 2.8, MERGE = 0.9, BIRTH = 0.9, FLY = 2.6;   // 12/07: 잔불이 옮겨가는 움직임을 더 천천히(1.7 → 2.8초)
function startIgnite() {
  const from = naru.uvWorld('focus', new THREE.Vector3()).add(new THREE.Vector3(0, 0.03 * S.naruScale, 0));   // 집중하기 스노우볼에서 피어남
  const to = flyAnchor();
  const c1 = from.clone().add(new THREE.Vector3(0, 0.28, 0));
  const c2 = to.clone().lerp(from, 0.25).add(new THREE.Vector3(0, -0.06, 0));
  S.ignite = { t: 0, tick: 0, from, to, c1, c2, done: false, bloomed: false, ballFrom: new THREE.Vector2(0, 0), ballTo: naru.uvLocal('focus').clone().add(new THREE.Vector2(0, 0.012)) };
  S.flyArrived = false;
  fly.group.visible = false;
  fly.size = 0.01;
}
const _b = new THREE.Vector3();
function bezier(p0, p1, p2, p3, t, out) {
  const u = 1 - t;
  return out.set(0, 0, 0)
    .addScaledVector(p0, u * u * u).addScaledVector(p1, 3 * u * u * t)
    .addScaledVector(p2, 3 * u * t * t).addScaledVector(p3, t * t * t);
}
const FLY_S0 = 0.22, FLY_S1 = 1.0;   // 스노우볼 곁에서 작게 피어나 앵커 자리에서 제 크기
const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOut = (x) => 1 - Math.pow(1 - x, 3);
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function updateIgnite(dt) {
  const I = S.ignite;
  if (!I || I.done) return;
  I.t += dt;
  // 1) 잔불이 집중하기로 건너감 — 살짝 떠올라 곡선으로, 가는 동안 조금 작아짐
  if (I.t < CARRY) {
    const e = easeInOut(I.t / CARRY);
    naru.ballPos.lerpVectors(I.ballFrom, I.ballTo, e);
    naru.ballPos.y += 0.045 * Math.sin(Math.PI * e);
    naru.ballScale = 1 - 0.28 * e;
    naru.ballOpacity = 1;
    return;
  }
  // 2) 닿음 — 내려앉지 않고 그 자리에서 살짝 일렁인 뒤 스노우볼 빛으로 합쳐짐, 스노우볼이 한 번 밝아짐
  const m = I.t - CARRY;
  if (m < MERGE) {
    naru.ballPos.copy(I.ballTo);
    naru.ballScale = 0.72 * (1 + 0.14 * Math.sin(Math.PI * Math.min(1, m / 0.45)));
    naru.ballOpacity = 1 - sstep(0.3, MERGE, m);
    naru.flash.focus = 0.6 * Math.sin(Math.PI * Math.min(1, m / MERGE));
    return;
  }
  naru.ballOpacity = 0; naru.flash.focus = 0;
  // 3) On이 피어나 왼쪽 위로
  const t = m - MERGE;
  if (!I.bloomed) { I.bloomed = true; fly.group.visible = true; ui.setHint(hintFor('ignite')); }
  if (t < BIRTH) {
    const k = easeOut(t / BIRTH);
    fly.size = FLY_S0 * k;
    fly.group.position.copy(I.from);
  } else {
    const k = Math.min(1, (t - BIRTH) / FLY);
    const e = easeInOut(k);
    bezier(I.from, I.c1, I.c2, I.to, e, _b);
    fly.group.position.copy(_b);
    fly.size = FLY_S0 + (FLY_S1 - FLY_S0) * e;
    if (k < 0.9 && (++I.tick % 3 === 0)) trail.emit(_b, 0.016);   // 12/07: 빛꼬리 약하게 — 3프레임에 한 번, 작게, 옅게(scene.js Trail)
    if (k >= 1) {
      I.done = true;
      S.flyArrived = true;
      fly.group.position.copy(I.to);
      ui.setHint(hintFor('ignite'));
    }
  }
}

// ── 바라보기: 화면 중앙에 1초 ──
const _tp = new THREE.Vector3();
function gazeTargets() {
  if (S.aligning || S.stageT < (S.stage === 'glow' ? 3.0 : 2.0)) return [];   // 안내를 읽을 틈
  const r = (m) => Math.max(5 * DEG, Math.atan2(m * S.naruScale, camera.position.distanceTo(naru.group.position)));
  if (S.stage === 'glow') {
    return [{ key: 'ember', pos: naru.emberWorld(_tp).clone(), radius: r(0.05), obj: naru, onSelect: () => go('opening') }];
  }
  if (S.stage === 'tide') {
    // 카테고리 이름은 시선이 머문 것만 표시. 이번 체험은 '집중하기'로 진행
    return ['focus', 'move', 'breath', 'eat'].map((k) => ({
      key: k, pos: naru.uvWorld(k, _tp).clone(), radius: r(0.04), obj: naru, label: CATEGORY_NAME[k],
      onSelect: k === 'focus' ? () => go('ignite') : null,
    }));
  }
  if (S.stage === 'ignite' && S.flyArrived) {
    return [{ key: 'fly', pos: fly.group.position.clone(), radius: 9 * DEG, obj: fly, onSelect: () => go('found') }];
  }
  if (S.stage === 'cardgaze') {
    return [{ key: 'peer', pos: peerGaze.group.position.clone(), radius: 14 * DEG, obj: null, onSelect: () => go('card'), dwell: 0.8 }];
  }
  return [];
}

// ── Stay On ──
// 손 인식 대신: 폰을 손바닥 쪽(아래)으로 내린 자세를 잠시 유지 = '손바닥을 펴 내려다봄'. 화면 길게 누르기도 같은 뜻
const PALM_PITCH = -55 * DEG, PALM_HOLD = 0.9, HAND_H = 0.42;
function updateSummon(dt) {
  if (S.stage !== 'summon' || S.stageT < 1.5) return;
  const f = camForward(new THREE.Vector3());
  const down = Math.asin(THREE.MathUtils.clamp(f.y, -1, 1)) < PALM_PITCH;
  S.palmT = down ? S.palmT + dt : Math.max(0, S.palmT - dt * 2);
  ui.setGaze(S.palmT / PALM_HOLD);
  if (S.palmT >= PALM_HOLD) summon();
}
function summon() {
  if (S.stage !== 'summon') return;
  ui.setGaze(0);
  // 손바닥 자리: 화면 가운데가 손 높이(눈 아래 0.42m) 면과 만나는 곳
  const f = camForward(new THREE.Vector3());
  const t = HAND_H / Math.max(0.2, -f.y);
  const hz = Math.hypot(f.x, f.z) || 1;
  const d = THREE.MathUtils.clamp(t * hz, 0.12, 0.5);
  const yaw = yawOf(f);
  const palm = new THREE.Vector3(-Math.sin(yaw) * d, -HAND_H, -Math.cos(yaw) * d);
  wave.start(palm, yaw);
  // 파동 앞면이 그 자리에 닿는 순간부터 On이 떠오름(가까운 On 먼저)
  PEERS_DEF.forEach((def, i) => {
    const pos = dirFrom(S.baseYaw + def.yaw * DEG, def.pitch * DEG).multiplyScalar(def.dist);
    peers[i].base.copy(pos); peers[i].pos.copy(pos);
    const hd = Math.hypot(pos.x - palm.x, pos.z - palm.z);
    peers[i].rise(waveArrival(hd)); peers[i].play();
  });
  S.flyPulse = 0;        // 내 On도 파동 시작과 함께 한 번 박동
  go('flutter');
}
// 머묾은 JS 시계로 판단(영상 재생 상태와 무관) — 머무는 동안 그 On이 떠다니기를 멈추고 살짝 밝아짐
const PEER_DWELL = 2.0;   // 바라보며 머무는 시간(v9: 1.2 → 2초) — 그동안 On이 멈추고 부풀며 밝아짐
function releasePeer(p) { if (p && p.state === 'held') p.state = p.held || 'idle'; }
function onFlutterGaze(hit, dt) {
  let pg = S.pg;
  const hitFocus = hit && hit.peer.cat === 'focus' ? hit.peer : null;
  // 다른 라벤더 On으로 시선을 옮기면 바로 그쪽으로
  if (pg && hitFocus && hitFocus !== pg.peer && pg.lost > 0.25) { releasePeer(pg.peer); pg = S.pg = null; }
  if (!pg && hitFocus) {
    hitFocus.held = hitFocus.state; hitFocus.state = 'held';          // 응시가 시작되면 떠다니기 멈춤(G1)
    pg = S.pg = { peer: hitFocus, d: 0, lost: 0, glint: false };
  }
  peers.forEach((p) => {
    const want = (pg && pg.peer === p) ? 0.35 + 0.65 * Math.min(1, pg.d / PEER_DWELL) : (hit && hit.peer === p && p.cat !== 'focus' ? 1 : 0);
    p.hover = THREE.MathUtils.lerp(p.hover, want, 0.15);
  });
  ui.setTip(hit && hit.peer.cat !== 'focus' ? '다른 일을 하는 On은 멀고 옅게 보여요' : '');
  if (!pg) { ui.setGaze(0); return; }
  // 시선이 잠깐 벗어나도 초기화하지 않음 — 멈췄다가 다시 닿으면 이어서. 1.5초 넘게 벗어나야 원래대로
  const on = hit && hit.peer === pg.peer;
  if (on) { pg.d += dt; pg.lost = 0; } else pg.lost += dt;
  ui.setGaze(pg.d / PEER_DWELL);
  if (pg.lost > 1.5) { releasePeer(pg.peer); S.pg = null; ui.setGaze(0); return; }
  if (pg.d < PEER_DWELL) return;
  ui.setGaze(0);
  // 머묾을 넘김 → 응시 영상(반짝 · 입체 · 다가옴)으로. 다가올 자리: 지금 시야의 약간 왼쪽 위 0.7m(카드가 오른쪽 아래로 열릴 자리)
  pg.peer.hover = 0;
  peerGaze.begin(pg.peer, GAZE_T.dwell[1]);   // 영상은 머묾이 끝난 자리(28f)부터
  const f = camForward(new THREE.Vector3());
  const to = dirFrom(yawOf(f) + 11 * DEG, Math.asin(THREE.MathUtils.clamp(f.y, -1, 1)) + 12 * DEG).multiplyScalar(NEAR_D);
  peerGaze.commit(to);
  go('approach');
}
function peerTargets() {
  // 판정 범위를 넉넉히(최소 12°) — 폰으로 쫓기 쉽게. 머무는 중인 On은 범위를 더 넓혀(18°) 손 떨림에 끊기지 않게
  return peers.filter((p) => p.state !== 'hidden' && !p.hidden).map((p) => {
    const base = Math.max(12 * DEG, Math.atan2(0.18, p.pos.length()));
    return { peer: p, pos: p.pos, radius: S.pg && S.pg.peer === p ? Math.max(base, 18 * DEG) : base };
  });
}
function updateStayOn(dt) {
  wave.update(dt);
  for (const p of peers) p.update(S.t, dt, camera.position);
  peerGaze.update(S.t, dt, camera.position);
  if (S.flyPulse >= 0) { S.flyPulse += dt; fly.hover = Math.sin(Math.PI * Math.min(1, S.flyPulse / 0.9)); if (S.flyPulse > 0.9) { S.flyPulse = -1; fly.hover = 0; } }
  if (S.stage === 'flutter' && S.stageT > 0.6) {
    const f = camForward(new THREE.Vector3()); let hit = null;
    let best = Infinity;
    for (const tg of peerTargets()) {
      const ang = f.angleTo(tg.pos.clone().normalize());
      if (ang >= tg.radius) continue;
      const score = ang / tg.radius - (S.pg && S.pg.peer === tg.peer ? 0.5 : 0) - (tg.peer.cat === 'focus' ? 0.2 : 0);
      if (score < best) { best = score; hit = tg; }
    }
    onFlutterGaze(hit, dt);
  }
  // 반짝(네 갈래 빛) — G1: 318~332f
  if (S.pg && !S.pg.glint && peerGaze.time() >= GAZE_T.flash[0]) { S.pg.glint = true; fx.glint(() => toScreen(peerGaze.group.position), (GAZE_T.flash[1] - GAZE_T.flash[0]) / 0.55); }
  if (S.stage === 'approach' && peerGaze.phase === 'lock') go('cardgaze');
  // 카드: On이 앉은 왼쪽 위 모서리에서 열림, On을 따라 공간에 붙어 있음
  if (['card', 'like', 'liked'].includes(S.stage)) {
    const sp = toScreen(peerGaze.group.position);
    const fw = innerWidth - 2 * innerWidth * 0.045;
    if (sp) panel.place(sp, Math.min(fw * 0.66, 250) / PANEL.w);
    panel.update(dt);
    if (S.stage === 'card' && panel.ready) go('like');
    if (S.stage === 'like') {
      const h = panel.heartScreen();
      const c = { x: innerWidth / 2, y: innerHeight / 2 };
      const over = !!h && Math.hypot(c.x - h.x, c.y - h.y) < h.r + 40;   // 폰은 눈동자 대신 화면 가운데라 여유를 둠
      if (!panel.liked && !S.liking) {
        panel.setHover(over);
        // 하트에 시선이 닿으면 1.5초 머문 뒤 바로 공감이 날아감 — 위로 튕기기 없음
        S.heartT = over ? (S.heartT || 0) + dt : Math.max(0, (S.heartT || 0) - dt * 2);
        ui.setGaze(S.heartT / HEART_DWELL);
        if (S.heartT >= HEART_DWELL) { ui.setGaze(0); flick(); }
      }
    }
  }
  fx.update(dt);
}
const HEART_DWELL = 1.5;   // v9: 0.5 → 1.5초
function toScreen(p) {
  const v = p.clone().project(camera);
  if (v.z > 1) return null;
  return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
}
function flick() {
  if (S.stage !== 'like' || panel.liked) return;
  if (S.liking) return;
  S.liking = true; S.heartT = 0; ui.setTip('');
  const fb = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fb')) || 172;
  const from = { x: innerWidth / 2, y: innerHeight - fb + 10 };     // 손끝 = 글래스 시야 아래쪽 가운데
  panel.setHover(false); panel.hoverHeart = true;
  fx.flit(from, () => panel.heartScreen(), 26 / 24, () => {
    panel.like(); peerGaze.react = 0.0;                                  // 좋아요 켜짐 + 상대 On이 부풀며 반응
    setTimeout(() => { if (S.stage === 'like') go('liked'); }, 1100);
  });
}
look.onLongPress = () => { if (S.stage === 'summon' && S.stageT > 0.8) summon(); };
function updateGaze(dt) {
  if (['summon', 'flutter', 'approach', 'card', 'like', 'liked', 'lapse'].includes(S.stage)) return;
  const f = camForward(new THREE.Vector3());
  let hit = null;
  for (const tg of gazeTargets()) {
    const ang = f.angleTo(tg.pos.clone().sub(camera.position).normalize());
    if (ang < tg.radius) { hit = tg; break; }
  }
  for (const o of [naru, fly]) o.hover = THREE.MathUtils.lerp(o.hover, hit && hit.obj === o ? 1 : 0, 0.15);
  S.hitKey = hit ? hit.key : null;
  if (S.stage === 'tide') ui.setTip(hit && hit.label && !hit.onSelect ? '이번 체험은 집중하기로 진행해요' : '');
  if (hit && !hit.onSelect) { S.gaze = { key: null, t: 0 }; ui.setGaze(0); return; }
  if (hit) {
    if (S.gaze.key !== hit.key) S.gaze = { key: hit.key, t: 0 };
    S.gaze.t += dt;
    const need = hit.dwell || CFG.gazeTime;
    ui.setGaze(S.gaze.t / need);
    if (S.gaze.t >= need) {
      S.gaze = { key: null, t: 0 };
      ui.setGaze(0);
      hit.onSelect();
    }
  } else {
    S.gaze.t = Math.max(0, S.gaze.t - dt * 2.5);
    if (S.gaze.t === 0) S.gaze.key = null;
    ui.setGaze(S.gaze.t / CFG.gazeTime);
  }
}

// 카테고리: 바라보는 스노우볼에 이름이 뜨고, 흐렸던 안이 또렷해짐. 점화 중에는 집중하기를 또렷하게 유지
function updateCategories(dt) {
  const igniting = S.stage === 'ignite' && S.ignite && !S.ignite.bloomed;
  for (const k of CATS) {
    const on = (S.stage === 'tide' && S.hitKey === k) || (igniting && k === 'focus');
    naru.setLabel(k, on ? 1 : 0, dt);
    naru.setFocus(k, on ? 1 : 0, dt, on ? 1.4 : 0.8);   // 또렷해지는 데 약 0.7초, 흐려지는 데 약 1.2초
  }
}

// ── 입력 ──
look.onTap = () => {
  if (S.stage === 'place' || S.aligning) placeNaru();
};
look.onPinchStart = () => { S.pinchFrom = S.naruScale; };
look.onPinch = (ratio) => {
  if (S.stage === 'place' || S.aligning) {
    S.naruScale = THREE.MathUtils.clamp(S.pinchFrom * ratio, 0.5, 2.2);
  }
};
look.onWheel = (dy) => {
  if (S.stage === 'place' || S.aligning) {
    S.naruScale = THREE.MathUtils.clamp(S.naruScale * Math.exp(-dy * 0.0015), 0.5, 2.2);
  }
};
window.addEventListener('keydown', (e) => {
  if (S.stage === 'start') return;
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); look.onTap(); }
  if (e.key === 'r' || e.key === 'R') startRealign();
  if (e.key === '+' || e.key === '=') look.onWheel(-120);
  if (e.key === '-') look.onWheel(120);
  if (e.key === 'f' || e.key === 'F') flick();          // 노트북: 위로 튕기기 대신
  if (e.key === 'p' || e.key === 'P') look.onLongPress(); // 노트북: 손바닥 대신
});

// ── 시작 ──
const coarse = window.matchMedia('(pointer: coarse)').matches;
if (!coarse && CFG.forceMode !== 'phone') {
  document.getElementById('startFine').textContent = '노트북: 드래그로 둘러보기 · 클릭 = 탭 · 휠 = 크기 · R = 다시 맞추기';
}
ui.startBtn.addEventListener('click', async () => {
  ui.startBtn.disabled = true;
  fly.play(); naru.prime(); peerGaze.prime();   // iOS: 탭 안에서 영상 재생 시작
  [...new Set(peers.map((p) => p.sprite.video))].forEach((v) => v.play().then(() => v.pause()).catch(() => {}));
  mode = CFG.forceMode || (coarse ? 'phone' : 'laptop');
  if (mode === 'phone') {
    const oriP = look.requestGyro();          // iOS: 탭 안에서 바로 요청
    camActive = await startCamera();
    const ori = await oriP;
    const gyroOk = await look.waitForData(ori === 'granted' ? 2000 : 1200);
    look.setMode(gyroOk ? 'gyro' : 'drag');
    if (!camActive) document.body.classList.add('nocam');
    if (!gyroOk) look.setView(0, -0.55);
    if (!camActive && !gyroOk) ui.toast('카메라·동작 센서를 쓸 수 없어요 · 화면을 끌어서 둘러보세요', 4200);
    else if (!camActive) ui.toast('카메라를 쓸 수 없어 배경 없이 진행해요', 3600);
    else if (!gyroOk) ui.toast('동작 센서를 쓸 수 없어요 · 화면을 끌어서 둘러보세요', 3600);
  } else {
    document.body.classList.add('laptop');
    look.setMode('drag');
    look.setView(0, -0.55);
    scene.add(makeLaptopDesk(CFG.deskH));
  }
  updateFov();
  ui.hideStart();
  ui.setAim(true);
  go('place');
});

// ── 루프 ──
let last = performance.now();
let fpsAcc = 0, fpsN = 0, fps = 0;
function frame() {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  S.t += dt;
  S.stageT += dt;
  look.update();
  camera.updateMatrixWorld();

  if (S.stage !== 'start') {
    if (S.stage === 'place' || S.aligning) {
      updateAim();
      naru.group.position.copy(aim.pos);
      reticle.group.position.set(aim.pos.x, aim.pos.y + 0.0008, aim.pos.z);
      reticle.update(S.t, S.naruScale, aim.tooFlat);
      ui.setTip(aim.tooFlat ? '조금 더 아래, 책상 쪽으로 겨눠 주세요' : (S.aligning ? HINTS.realign.tip : HINTS.place.tip));
    }
    naru.setScale(S.naruScale);
    naru.update(S.t, dt, camera.position);
    updateIgnite(dt);
    if (fly.group.visible) fly.update(S.t, camera.position);
    trail.update(dt);
    updateGaze(dt);
    updateCategories(dt);
    updateSummon(dt);
    updateStayOn(dt);
  }

  renderer.render(scene, camera);

  if (CFG.debug) {
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5) { fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
    const o = look.ori, f = camForward(new THREE.Vector3());
    ui.debug.textContent =
      `${VERSION} ${mode}/${look.mode} cam:${camActive ? video.videoWidth + 'x' + video.videoHeight : 'off'}\n` +
      `fov ${camera.fov.toFixed(1)}  fps ${fps}\n` +
      `a ${o.a.toFixed(0)} b ${o.b.toFixed(0)} g ${o.g.toFixed(0)}\n` +
      `yaw ${(yawOf(f) / DEG).toFixed(0)} pitch ${(Math.asin(f.y) / DEG).toFixed(0)} base ${(S.baseYaw / DEG).toFixed(0)}\n` +
      `stage ${S.stage}${S.aligning ? '+align' : ''} scale ${S.naruScale.toFixed(2)}`;
  }
  requestAnimationFrame(frame);
}
if (CFG.debug) { ui.debug.hidden = false; window.__app = { look, S, camera, naru, fly, peers, peerGaze, panel, go }; }
requestAnimationFrame(frame);
