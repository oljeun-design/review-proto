// 임시 그래픽: 나루 · 내 나비(불씨) · 위치 맞추기 표시 · 꼬리 빛 · 노트북용 책상
// 실시간 제약: 굴절·투과 대신 가장자리 빛(프레넬) + 발광 + 부드러운 글로우 텍스처
import * as THREE from 'three';

// ── 공용 텍스처 ──
function radialTexture(stops, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => grd.addColorStop(o, col));
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const GLOW_TEX = radialTexture([[0, 'rgba(255,255,255,1)'], [0.22, 'rgba(255,255,255,.6)'], [0.55, 'rgba(255,255,255,.14)'], [1, 'rgba(255,255,255,0)']]);
const SHADOW_TEX = radialTexture([[0, 'rgba(0,0,0,.6)'], [0.4, 'rgba(0,0,0,.3)'], [1, 'rgba(0,0,0,0)']]);

export function glowSprite(color, size, opacity = 1, additive = true) {
  const m = new THREE.SpriteMaterial({
    map: GLOW_TEX, color, transparent: true, opacity, depthWrite: false, depthTest: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const s = new THREE.Sprite(m);
  s.scale.setScalar(size);
  return s;
}

// ── 나루 유리 셰이더: 위는 투명, 아래로 갈수록 불투명 + 가장자리 빛 ──
const GLASS_VS = /* glsl */`
  uniform float uH;
  varying vec3 vN; varying vec3 vV; varying float vY;
  void main(){
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    vY = position.y / uH;
    gl_Position = projectionMatrix * mv;
  }`;
const GLASS_FS = /* glsl */`
  uniform float uOpacity; uniform float uReflect; uniform vec3 uTint; uniform float uLight;
  varying vec3 vN; varying vec3 vV; varying float vY;
  void main(){
    vec3 n = normalize(vN); if(!gl_FrontFacing) n = -n;
    float ndv = clamp(abs(dot(n, normalize(vV))), 0.0, 1.0);
    float fres = pow(1.0 - ndv, 2.4);
    float body = mix(0.62, 0.05, smoothstep(0.02, 0.92, vY));
    float band = smoothstep(0.22, 0.0, abs(n.x + 0.5)) * 0.22;   // 세로 하이라이트 한 줄
    vec3 col = mix(uTint, vec3(1.0), clamp(fres * 0.9 + band + uLight * 0.3, 0.0, 1.0));
    float a = clamp(body + fres * 0.8 + band, 0.0, 0.95);
    if (uReflect > 0.5) a *= (1.0 - smoothstep(0.0, 0.55, vY)) * 0.32;
    gl_FragColor = vec4(col, a * uOpacity);
  }`;

const WATER_FS = /* glsl */`
  uniform float uTime; uniform float uOpacity; uniform float uLight;
  varying vec2 vUv;
  void main(){
    vec2 p = vUv - 0.5; float r = length(p) * 2.0;
    float rings = 0.5 + 0.5 * sin(r * 26.0 - uTime * 1.4);
    rings = smoothstep(0.82, 1.0, rings) * (1.0 - r) * 0.45;
    float core = exp(-r * r * 5.0) * (0.35 + uLight * 0.5);
    float edge = smoothstep(0.75, 1.0, r) * 0.35;
    float a = (0.16 + rings + core + edge) * smoothstep(1.0, 0.96, r);
    vec3 col = mix(vec3(0.86, 0.94, 1.0), vec3(1.0), core);
    gl_FragColor = vec4(col, a * uOpacity);
  }`;
const UV_VS = /* glsl */`
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// 넓은 입구 + 어깨 + 가는 대 (단위 m) — 임시 형태
const NARU_PROFILE = [
  [0.000, 0.000], [0.040, 0.000], [0.042, 0.003], [0.036, 0.007], [0.013, 0.011],
  [0.0068, 0.020], [0.0058, 0.045], [0.0068, 0.062],
  [0.012, 0.068], [0.0165, 0.075], [0.013, 0.082], [0.0095, 0.088],
  [0.024, 0.097], [0.046, 0.106], [0.066, 0.114], [0.079, 0.120],
  [0.082, 0.1235], [0.080, 0.1255],
  [0.074, 0.1225], [0.055, 0.1165], [0.028, 0.1125], [0.000, 0.111],
];

export class Naru {
  constructor() {
    this.H = 0.126;
    this.group = new THREE.Group();     // 책상 위 위치 + 크기
    this.float = new THREE.Group();     // 둥실거림
    this.group.add(this.float);

    const geo = new THREE.LatheGeometry(NARU_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), 80);
    this.u = {
      uH: { value: this.H }, uOpacity: { value: 1 }, uReflect: { value: 0 },
      uTint: { value: new THREE.Color(0.9, 0.95, 0.98) }, uLight: { value: 0 },
    };
    const mk = (side, u = this.u) => new THREE.ShaderMaterial({
      uniforms: u, vertexShader: GLASS_VS, fragmentShader: GLASS_FS,
      transparent: true, depthWrite: false, side,
    });
    const back = new THREE.Mesh(geo, mk(THREE.BackSide)); back.renderOrder = 1;
    const front = new THREE.Mesh(geo, mk(THREE.FrontSide)); front.renderOrder = 3;

    this.wu = { uTime: { value: 0 }, uOpacity: { value: 1 }, uLight: { value: 0 } };
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(0.074, 64),
      new THREE.ShaderMaterial({ uniforms: this.wu, vertexShader: UV_VS, fragmentShader: WATER_FS, transparent: true, depthWrite: false }),
    );
    water.rotation.x = -Math.PI / 2; water.position.y = 0.1185; water.renderOrder = 2;

    this.glow = glowSprite(0xdff3ff, 0.16, 0.28);
    this.glow.position.y = 0.13; this.glow.renderOrder = 4;

    this.float.add(back, water, front, this.glow);

    // 그림자
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.22, 0.22),
      new THREE.MeshBasicMaterial({ map: SHADOW_TEX, transparent: true, depthWrite: false, opacity: 0.55 }),
    );
    this.shadow.rotation.x = -Math.PI / 2; this.shadow.position.y = 0.0006; this.shadow.renderOrder = 0;
    this.group.add(this.shadow);

    // 책상 면 반사 (뒤집은 사본, 아주 옅게)
    this.ru = { ...this.u, uReflect: { value: 1 }, uOpacity: { value: 1 } };
    this.reflect = new THREE.Mesh(geo, mk(THREE.DoubleSide, this.ru));
    this.reflect.scale.y = -1; this.reflect.renderOrder = 0;
    this.group.add(this.reflect);

    this.hover = 0;       // 바라보는 중 0~1
    this.light = 0;       // 점화 때 잠깐 밝아짐
    this.opacity = 1;
    this.scale = 1;
  }
  setOpacity(o) { this.opacity = o; }
  setScale(s) { this.scale = s; }
  update(t, dt) {
    const bob = Math.sin(t * 1.1) * 0.0022;
    this.float.position.y = 0.0015 + bob;
    this.reflect.position.y = -bob;
    const hs = 1 + 0.08 * this.hover;
    this.float.scale.setScalar(hs);
    this.group.scale.setScalar(this.scale);
    this.u.uOpacity.value = this.opacity;
    this.ru.uOpacity.value = this.opacity;
    this.u.uLight.value = this.light;
    this.wu.uTime.value = t; this.wu.uOpacity.value = this.opacity; this.wu.uLight.value = this.light;
    this.glow.material.opacity = (0.22 + this.light * 0.6 + this.hover * 0.15) * this.opacity;
    this.shadow.material.opacity = 0.5 * this.opacity * (1 - bob * 40);
  }
  waterWorld(out = new THREE.Vector3()) {
    out.set(0, 0.12, 0);
    return this.float.localToWorld(out);
  }
}

// ── 내 나비(불씨): 구를 감싼 둥근 날개 4장, 균일한 두께, 파동 일렁임 + 작은 날갯짓 ──
const WING_VS = /* glsl */`
  uniform float uTime; uniform float uPhase; uniform float uAmp;
  varying vec3 vN; varying vec3 vV; varying float vH;
  void main(){
    vec3 p = position;
    // 날개 면을 따라 바깥으로 흐르는 파동 (모든 점을 같은 방향으로 밀어 두께는 그대로)
    float d = length(vec2(p.y + 1.0, p.z * 0.8));
    p.x += sin(d * 2.4 - uTime * 2.6 + uPhase) * uAmp * smoothstep(0.0, 1.2, d);
    vH = p.y * 0.5 + 0.5;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const WING_FS = /* glsl */`
  uniform vec3 uColA; uniform vec3 uColB; uniform float uOpacity;
  varying vec3 vN; varying vec3 vV; varying float vH;
  void main(){
    vec3 n = normalize(vN); if(!gl_FrontFacing) n = -n;
    float fres = pow(1.0 - clamp(abs(dot(n, normalize(vV))), 0.0, 1.0), 2.0);
    vec3 col = mix(uColA, uColB, smoothstep(0.1, 0.95, vH));
    col = mix(col, vec3(1.0), fres * 0.75);
    float a = clamp(0.74 + fres * 0.26, 0.0, 1.0);
    gl_FragColor = vec4(col, a * uOpacity);
  }`;
const CORE_FS = /* glsl */`
  uniform float uOpacity; uniform float uTime;
  varying vec3 vN; varying vec3 vV; varying float vH;
  void main(){
    vec3 n = normalize(vN);
    float ndv = clamp(dot(n, normalize(vV)), 0.0, 1.0);
    float pulse = 0.5 + 0.5 * sin(uTime * 2.0);
    vec3 inner = vec3(1.0, 0.95, 0.88);
    vec3 rim = vec3(1.0, 0.72, 0.70);
    vec3 col = mix(rim, inner, pow(ndv, 1.4 - pulse * 0.3));
    gl_FragColor = vec4(col, 0.96 * uOpacity);
  }`;

export class Butterfly {
  constructor() {
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);
    this.u = { uTime: { value: 0 }, uOpacity: { value: 1 } };

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.015, 32, 24),
      new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: WING_VS.replace('uniform float uPhase; uniform float uAmp;', 'const float uPhase = 0.0; const float uAmp = 0.0;'), fragmentShader: CORE_FS, transparent: true }),
    );
    core.renderOrder = 6;
    this.body.add(core);

    const sphere = new THREE.SphereGeometry(1, 40, 28);
    const wingMat = (phase, a, b) => new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.u.uTime, uOpacity: this.u.uOpacity,
        uPhase: { value: phase }, uAmp: { value: 0.55 },
        uColA: { value: new THREE.Color(...a) }, uColB: { value: new THREE.Color(...b) },
      },
      vertexShader: WING_VS, fragmentShader: WING_FS,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    // 색은 임시 (안쪽 따뜻한 흰빛 → 바깥 복숭아·분홍)
    const FORE_A = [1.0, 0.86, 0.78], FORE_B = [1.0, 0.62, 0.72];
    const HIND_A = [1.0, 0.84, 0.80], HIND_B = [0.98, 0.70, 0.80];
    this.hinges = [];
    for (const side of [-1, 1]) {
      const hinge = new THREE.Group();
      const fore = new THREE.Mesh(sphere, wingMat(0.0, FORE_A, FORE_B));
      fore.scale.set(0.0055, 0.031, 0.026);
      fore.position.set(side * 0.006, 0.022, 0.009);
      fore.rotation.x = -0.4;
      const hind = new THREE.Mesh(sphere, wingMat(1.3, HIND_A, HIND_B));
      hind.scale.set(0.0055, 0.022, 0.019);
      hind.position.set(side * 0.006, -0.002, -0.016);
      hind.rotation.x = 0.55;
      fore.renderOrder = 5; hind.renderOrder = 5;
      hinge.add(fore, hind);
      hinge.userData.side = side;
      this.hinges.push(hinge);
      this.body.add(hinge);
    }
    this.halo = glowSprite(0xffc4b8, 0.17, 0.55);
    this.halo.renderOrder = 7;
    this.group.add(this.halo);

    this.hover = 0;
    this.size = 1;
    this.visible = false;
    this.group.visible = false;
  }
  update(t, camPos) {
    this.u.uTime.value = t;
    const flap = Math.sin(t * 3.1) * 0.13;
    for (const h of this.hinges) h.rotation.z = -h.userData.side * (0.32 + flap);
    // 측면(나비로 읽히는 자세)이 보이게: 카메라를 보게 한 뒤 옆으로 돌림
    this.group.lookAt(camPos);
    this.group.rotateY(1.2);
    this.body.position.y = Math.sin(t * 1.3) * 0.006;
    this.group.scale.setScalar(this.size * (1 + 0.1 * this.hover));
    this.halo.material.opacity = 0.45 + 0.1 * Math.sin(t * 2.0) + 0.25 * this.hover;
  }
}

