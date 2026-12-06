// 시작 화면(온보딩) 배경: 3D On들이 깊이를 두고 떠다님
// 그래픽 = 블렌더 확정본 렌더(내 On bf_loop_1.1 · 타인 On 측면 고정 peer_lock_1.0 · 먼 타인 On peer_idle_focus_1.0), 검정 바탕 → 화면(screen) 합성
const start = document.getElementById('start');
const cv = document.getElementById('startFx');
if (start && cv) {
  const g = cv.getContext('2d');
  const off = document.createElement('canvas'); const og = off.getContext('2d');   // 멀거나 아주 가까운 On은 낮은 해상도로 그렸다 키워 흐리게(초점 밖)
  const mk = (src, t0 = 0) => {
    const v = document.createElement('video');
    v.src = src; v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = true; v.preload = 'auto';
    v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
    if (t0) v.addEventListener('loadedmetadata', () => { try { v.currentTime = t0; } catch (e) {} }, { once: true });
    v.play().catch(() => {});
    return v;
  };
  const V = {
    me: mk('assets/bf_loop_1.1.mp4'),
    lockA: mk('assets/peer_lock_1.0.mp4'),
    lockB: mk('assets/peer_lock_1.0.mp4', 1.4),       // 같은 On이 같은 박자로 날갯짓하지 않게
    far: mk('assets/peer_idle_focus_1.0.mp4'),
  };
  // x·y: 화면 비율, s: 화면 폭 대비 크기, z: 가까움(0 멀리 ~ 1 가까이), blur: 초점 밖 정도, op: 밝기, flip: 좌우 뒤집기
  // 포스터 구도(12/07): 주인공 하나(내 On) + 위 왼쪽 조연 → 오른쪽 아래 작은 On으로 이어지는 대각선, 위쪽 여백은 검정으로 비워 둠, 가장자리에 걸친 흐린 On으로 화면 밖까지 공간이 이어지게
  const ITEMS = [
    { v: 'far', x: .86, y: .07, s: .24, z: .10, blur: 5, op: .5 },                 // 먼 점 — 오른쪽 위 균형
    { v: 'far', x: .09, y: .44, s: .22, z: .14, blur: 4, op: .42, flip: true },     // 먼 점 — 왼쪽 아래 균형
    { v: 'lockA', x: .21, y: .14, s: .64, z: .6, op: .9, flip: true },             // 조연
    { v: 'me', x: .63, y: .30, s: 1.3, z: .9, op: 1 },                             // 주인공: 내 On
    { v: 'lockB', x: .88, y: .51, s: .44, z: .42, blur: 1.5, op: .8 },             // 대각선 끝
    { v: 'lockA', x: 1.03, y: .76, s: 1.5, z: 1.0, blur: 14, op: .3, edge: true },   // edge: 넓은 화면에서도 화면 오른쪽 끝에 걸침             // 오른쪽 가장자리에 걸친 흐린 On(깊이)
  ].map((it, i) => ({ ...it, ph: i * 1.7 }));

  let W = 0, H = 0, D = 1;
  const resize = () => { D = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; cv.width = W * D; cv.height = H * D; };
  resize(); addEventListener('resize', resize);

  // 시차: 손가락·마우스 위치, 또는 (권한 없이 오는 기기에서는) 기울기
  const tilt = { x: 0, y: 0 }, cur = { x: 0, y: 0 };
  addEventListener('pointermove', (e) => { tilt.x = e.clientX / W - .5; tilt.y = e.clientY / H - .5; }, { passive: true });
  addEventListener('deviceorientation', (e) => {
    if (e.gamma == null) return;
    tilt.x = Math.max(-1, Math.min(1, e.gamma / 30)) * .5; tilt.y = Math.max(-1, Math.min(1, (e.beta - 50) / 30)) * .5;
  });

  const ready = (v) => v.readyState >= 2 && v.videoWidth > 0;
  let t0 = performance.now(), alive = true;
  function frame(now) {
    if (!alive) return;
    if (start.classList.contains('hide')) { stop(); return; }
    const t = (now - t0) / 1000;
    cur.x += (tilt.x - cur.x) * .04; cur.y += (tilt.y - cur.y) * .04;
    g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';
    const appear = Math.min(1, t / 1.6);
    // 포스터 판: 폰 세로 화면 비율(폭 ≤ 높이 × 0.6)로 가운데에 — 데스크톱·가로 화면에서 커지지 않게. 글 칸(최대 520px)과 폭을 맞춤
    const PW = Math.min(W, H * 0.6), PX = (W - PW) / 2;                  // 화면이 열리며 천천히 나타남
    for (const it of ITEMS) {
      const v = V[it.v]; if (!ready(v)) continue;
      const z = it.z, p = it.ph;
      let x = it.x, y = it.y;
      if (it.cross) { const u = ((t + p * 3) / it.cross) % 1; x = -.25 + 1.5 * u; y += .05 * Math.sin(u * Math.PI * 2); }
      // 느리게 떠다님 — 가까울수록 크게
      x += (.007 + .012 * z) * Math.sin(t / (6.3 + p) + p);
      y += (.006 + .010 * z) * Math.sin(t / (4.7 + p * .6) + 2 * p);
      x -= cur.x * (z - .4) * .09; y -= cur.y * (z - .4) * .06;
      const s = it.s * PW * (1 + .025 * Math.sin(t / 3.1 + p));
      const cx = it.edge ? W - (1 - x) * PW : PX + x * PW, cy = y * H;
      g.globalAlpha = it.op * appear * (it.cross ? Math.sin(Math.PI * Math.min(1, Math.max(0, (x + .25) / 1.5))) : 1);
      g.save(); g.translate(cx, cy); if (it.flip) g.scale(-1, 1);
      if (it.blur) {
        const k = 1 + it.blur * .45, os = Math.max(12, Math.round(s * D / k));
        off.width = os; off.height = os; og.drawImage(v, 0, 0, os, os);
        g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
        g.drawImage(off, -s / 2, -s / 2, s, s);
      } else g.drawImage(v, -s / 2, -s / 2, s, s);
      g.restore();
    }
    g.globalAlpha = 1;
    requestAnimationFrame(frame);
  }
  function stop() {
    alive = false;
    setTimeout(() => { for (const v of Object.values(V)) { v.pause(); v.removeAttribute('src'); v.load(); } }, 600);
  }
  requestAnimationFrame(frame);
}
