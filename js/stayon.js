// Stay On — 타인의 On 불러오기 · 응시 · 다가옴 · 패널 · flit 공감
// 기준: G1 Stay On 열림 3.0(파동 · 떠오름 · 응시 단계) · G3 flit 2.1(카드 · 하트 호버 · flit 궤적 · 좋아요) — 맥 illside_comp/storyboard
import * as THREE from 'three';
import { VideoSprite } from './scene.js?v=13';

const ramp = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));
const bump = (x, a, b) => { const t = ramp(x, a, b); return Math.sin(Math.PI * t); };
const smoother = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * t * (t * (t * 6 - 15) + 10); };
const FPS = 24;

// ── 파동: 손 높이의 보이지 않는 수평 수면을 따라 손에서 멀리 퍼짐(G1: 0.08m → 420m를 76프레임, 고리 2개 8f 간격, 멀어지는 쪽만, 9~48m에서 사라짐)
const G1 = { R0: 0.08, R1: 420, frames: 76, echo: [0, 8], echoB: [0.70, 0.32], fade: [9, 48] };
const K = Math.log(G1.R1 / G1.R0) / (G1.frames / FPS);   // 1초당 지수
export function waveArrival(dist) { return Math.log(Math.max(dist, G1.R0) / G1.R0) / K; }   // 그 거리에 앞면이 닿는 시각(초)