// ── 꼬리 빛 (날아갈 때) ──
export class Trail {
  constructor(scene, n = 22) {
    this.items = [];
    for (let i = 0; i < n; i++) {
      const s = glowSprite(0xffd2c4, 0.03, 0);
      s.visible = false; s.renderOrder = 4;
      scene.add(s);
      this.items.push({ s, life: 0 });
    }
    this.i = 0;
  }
  emit(pos, size = 0.035) {
    const it = this.items[this.i++ % this.items.length];
    it.s.position.copy(pos); it.life = 1; it.size = size; it.s.visible = true;
  }
  update(dt) {
    for (const it of this.items) {
      if (it.life <= 0) continue;
      it.life -= dt / 0.45;
      if (it.life <= 0) { it.s.visible = false; continue; }
      it.s.material.opacity = it.life * 0.18;   // 12/07: 빛꼬리 약하게(0.7 → 0.18)
      it.s.scale.setScalar(it.size * (0.4 + 0.6 * it.life));
    }
  }
}

// ── 위치 맞추기 표시 (책상 면 위 링) ──
export class Reticle {
  constructor() {
    this.group = new THREE.Group();
    const mat = (o) => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: o, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.058, 0.0615, 72), mat(0.9));
    this.pulse = new THREE.Mesh(new THREE.RingGeometry(0.058, 0.060, 72), mat(0.5));
    this.dot = new THREE.Mesh(new THREE.CircleGeometry(0.004, 24), mat(0.9));
    for (const m of [this.ring, this.pulse, this.dot]) { m.rotation.x = -Math.PI / 2; m.renderOrder = 8; this.group.add(m); }
    this.group.position.y = 0.0008;
  }
  update(t, scale = 1, warn = false) {
    const k = (t % 1.6) / 1.6;
    this.pulse.scale.setScalar(1 + k * 0.7);
    this.pulse.material.opacity = 0.5 * (1 - k);
    this.ring.scale.setScalar(scale);
    const c = warn ? 0xffc0c8 : 0xffffff;
    this.ring.material.color.setHex(c); this.dot.material.color.setHex(c);
  }
}

