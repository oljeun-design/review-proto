// 둘러보기 입력: 폰 자이로(3DoF) 또는 드래그(노트북·센서 없음) + 탭·핀치·휠
import * as THREE from 'three';

const DEG = Math.PI / 180;
const ZEE = new THREE.Vector3(0, 0, 1);
const Q_X = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // 카메라가 기기 뒤쪽을 보게 -90° (x)
const _q0 = new THREE.Quaternion();
const _euler = new THREE.Euler();

function screenAngle() {
  const a = (screen.orientation && typeof screen.orientation.angle === 'number')
    ? screen.orientation.angle : (window.orientation || 0);
  return a * DEG;
}

export class Look {
  constructor(el, camera) {
    this.el = el;
    this.camera = camera;
    this.mode = 'drag';           // 'gyro' | 'drag'
    this.ori = { a: 0, b: 0, g: 0, has: false };
    this.yaw = 0; this.pitch = -0.5;
    this.target = new THREE.Quaternion();
    this.smooth = 0.35;
    this.onTap = null; this.onPinchStart = null; this.onPinch = null; this.onWheel = null; this.onSwipe = null; this.onLongPress = null; this.onLongEnd = null;
    this._ptrs = new Map();
    this._gesture = null;
    this._onOri = (e) => {
      if (e.alpha == null && e.beta == null && e.gamma == null) return;
      this.ori.a = e.alpha || 0; this.ori.b = e.beta || 0; this.ori.g = e.gamma || 0; this.ori.has = true;
    };
    this._bindPointers();
  }

  // 반드시 사용자 탭 안에서 '동기적으로' 호출 (iOS 권한 팝업 조건)
  requestGyro() {
    const DOE = window.DeviceOrientationEvent;
    if (!DOE) return Promise.resolve('unsupported');
    if (typeof DOE.requestPermission === 'function') {
      // iOS는 허용해야 이벤트가 오고, 최근 Chrome도 이 함수를 가짐 → 결과와 상관없이 듣고, 실제 값이 오는지로 판단
      this._listen();
      return DOE.requestPermission().catch(() => 'denied');
    }
    this._listen();
    return Promise.resolve('granted');
  }
  _listen() { window.addEventListener('deviceorientation', this._onOri, true); }

  waitForData(ms = 1500) {
    return new Promise((res) => {
      const t0 = performance.now();
      const tick = () => {
        if (this.ori.has) return res(true);
        if (performance.now() - t0 > ms) return res(false);
        setTimeout(tick, 60);
      };
      tick();
    });
  }

  setMode(m) { this.mode = m; }
  setView(yaw, pitch) { this.yaw = yaw; this.pitch = pitch; }

  update() {
    if (this.mode === 'gyro' && this.ori.has) {
      _euler.set(this.ori.b * DEG, this.ori.a * DEG, -this.ori.g * DEG, 'YXZ');
      this.target.setFromEuler(_euler);
      this.target.multiply(Q_X);
      this.target.multiply(_q0.setFromAxisAngle(ZEE, -screenAngle()));
    } else {
      _euler.set(this.pitch, this.yaw, 0, 'YXZ');
      this.target.setFromEuler(_euler);
    }
    // 손떨림 줄이기
    if (this.camera.quaternion.angleTo(this.target) > 0.6) this.camera.quaternion.copy(this.target);
    else this.camera.quaternion.slerp(this.target, this.smooth);
  }

  // ── 포인터: 탭 / 드래그 / 핀치 ──
  _bindPointers() {
    const el = this.el;
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture?.(e.pointerId);
      this._ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
      if (this._ptrs.size === 1) this._swipeFrom = { x: e.clientX, y: e.clientY };
      if (this._ptrs.size === 1) {
        this._gesture = { t0: performance.now(), moved: false, multi: false, long: false };
        clearTimeout(this._lpT);
        this._lpT = setTimeout(() => { const g = this._gesture; if (g && !g.moved && !g.multi) { g.long = true; this.onLongPress && this.onLongPress(); } }, 550);
      } else if (this._ptrs.size === 2) {
        if (this._gesture) this._gesture.multi = true;
        this._pinchD0 = this._pinchDist();
        this.onPinchStart && this.onPinchStart();
      }
    });
    el.addEventListener('pointermove', (e) => {
      const p = this._ptrs.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      const g = this._gesture;
      if (!g) return;
      if (this._ptrs.size >= 2) {
        const d = this._pinchDist();
        if (this._pinchD0 > 10) this.onPinch && this.onPinch(d / this._pinchD0);
        return;
      }
      if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 9) g.moved = true;
      if (g.moved && !g.multi && this.mode === 'drag') {
        const k = (this.camera.fov * DEG) / window.innerHeight;
        this.yaw += dx * k;
        this.pitch = THREE.MathUtils.clamp(this.pitch + dy * k, -1.45, 1.45);
      }
    });
    const end = (e) => {
      if (!this._ptrs.has(e.pointerId)) return;
      this._ptrs.delete(e.pointerId);
      const g = this._gesture;
      if (this._ptrs.size === 0) {
        clearTimeout(this._lpT);
        const dt = performance.now() - (g ? g.t0 : 0);
        const p0 = { x: e.clientX, y: e.clientY };
        if (g && g.long) { this.onLongEnd && this.onLongEnd(); }
        else if (g && !g.moved && !g.multi && dt < 600) {
          this.onTap && this.onTap();
        } else if (g && g.moved && !g.multi && dt < 900 && this._swipeFrom) {
          const dx = p0.x - this._swipeFrom.x, dy = p0.y - this._swipeFrom.y;
          if (dy < -50 && Math.abs(dy) > Math.abs(dx)) this.onSwipe && this.onSwipe(dx, dy);   // 위로 튕기기
        }
        this._gesture = null;
      }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.onWheel && this.onWheel(e.deltaY); }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  _pinchDist() {
    const pts = [...this._ptrs.values()];
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }
}
