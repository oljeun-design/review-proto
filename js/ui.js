// 화면 UI: 하단 두 줄 안내, 바라보기 링, 겨눔점, 토스트, 시작 화면
const $ = (s) => document.querySelector(s);

export const ui = {
  hint: $('#hint'),
  gaze: $('#gaze'),
  gazeProg: $('#gaze .prog'),
  aim: $('#aim'),
  toastEl: $('#toast'),
  start: $('#start'),
  startBtn: $('#startBtn'),
  realign: $('#realign'),
  debug: $('#debug'),
  _hintKey: '',
  _toastT: 0,

  // { tag, tip, main, sub, actions:[{label, primary, onClick}] }
  setHint(h, key) {
    const k = key || JSON.stringify([h.tag, h.tip, h.main, h.sub, (h.actions || []).map((a) => a.label)]);
    if (k === this._hintKey) return;
    this._hintKey = k;
    const el = this.hint;
    el.classList.add('fade');
    clearTimeout(this._hintT);
    this._hintT = setTimeout(() => {
      const tag = el.querySelector('.tag'), tip = el.querySelector('.tip');
      tag.hidden = !h.tag; tag.textContent = h.tag || '';
      tip.hidden = !h.tip; tip.textContent = h.tip || '';
      el.querySelector('.main').textContent = h.main || '';
      el.querySelector('.sub').textContent = h.sub || '';
      const box = el.querySelector('.actions');
      box.innerHTML = '';
      for (const a of h.actions || []) {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = a.label;
        if (a.primary) b.className = 'primary';
        b.addEventListener('click', (e) => { e.stopPropagation(); a.onClick(); });
        box.appendChild(b);
      }
      el.classList.remove('fade');
    }, 260);
  },
  setTip(text) {
    const tip = this.hint.querySelector('.tip');
    tip.hidden = !text; tip.textContent = text || '';
  },
  setGaze(progress) {
    const on = progress > 0.02;
    this.gaze.classList.toggle('on', on);
    this.gazeProg.style.strokeDashoffset = String(150.8 * (1 - Math.min(1, progress)));
  },
  setAim(on) { this.aim.classList.toggle('on', on); },
  toast(msg, ms = 2800) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('on');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => this.toastEl.classList.remove('on'), ms);
  },
  hideStart() { this.start.classList.add('hide'); setTimeout(() => { this.start.style.display = 'none'; }, 520); },
};