// ── 노트북 모드용 가상 책상 ──
export function makeLaptopDesk(deskH) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#8a7058'); grd.addColorStop(1, '#6a5340');
  g.fillStyle = grd; g.fillRect(0, 0, 512, 256);
  g.globalAlpha = 0.08;
  for (let i = 0; i < 60; i++) { g.fillStyle = i % 2 ? '#000' : '#fff'; g.fillRect(0, Math.random() * 256, 512, 1 + Math.random() * 2); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const desk = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.75), new THREE.MeshBasicMaterial({ map: tex }));
  desk.rotation.x = -Math.PI / 2;
  desk.position.set(0, -deskH, -0.5);
  desk.renderOrder = -1;
  return desk;
}

// ── 블렌더 렌더 반복 영상을 붙인 평면 (검정 바탕 렌더 → '더하기 + 뒤 어둡게' 합성) ──
// 앉은 자리에서 고개만 돌리는 체험(3DoF)이라 보는 각도가 거의 같음 → 렌더 각도에서 본 모습 그대로 보여도 됨
// 합성: 화면 = 그래픽 + 카메라 영상 × (1 - 가림판). 가림판은 그래픽 밝기에서 뽑음 (P1 합성의 '가림판 80%'와 같은 역할)
const VSPRITE_FS = /* glsl */`
  uniform sampler2D uMap; uniform float uOpacity; uniform float uGain; uniform float uDim;
  varying vec2 vUv;
  void main(){
    vec3 c = texture2D(uMap, vUv).rgb;
    c = max(c - 0.03, 0.0) / 0.97;                       // 영상 압축으로 뜬 검정 바닥 정리
    float lum = max(max(c.r, c.g), c.b);
    float matte = smoothstep(0.0, 0.55, lum) * uDim;     // 뒤를 어둡게 하는 정도
    gl_FragColor = vec4(c * uGain * uOpacity, matte * uOpacity);   // 미리 곱한 알파: 더하기 + 어둡게
  }`;

