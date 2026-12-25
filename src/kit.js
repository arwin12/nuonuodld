// 公共工具：糖果质感材质、画布贴图、合成音效
import * as THREE from 'three';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = (arr) => arr[(Math.random() * arr.length) | 0];
export const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// 软塑料 / 糖果质感：标准 PBR + 菲涅尔柔边光
export function candy(color, o = {}) {
  const { rim = 0.26, glow = 0, ...rest } = o; // glow: 按自身颜色自发光
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0, ...rest });
  m.onBeforeCompile = (s) => {
    s.uniforms.uRim = { value: rim }; s.uniforms.uGlow = { value: glow };
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uRim, uGlow;')
      .replace('#include <opaque_fragment>', `
        float rimF = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.6);
        outgoingLight += mix(diffuseColor.rgb, vec3(1.0), 0.45) * rimF * uRim + diffuseColor.rgb * uGlow;
        #include <opaque_fragment>`);
  };
  m.userData.rim = rim; m.userData.glow = glow;
  m.customProgramCacheKey = () => 'candy';
  return m;
}

export function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

export function mesh(geo, mat, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}

// ---------- 声音（全部由 WebAudio 实时合成，无素材文件） ----------
class Sfx {
  constructor() { this.muted = false; this.ctx = null; }
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.5;
    const comp = c.createDynamicsCompressor();
    this.master.connect(comp); comp.connect(c.destination);
    this.music = c.createGain(); this.music.gain.value = 0.22; this.music.connect(this.master);
    const n = this.noiseBuf = c.createBuffer(1, c.sampleRate * 0.5, c.sampleRate);
    const d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.next = c.currentTime + 0.1; this.step = 0;
    setInterval(() => this.tick(), 60);
  }
  toggle() { this.muted = !this.muted; if (this.ctx) this.master.gain.value = this.muted ? 0 : 0.5; return this.muted; }
  tone(f0, f1, dur, vol = 0.3, type = 'sine', at = 0, out) {
    if (!this.ctx) return;
    const c = this.ctx, t = Math.max(c.currentTime, at || 0), o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(out || this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  noise(freq, dur, vol = 0.3, q = 1) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + dur);
  }
  // v: 0~1，按距离衰减
  play(name, v = 1) {
    if (!this.ctx || v < 0.03) return;
    switch (name) {
      case 'shoot': this.tone(rand(820, 920), 260, 0.1, 0.16 * v, 'triangle'); this.noise(1800, 0.04, 0.08 * v); break;
      case 'splat': this.noise(700, 0.12, 0.25 * v, 1.5); this.tone(300, 120, 0.1, 0.15 * v); break;
      case 'hit': this.tone(1300, 1700, 0.07, 0.2 * v, 'sine'); break;
      case 'jump': this.tone(330, 720, 0.16, 0.2 * v); break;
      case 'boing': this.tone(180, 760, 0.34, 0.35 * v, 'triangle'); this.tone(270, 900, 0.3, 0.12 * v); break;
      case 'roll': this.noise(420, 0.35, 0.3 * v, 2); this.tone(160, 420, 0.3, 0.2 * v, 'triangle'); break;
      case 'bonk': this.tone(240, 70, 0.2, 0.5 * v, 'triangle'); this.noise(900, 0.08, 0.35 * v); break;
      case 'launch': this.tone(500, 2600, 1.1, 0.16 * v, 'sine'); this.noise(2600, 0.5, 0.25 * v, 0.6); break;
      case 'boom': this.tone(rand(85, 120), 34, 0.55, 0.6 * v); this.noise(500, 0.45, 0.5 * v, 0.6); this.noise(5200, 0.5, 0.12 * v, 0.5); break;
      case 'birthday': [[67, 0], [67, 0.75], [69, 1], [67, 2], [72, 3], [71, 4]].forEach(([n, b]) => { const f = 440 * 2 ** ((n - 69) / 12); this.tone(f, f, 0.5, 0.26 * v, 'triangle', this.ctx.currentTime + b * 0.42); this.tone(f * 2, f * 2, 0.3, 0.08 * v, 'sine', this.ctx.currentTime + b * 0.42); }); break;
      case 'freeze': [1900, 2500, 3100].forEach((f, i) => this.tone(f, f * 0.9, 0.25, 0.16 * v, 'triangle', this.ctx.currentTime + i * 0.05)); this.noise(4200, 0.2, 0.25 * v); break;
      case 'fear': this.tone(420, 90, 0.8, 0.4 * v, 'sawtooth'); this.tone(445, 96, 0.8, 0.3 * v, 'sine'); this.noise(300, 0.5, 0.3 * v); break;
      case 'fly': [523, 784, 1046, 1568].forEach((f, i) => this.tone(f, f * 1.02, 0.35, 0.16 * v, 'triangle', this.ctx.currentTime + i * 0.06)); this.noise(700, 0.4, 0.35 * v, 0.6); break;
      case 'swing': this.noise(1100, 0.16, 0.3 * v, 0.8); break;
      case 'fish': this.noise(1500, 0.14, 0.8 * v, 0.7); this.tone(420, 90, 0.22, 0.45 * v, 'square'); this.tone(900, 1500, 0.18, 0.15 * v); break;
      case 'slam': this.tone(130, 38, 0.4, 0.7 * v); this.noise(260, 0.3, 0.5 * v); break;
      case 'pickup': [660, 880, 1320].forEach((f, i) => this.tone(f, f, 0.14, 0.2 * v, 'triangle', this.ctx.currentTime + i * 0.07)); break;
      case 'ko': this.tone(700, 110, 0.5, 0.35 * v, 'triangle'); break;
      case 'kill': [784, 988, 1318].forEach((f, i) => this.tone(f, f, 0.2, 0.25 * v, 'square', this.ctx.currentTime + i * 0.08)); break;
      case 'count': this.tone(520, 520, 0.18, 0.3, 'triangle'); break;
      case 'go': this.tone(1040, 1040, 0.45, 0.35, 'triangle'); break;
      case 'end': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f, 0.4, 0.25, 'triangle', this.ctx.currentTime + i * 0.14)); break;
      case 'ui': this.tone(600, 900, 0.08, 0.2); break;
    }
  }
  tick() { // 欢快的小循环 BGM
    const c = this.ctx;
    if (c.currentTime - this.next > 0.5) this.next = c.currentTime + 0.05;
    const N = (m) => 440 * 2 ** ((m - 69) / 12), spb = 60 / 132 / 2;
    const chords = [[60, 64, 67], [67, 71, 74], [69, 72, 76], [65, 69, 72]];
    const mel = [76, 0, 79, 76, 0, 74, 72, 0, 74, 0, 79, 74, 0, 71, 67, 0, 72, 0, 76, 72, 0, 81, 79, 76, 77, 0, 76, 74, 72, 0, 74, 0];
    while (this.next < c.currentTime + 0.2) {
      const s = this.step % 32, ch = chords[(s / 8) | 0], t = this.next;
      if (mel[s] && ((this.step / 32 | 0) % 4) !== 3) this.tone(N(mel[s]), N(mel[s]), 0.22, 0.4, 'triangle', t, this.music);
      if (s % 4 === 0) this.tone(N(ch[0] - 24), N(ch[0] - 24), 0.26, 0.6, 'triangle', t, this.music);
      if (s % 2 === 1) ch.forEach((n) => this.tone(N(n), N(n), 0.09, 0.14, 'square', t, this.music));
      this.next += spb; this.step++;
    }
  }
}
export const sfx = new Sfx();