const WAVE_VS = /* glsl */`
  varying vec3 vW;
  void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const WAVE_FS = /* glsl */`
  uniform vec2 uC; uniform vec2 uAway; uniform vec2 uUser; uniform float uR0; uniform float uR1; uniform float uB0; uniform float uB1;
  varying vec3 vW;
  float ring(float r, float R){ float w = 0.003 + R * 0.006; return exp(-pow((r - R) / w, 2.0)); }
  void main(){
    vec2 d = vW.xz - uC; float r = length(d);
    vec2 n = d / max(r, 1e-4);
    vec2 du = vW.xz - uUser; vec2 nu = du / max(length(du), 1e-4);
    float away = 0.04 + 0.96 * pow(max(dot(n, nu), 0.0), 1.1);      // 나에게서 멀어지는 쪽만 보임(사방으로)
    float v = (ring(r, uR0) * uB0 + ring(r, uR1) * uB1) * away;
    gl_FragColor = vec4(vec3(0.90, 0.94, 1.0) * v, 0.0);            // 더하기
  }`;
export class Wave {
  constructor() {
    this.u = { uC: { value: new THREE.Vector2() }, uAway: { value: new THREE.Vector2(0, -1) }, uUser: { value: new THREE.Vector2(0, 0) }, uR0: { value: 0 }, uR1: { value: 0 }, uB0: { value: 0 }, uB1: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: WAVE_VS, fragmentShader: WAVE_FS, transparent: true, depthWrite: false, depthTest: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), mat);
    this.mesh.rotation.x = -Math.PI / 2; this.mesh.renderOrder = 5; this.mesh.visible = false;
    this.t = -1;
  }
  start(center, awayYaw) {        // center: 손바닥 자리(공간), awayYaw: 바라보는 정면
    this.mesh.position.set(center.x, center.y, center.z);
    this.u.uC.value.set(center.x, center.z);
    this.u.uAway.value.set(-Math.sin(awayYaw), -Math.cos(awayYaw));
    this.t = 0; this.mesh.visible = true;
  }
  update(dt) {
    if (this.t < 0) return;
    this.t += dt;
    const st = (lag, b0) => {
      const tt = this.t - lag / FPS; if (tt < 0) return [G1.R0, 0];
      const R = G1.R0 * Math.exp(K * tt);
      const far = 1 - ramp(Math.log(R), Math.log(G1.fade[0]), Math.log(G1.fade[1]));
      return [R, b0 * far * ramp(tt, 0, 6 / FPS)];
    };
    const [r0, b0] = st(G1.echo[0], G1.echoB[0]); const [r1, b1] = st(G1.echo[1], G1.echoB[1]);
    this.u.uR0.value = r0; this.u.uB0.value = b0; this.u.uR1.value = r1; this.u.uB1.value = b1;
    if (b0 <= 0.001 && b1 <= 0.001 && this.t > 1) { this.mesh.visible = false; this.t = -1; }
  }
}

// ── 타인 On: 평소(단순화한 입체 껍데기 + 카테고리 심지) → 응시(머묾 · 반짝 · 입체로 변함 · 다가옴 · 측면 고정)
// 렌더 화면 한 변 = 장면 1.007 단위(DFIX 1.399, 50mm) × 방 축척
export const PEER_PLANE = 1.007 * 0.55;
const IDLE_K = 0.95;  // 평소: 2.3~3.2m 멀리 작게(v13). 바라보면 다가오며 커짐
const PULL = 0.3;     // 머무는 동안 내 쪽으로 최대 30% 다가오고 30% 부풂 → 화면에서 약 1.8배
export const NEAR_K = 0.7, NEAR_D = 0.7;   // 다가온 뒤: 0.7m 앞, 0.7배 — 처음(멀리)보다 화면에서 약 2.5~3배
export const GAZE_T = { dwell: [0, 28 / FPS], hover: [28 / FPS, 54 / FPS], flash: [34 / FPS, 48 / FPS], morph: [50 / FPS, 80 / FPS], go: [84 / FPS, 174 / FPS], lock: [148 / FPS, 180 / FPS] };
// (G1 3.0 프레임 284 기준: 머묾 284~312 · 반짝 312~338 · 네 갈래 빛 318~332 · 입체 334~364 · 다가옴 368~458 · 측면 432~464)
// 응시 과정이 다 보이도록 구간별로 느리게(v9): 깨어남·반짝 0.55배, 입체로 변함 0.55배, 다가옴 0.75배, 고정 1배
export const GAZE_RATE = (vt) => (vt < GAZE_T.go[0] ? 0.55 : vt < GAZE_T.go[1] ? 0.75 : 1);
export class PeerOn {
  constructor(src, { pos, cat, dim = 1, phase = 0 }) {
    this.group = new THREE.Group();
    this.sprite = new VideoSprite(src, PEER_PLANE, PEER_PLANE, { dim: 0.8, shared: true });
    this.sprite.mesh.renderOrder = 14;
    this.group.add(this.sprite.mesh);
    this.base = pos.clone(); this.cat = cat; this.dimK = dim; this.phase = phase;
    this.state = 'hidden'; this.riseT = 0; this.arrive = 0; this.hover = 0; this.react = -1; this.float = null;
    this.group.visible = false;
    this.pos = pos.clone();
  }
  play() { return this.sprite.play(); }
  rise(at) { this.state = 'rising'; this.arrive = at; this.riseT = -at; this.group.visible = true; }
  update(t, dt, camPos) {
    if (this.state === 'hidden') return;
    let op = 1, dy = 0;
    if (this.state === 'rising') {
      this.riseT += dt;
      const k = ramp(this.riseT, 0, 0.5);                    // 앞면이 닿는 순간부터 0.5초 동안 아래에서 떠오르며 켜짐(G1: 115px 아래에서)
      dy = -(1 - (1 - (1 - k) ** 3)) * 0.1 * this.base.distanceTo(camPos);
      op = ramp(this.riseT, 0, 12 / FPS);
      if (this.riseT >= 0.5) this.state = 'idle';
    }
    if (this.state === 'rising' || this.state === 'idle') {
      // 한자리에 고착되지 않고 느리게 떠다님 — 곡선, 스스로 다가오지는 않음
      const p = this.phase;
      this.float = this.float || new THREE.Vector3();
      this.float.set(this.base.x + 0.08 * Math.sin(t / 7.3 + p), this.base.y + 0.05 * Math.sin(t / 5.1 + 2 * p) + dy, this.base.z + 0.06 * Math.sin(t / 9.1 + 1.3 * p));
    }
    // 바라보는 만큼 내 쪽으로 끌려옴(머묾 중 멈춘 자리에서) — 시선을 떼면 제자리로
    if (this.float) this.pos.copy(this.float).lerp(camPos, PULL * this.hover);
    this.group.position.copy(this.pos);
    this.group.lookAt(camPos);
    const rk = this.react >= 0 ? bump(this.react, 0, 0.9) : 0;
    if (this.react >= 0) { this.react += dt; if (this.react > 0.9) this.react = -1; }
    this.group.scale.setScalar(IDLE_K * (1 + 0.10 * rk + PULL * this.hover));   // 바라보는 동안 다가오며 부풀고 밝아짐
    this.sprite.u.uOpacity.value = this.hidden ? 0 : op * this.dimK;
    this.sprite.u.uGain.value = 1 + 0.6 * this.hover + 0.9 * rk;
  }
}

// 응시 대상 전용: 응시 과정 영상(한 번) + 측면 고정 반복
export class PeerGaze {
  constructor(srcGaze, srcLock) {
    this.group = new THREE.Group();
    this.gaze = new VideoSprite(srcGaze, PEER_PLANE, PEER_PLANE, { loop: false });
    this.lock = new VideoSprite(srcLock, PEER_PLANE, PEER_PLANE);
    this.gaze.mesh.renderOrder = 15; this.lock.mesh.renderOrder = 15;
    this.group.add(this.gaze.mesh, this.lock.mesh);
    this.group.visible = false; this.lock.mesh.visible = false;
    this.peer = null; this.from = new THREE.Vector3(); this.to = new THREE.Vector3(); this.ctrl = new THREE.Vector3();
    this.phase = 'off'; this.react = -1; this.k = 1;
  }
  prime() { for (const s of [this.gaze, this.lock]) { const v = s.video; v.play().then(() => v.pause()).catch(() => {}); } }
  begin(peer, at = 0) {   // 머묾을 넘긴 뒤 시작 — 응시 영상은 at(초)부터. 시간은 JS 시계가 이끌고 영상은 따라옴(폰에서 영상 시간이 멈춰도 진행)
    this.peer = peer; this.phase = 'dwell'; this.clock = at; this.rate = 1;
    this.from.copy(peer.pos); this.group.position.copy(peer.pos); this.k0 = peer.group.scale.x;   // 머묾 끝 크기에서 이어서
    const v = this.gaze.video; try { v.currentTime = at; } catch (e) {} this.rate = GAZE_RATE(at); v.playbackRate = this.rate; v.play().catch(() => {});
    this.group.visible = true; this.gaze.mesh.visible = true; this.lock.mesh.visible = false;
    peer.sprite.u.uOpacity.value = 0; peer.hidden = true;
  }
  cancel() {
    if (!this.peer) return;
    this.gaze.video.pause(); this.group.visible = false; this.peer.hidden = false;
    this.peer = null; this.phase = 'off'; this.clock = 0;
  }
  time() { return this.phase === 'off' ? 0 : (this.clock || 0); }
  dur() { const d = this.gaze.video.duration; return isFinite(d) && d > 1 ? d : 207 / FPS; }
  commit(to) {          // 반짝 이후: 다가올 자리
    this.phase = 'go'; this.to.copy(to);
    const mid = this.from.clone().lerp(this.to, 0.5);
    const side = new THREE.Vector3().subVectors(this.to, this.from).cross(new THREE.Vector3(0, 1, 0)).normalize();
    this.ctrl.copy(mid).addScaledVector(side, 0.18).add(new THREE.Vector3(0, 0.08, 0));   // 직선 대신 곡선으로(G1 bow)
    
  }
  update(t, dt, camPos) {
    if (!this.peer) return;
    if (this.phase === 'dwell' || this.phase === 'go') {
      const r = GAZE_RATE(this.clock);
      this.clock += dt * r;
      const v = this.gaze.video;
      if (r !== this.rate) { this.rate = r; try { v.playbackRate = r; } catch (e) {} }
      if (v.paused && !v.ended) v.play().catch(() => {});
      if (v.readyState >= 2 && Math.abs(v.currentTime - this.clock) > 0.3 && this.clock < this.dur()) { try { v.currentTime = this.clock; } catch (e) {} }
    }
    const vt = this.time();
    if (this.phase === 'go' || this.phase === 'lock') {
      const u = smoother(ramp(vt, GAZE_T.go[0], GAZE_T.go[1]));
      const a = this.from, b = this.ctrl, c = this.to, v = 1 - u;
      this.group.position.set(v * v * a.x + 2 * v * u * b.x + u * u * c.x, v * v * a.y + 2 * v * u * b.y + u * u * c.y, v * v * a.z + 2 * v * u * b.z + u * u * c.z);
      if (this.phase === 'go' && vt >= this.dur() - 0.05) {
        this.phase = 'lock'; this.gaze.mesh.visible = false; this.lock.mesh.visible = true; this.lock.video.currentTime = 0; this.lock.play();
      }
    } else {
      this.group.position.copy(this.peer.pos);
    }
    this.group.lookAt(camPos);
    const rk = this.react >= 0 ? bump(this.react, 0, 0.9) : 0;
    if (this.react >= 0) { this.react += dt; if (this.react > 0.9) this.react = -1; }
    // 크기: 제자리에서 반짝·입체로 변하는 동안은 머묾 끝 크기 유지 → 다가오는 동안 NEAR_K로(거리가 줄어 화면에서는 계속 커짐)
    const mk = smoother(ramp(vt, GAZE_T.go[0], GAZE_T.go[1]));
    this.group.scale.setScalar(((this.k0 || 1) + (NEAR_K - (this.k0 || 1)) * mk) * (1 + 0.10 * rk));
    for (const s of [this.gaze, this.lock]) s.u.uGain.value = 1 + 0.9 * rk;
  }
}

// ── 화면 위 효과(2D): 반짝(네 갈래 빛) · flit 빛 궤적
export class Fx {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d'); this.items = []; this.resize(); window.addEventListener('resize', () => this.resize()); }
  resize() { const d = Math.min(window.devicePixelRatio || 1, 2); this.d = d; this.c.width = innerWidth * d; this.c.height = innerHeight * d; }
  glint(getPos, dur = 14 / FPS) { this.items.push({ type: 'glint', getPos, t: 0, dur }); }
  flit(from, getTo, dur = 26 / FPS, onArrive) { this.items.push({ type: 'flit', from, getTo, t: -0.2, dur, onArrive, done: false }); }
  update(dt) {
    const g = this.g, d = this.d; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, innerWidth, innerHeight);
    g.globalCompositeOperation = 'lighter';
    this.items = this.items.filter((it) => {
      it.t += dt;
      if (it.type === 'glint') {
        const p = it.getPos(); if (!p) return it.t < it.dur;
        const b = bump(it.t, 0, it.dur), L = 46 * (0.6 + 0.4 * b);
        const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, L * 0.6);
        gr.addColorStop(0, `rgba(255,220,180,${0.35 * b})`); gr.addColorStop(1, 'rgba(255,220,180,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, L * 0.6, 0, Math.PI * 2); g.fill();
        for (const [dx, dy] of [[1, 0], [0, 1]]) {        // 가는 네 갈래 빛
          const lg = g.createLinearGradient(p.x - dx * L, p.y - dy * L, p.x + dx * L, p.y + dy * L);
          lg.addColorStop(0, 'rgba(255,240,225,0)'); lg.addColorStop(0.5, `rgba(255,245,235,${0.9 * b})`); lg.addColorStop(1, 'rgba(255,240,225,0)');
          g.strokeStyle = lg; g.lineWidth = 1; g.beginPath(); g.moveTo(p.x - dx * L, p.y - dy * L); g.lineTo(p.x + dx * L, p.y + dy * L); g.stroke();
        }
        return it.t < it.dur;
      }
      if (it.type === 'flit') {
        const to = it.getTo(); if (!to) return false;
        const P0 = it.from, P3 = to;
        const P1 = { x: P0.x + (P3.x - P0.x) * 0.15, y: Math.min(P0.y, P3.y) - innerHeight * 0.16 };    // 손끝 → 위로 부드럽게 휘어 하트로(3차 베지어 한 줄)
        const P2 = { x: P3.x - (P3.x - P0.x) * 0.25 - 30, y: P3.y - innerHeight * 0.12 };
        const B = (u) => { const v = 1 - u; return { x: v * v * v * P0.x + 3 * v * v * u * P1.x + 3 * v * u * u * P2.x + u * u * u * P3.x, y: v * v * v * P0.y + 3 * v * v * u * P1.y + 3 * v * u * u * P2.y + u * u * u * P3.y }; };
        if (it.t < 0) {                    // 출발 전: 손끝에 빛이 살짝 모임
          const b = ramp(it.t, -0.2, 0);
          const gr = g.createRadialGradient(P0.x, P0.y, 0, P0.x, P0.y, 14);
          gr.addColorStop(0, `rgba(255,236,220,${0.7 * b})`); gr.addColorStop(1, 'rgba(255,236,220,0)');
          g.fillStyle = gr; g.beginPath(); g.arc(P0.x, P0.y, 14, 0, Math.PI * 2); g.fill(); return true;
        }
        const head = smoother(it.t / it.dur);         // 천천히 출발 → 빠르게 → 천천히 닿음
        const after = it.t - it.dur;
        const fade = after > 0 ? 1 - ramp(after, 0, 6 / FPS) : 1;
        if (head >= 1 && !it.done) { it.done = true; it.onArrive && it.onArrive(); }
        const tail = Math.max(0, head - 0.28);        // 지나온 궤적의 뒤 28%만
        const N = 28;
        for (let i = 0; i < N; i++) {
          const u0 = tail + (head - tail) * (i / N), u1 = tail + (head - tail) * ((i + 1) / N);
          const a = B(u0), b2 = B(u1), k = (i + 1) / N;
          g.strokeStyle = `rgba(255,240,228,${(0.15 + 0.85 * k) * fade})`; g.lineWidth = 1 + 3 * k; g.lineCap = 'round';
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b2.x, b2.y); g.stroke();
        }
        const h = B(head); const gr = g.createRadialGradient(h.x, h.y, 0, h.x, h.y, 10);
        gr.addColorStop(0, `rgba(255,246,236,${0.9 * fade})`); gr.addColorStop(1, 'rgba(255,246,236,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(h.x, h.y, 10, 0, Math.PI * 2); g.fill();
        return after < 6 / FPS;
      }
      return false;
    });
  }
}

// ── 타인 On 카드(사용자 UI: P2 앵커 패널 레이어) — On이 앉은 왼쪽 위 모서리에서 0.3→1배로 열림, 뒤는 글래스 흐림
//    레이어 원본 1920×1080 중 패널 범위(734,337)–(1231,894) = 497×557, 하트(좋아요) 버튼 중심 (406,290) 반지름 27
export const PANEL = { w: 497, h: 557, heart: [406, 290], heartR: 27 };
export class Panel {
  constructor(el) {
    this.el = el; this.open = 0; this.t = -1; this.liked = false; this.hoverHeart = false;
    this.lay = {}; for (const n of ['line', 'contA', 'prev1', 'prev2']) this.lay[n] = el.querySelector('.l-' + n);
  }
  show() { this.t = 0; this.el.hidden = false; this.liked = false; this.el.classList.remove('liked', 'hover'); }
  hide() { this.t = -1; this.el.hidden = true; this.el.classList.remove('liked', 'hover'); this.hoverHeart = false; }
  // 화면 위 On 위치(px)에 맞춰 놓기
  place(on, scale) {
    if (this.t < 0) return;
    const sc = 0.3 + 0.7 * (1 - (1 - ramp(this.t, 0, 17 / FPS)) ** 3);
    const op = ramp(this.t, 0, 14 / FPS);
    const s = scale * sc;
    this.el.style.transform = `translate(${on.x + 0.05 * PANEL.w * scale}px, ${on.y + 0.05 * PANEL.w * scale}px) scale(${s})`;
    this.el.style.opacity = op;
    this.scale = scale; this.tl = { x: on.x + 0.05 * PANEL.w * scale, y: on.y + 0.05 * PANEL.w * scale };
    const L = (a, b) => ramp(this.t, (a - 72) / FPS, (b - 72) / FPS);     // G3 2.1 프레임 기준(카드 72f 시작)
    const seq = { line: L(82, 96), contA: L(84, 106), prev1: L(98, 118), prev2: L(106, 126) };
    for (const n in seq) { const o = seq[n]; this.lay[n].style.opacity = o; this.lay[n].style.transform = `translateY(${4 * (1 - o)}px)`; }
    this.ready = this.t > (126 - 72) / FPS;
  }
  update(dt) { if (this.t >= 0) this.t += dt; }
  heartScreen() {
    if (this.t < 0 || !this.tl) return null;
    return { x: this.tl.x + PANEL.heart[0] * this.scale, y: this.tl.y + PANEL.heart[1] * this.scale, r: PANEL.heartR * this.scale };
  }
  setHover(on) { if (on !== this.hoverHeart) { this.hoverHeart = on; this.el.classList.toggle('hover', on && !this.liked); } }
  like() { this.liked = true; this.el.classList.remove('hover'); this.el.classList.add('liked'); }
}