// 활성 나루(잔불 뺀 반복): 바라보는 스노우볼 자리만 비워 두고(구멍), 그 자리는 '안이 보이는 렌더'가 채움
const NARU_LOOP_FS = /* glsl */`
  uniform sampler2D uMap; uniform float uOpacity; uniform float uGain; uniform float uDim;
  uniform vec4 uHole[4]; uniform float uHoleF[4];
  varying vec2 vUv;
  float holeMask(vec4 h){ vec2 l = (vUv - h.xy) / (2.0 * h.zw); return 1.0 - smoothstep(0.32, 0.48, length(l)); }
  void main(){
    vec3 c = max(texture2D(uMap, vUv).rgb - 0.03, 0.0) / 0.97;
    float matte = smoothstep(0.0, 0.55, max(max(c.r, c.g), c.b)) * uDim;
    float k = 1.0;
    for (int i = 0; i < 4; i++) k *= 1.0 - uHoleF[i] * holeMask(uHole[i]);
    gl_FragColor = vec4(c * uGain * uOpacity * k, matte * uOpacity * k);
  }`;

// 스노우볼 안이 보이는 렌더(INNER=1): 바라보는 정도(uF)에 따라 흐림 → 또렷 + 나타남
const FOCUS_FS = /* glsl */`
  uniform sampler2D uMap; uniform float uF; uniform float uOpacity; uniform float uGain; uniform float uDim;
  varying vec2 vUv;
  vec3 tap(vec2 o){ return max(texture2D(uMap, vUv + o).rgb - 0.03, 0.0) / 0.97; }
  void main(){
    float b = (1.0 - uF) * 0.045;
    vec3 c = tap(vec2(0.0)) * 2.0;
    c += tap(vec2(b, 0.0)) + tap(vec2(-b, 0.0)) + tap(vec2(0.0, b)) + tap(vec2(0.0, -b));
    c += tap(vec2(0.7*b, 0.7*b)) + tap(vec2(-0.7*b, 0.7*b)) + tap(vec2(0.7*b, -0.7*b)) + tap(vec2(-0.7*b, -0.7*b));
    c += tap(vec2(0.5*b, 0.2*b)) + tap(vec2(-0.2*b, 0.5*b)) + tap(vec2(-0.5*b, -0.2*b)) + tap(vec2(0.2*b, -0.5*b));
    c /= 14.0;
    float mask = 1.0 - smoothstep(0.32, 0.48, length(vUv - 0.5));
    float matte = smoothstep(0.0, 0.55, max(max(c.r, c.g), c.b)) * uDim;
    float a = smoothstep(0.0, 0.6, uF) * mask * uOpacity;
    gl_FragColor = vec4(c * uGain * a, matte * a);
  }`;

const VIDEO_CACHE = new Map();
export class VideoSprite {
  constructor(src, w, h, { gain = 1.0, dim = 0.8, loop = true, fs = VSPRITE_FS, uniforms = {}, shared = false } = {}) {
    // shared: 같은 영상을 여러 평면이 함께 씀(영상 하나만 재생 — 폰 부담을 줄임)
    const cached = shared && VIDEO_CACHE.get(src);
    let v, tex;
    if (cached) { v = cached.v; tex = cached.tex; } else {
      v = document.createElement('video');
      v.src = src; v.loop = loop; v.muted = true; v.playsInline = true;
      v.setAttribute('playsinline', ''); v.setAttribute('muted', ''); v.preload = 'auto'; v.crossOrigin = 'anonymous';
      tex = new THREE.VideoTexture(v);
      tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
      if (shared) VIDEO_CACHE.set(src, { v, tex });
    }
    this.video = v;
    this.u = { uMap: { value: tex }, uOpacity: { value: 1 }, uGain: { value: gain }, uDim: { value: dim }, ...uniforms };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: UV_VS, fragmentShader: fs,
      transparent: true, depthWrite: false, depthTest: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    this.mesh.renderOrder = 9;
  }
  play() { return this.video.play().catch(() => {}); }
}

// 내 On(나비) — 블렌더 확정본(P1 앵커 나비: 측면 -60°, 속날개, 분홍 심지)을 30° 올려본 각도로 렌더한 4초 반복
// 1.1 렌더: 몸체가 화면의 1/2.2. 크기 = P1 실제 크기(1.25m에서 몸 0.115m)를 앵커 거리 0.9m로 옮긴 뒤 ×4 (11/28 사용자: 4배)
export const FLY_PLANE = 0.115 * 2.2 * (0.9 / 1.25) * 4;
export class VideoButterfly {
  constructor(src) {
    this.group = new THREE.Group();
    this.sprite = new VideoSprite(src, FLY_PLANE, FLY_PLANE);
    this.sprite.mesh.renderOrder = 13;
    this.group.add(this.sprite.mesh);
    this.hover = 0; this.size = 1;
    this.group.visible = false;
  }
  play() { return this.sprite.play(); }
  update(t, camPos) {
    this.group.lookAt(camPos);                  // 평면이 항상 눈을 향함 (둥실거림은 렌더에 들어 있음)
    this.group.scale.setScalar(Math.max(0.001, this.size * (1 + 0.06 * this.hover)));
    this.sprite.u.uGain.value = 1 + 0.25 * this.hover;
  }
}

// 카테고리 이름표 — 바라보는 스노우볼 위에만 뜸 (공간에 붙는 글자)
function textSprite(text) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.font = '600 56px -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = 'rgba(0,10,25,0.85)'; g.shadowBlur = 18;
  g.fillStyle = 'rgba(255,255,255,0.98)'; g.fillText(text, 256, 66);
  g.shadowBlur = 0; g.fillText(text, 256, 66);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, opacity: 0 }));
  s.scale.set(0.12, 0.03, 1); s.renderOrder = 12;
  return s;
}

// 나루 — 블렌더 확정본(P1 2.1 나루: 잔불 · 별 반짝임 · 물결 · 나루대 · 스노우볼 4 · 나비 파티클)
//   idle = 비활성(잔불 + 반짝임), open = 활성화되는 과정(한 번), loop = 활성 상태(잔불 뺌 → 잔불은 따로 움직이는 평면)
//   inner.* = 스노우볼 둘레만 안이 보이게 렌더(INNER=1), ball = 잔불만
//   렌더 카메라: 35° 내려봄, 웹 기준 거리 0.6m. 화면 중심 = 활성 상태에서 올라온 잔불 자리
export const NARU_CAM = {
  width: 0.5772, height: 0.4329, centerUp: 0.026,   // 비활성 잔불(수면 = 책상 면)이 화면 중심보다 0.026m 아래
  uv: { ball: [0.5, 0.5], focus: [0.321, 0.3124], move: [0.6092, 0.5515], breath: [0.5954, 0.2383], eat: [0.4397, 0.599] },
  innerHalf: [0.07, 0.0933],     // 스노우볼 렌더 범위(uv 반폭)
  ballHalf: [0.05, 0.0667],      // 잔불 렌더 범위
};
export const CATS = ['focus', 'move', 'breath', 'eat'];
export const CATEGORY_NAME = { focus: '집중하기', move: '몸 움직이기', breath: '숨 고르기', eat: '챙겨 먹기' };
export class NaruVideo {
  constructor(srcs) {
    this.group = new THREE.Group();      // 책상 면 위 한 점 + 크기
    this.holder = new THREE.Group();     // 눈을 향하는 평면들
    this.holder.position.y = NARU_CAM.centerUp;
    this.group.add(this.holder);
    const W = NARU_CAM.width, H = NARU_CAM.height, [du, dv] = NARU_CAM.innerHalf;
    this.holeU = { uHole: { value: CATS.map((k) => new THREE.Vector4(NARU_CAM.uv[k][0], NARU_CAM.uv[k][1], du, dv)) }, uHoleF: { value: [0, 0, 0, 0] } };
    this.sp = {
      idle: new VideoSprite(srcs.idle, W, H),
      open: new VideoSprite(srcs.open, W, H, { loop: false }),
      loop: new VideoSprite(srcs.loop, W, H, { fs: NARU_LOOP_FS, uniforms: this.holeU }),
    };
    for (const k in this.sp) this.holder.add(this.sp[k].mesh);
    // 스노우볼 안(또렷) — 각 스노우볼 자리에 겹침
    this.inner = {}; this.focusF = {}; this.labels = {}; this.labelA = {};
    CATS.forEach((k) => {
      const sp = new VideoSprite(srcs.inner[k], 2 * du * W, 2 * dv * H, { fs: FOCUS_FS, uniforms: { uF: { value: 0 } } });
      sp.mesh.position.set((NARU_CAM.uv[k][0] - 0.5) * W, (NARU_CAM.uv[k][1] - 0.5) * H, 0.001);
      sp.mesh.renderOrder = 10; sp.mesh.visible = false;
      this.holder.add(sp.mesh); this.inner[k] = sp; this.focusF[k] = 0;
      const lb = textSprite(CATEGORY_NAME[k]);
      lb.position.set((NARU_CAM.uv[k][0] - 0.5) * W, (NARU_CAM.uv[k][1] - 0.5) * H + 0.05, 0.004);
      this.holder.add(lb); this.labels[k] = lb; this.labelA[k] = 0;
    });
    // 잔불(활성 상태에서 따로 움직임)
    const [bu, bv] = NARU_CAM.ballHalf;
    this.ball = new VideoSprite(srcs.ball, 2 * bu * W, 2 * bv * H);
    this.ball.mesh.renderOrder = 11; this.ball.mesh.visible = false;
    this.holder.add(this.ball.mesh);
    this.ballPos = new THREE.Vector2(0, 0); this.ballScale = 1; this.ballOpacity = 1;
    this.state = 'idle';
    this.opacity = 1; this.scale = 1; this.hover = 0; this.flash = {};
    this.onOpened = null;
    this.sp.open.video.addEventListener('ended', () => {
      this.setState('loop');
      this.onOpened && this.onOpened();
    });
    this.setState('idle');
  }
  allVideos() { return [...Object.values(this.sp), ...Object.values(this.inner), this.ball].map((s) => s.video); }
  prime() {   // iOS: 시작 탭 안에서 모든 영상을 한 번 재생해 둠
    for (const v of this.allVideos()) v.play().then(() => { if (v !== this.sp[this.state].video) v.pause(); }).catch(() => {});
  }
  setState(s) {
    this.state = s;
    for (const k in this.sp) this.sp[k].mesh.visible = (k === s);
    const v = this.sp[s].video;
    if (s === 'open') { v.currentTime = 0; v.playbackRate = 1.25; }
    if (s === 'loop') v.currentTime = 0;
    v.play().catch(() => {});
    for (const k in this.sp) if (k !== s) this.sp[k].video.pause();
    const live = s === 'loop';
    this.ball.mesh.visible = live; this.ballPos.set(0, 0); this.ballScale = 1; this.ballOpacity = 1;
    if (live) this.ball.play(); else this.ball.video.pause();
    for (const k of CATS) {
      this.inner[k].mesh.visible = live;
      if (live) this.inner[k].play(); else this.inner[k].video.pause();
      this.focusF[k] = 0; this.labelA[k] = 0;
    }
  }
  // 스노우볼 안을 또렷하게 볼 정도(0~1), 이름표 정도(0~1)
  setFocus(k, target, dt, speed = 2.2) {
    const f = this.focusF[k];
    if (target > f && f < 0.02) {   // 다시 보기 시작할 때 활성 반복과 같은 시점으로 맞춤
      const base = this.sp.loop.video, iv = this.inner[k].video;
      if (base.duration && iv.duration) iv.currentTime = base.currentTime % iv.duration;
    }
    this.focusF[k] = THREE.MathUtils.clamp(f + Math.sign(target - f) * Math.min(Math.abs(target - f), dt * speed), 0, 1);
  }
  setLabel(k, target, dt) { this.labelA[k] = THREE.MathUtils.clamp(this.labelA[k] + Math.sign(target - this.labelA[k]) * Math.min(Math.abs(target - this.labelA[k]), dt * 4), 0, 1); }
  setOpacity(o) { this.opacity = o; }
  setScale(s) { this.scale = s; }
  update(t, dt, camPos) {
    this.group.scale.setScalar(this.scale);
    this.holder.lookAt(camPos);
    for (const k in this.sp) this.sp[k].u.uOpacity.value = this.opacity;
    CATS.forEach((k, i) => {
      const f = this.focusF[k];
      this.holeU.uHoleF.value[i] = f;
      this.inner[k].u.uF.value = f;
      this.inner[k].u.uOpacity.value = this.opacity;
      this.inner[k].u.uGain.value = 1 + (this.flash[k] || 0);
      this.labels[k].material.opacity = this.labelA[k] * this.opacity;
    });
    this.ball.mesh.position.set(this.ballPos.x, this.ballPos.y, 0.006);
    this.ball.mesh.scale.setScalar(Math.max(0.001, this.ballScale));
    this.ball.u.uOpacity.value = this.ballOpacity * this.opacity;
  }
  // 렌더 화면의 uv(0~1, y 위쪽 +) → 평면 안 좌표 / 공간 위치
  uvLocal(name, out = new THREE.Vector2()) {
    const [u, v] = NARU_CAM.uv[name];
    return out.set((u - 0.5) * NARU_CAM.width, (v - 0.5) * NARU_CAM.height);
  }
  uvWorld(name, out = new THREE.Vector3()) {
    const l = this.uvLocal(name);
    out.set(l.x, l.y, 0);
    return this.holder.localToWorld(out);
  }
  // 비활성 상태의 잔불(수면에 반쯤 잠김) — 책상 면 높이
  emberWorld(out = new THREE.Vector3()) {
    out.set(0, -NARU_CAM.centerUp, 0);
    return this.holder.localToWorld(out);
  }
}
