import { useEffect, useRef } from 'react';
import { useActiveSeason } from './seasonHooks';
import type { ThemeKey } from '../../utils/season';

/**
 * Hiệu ứng toàn trang theo mùa và dịp lễ (canvas phủ cả màn hình, không bắt chuột).
 * Tết: hoa đào, hoa mai rơi kèm pháo hoa; Noel và Đông: tuyết; Trung thu: đèn lồng bay lên;
 * Xuân: cánh hoa; Thu: lá rơi; Halloween: đốm lửa bay lên; Hè và Biển: bong bóng.
 * Tự tắt khi máy đặt "giảm chuyển động" hoặc khi tab bị ẩn.
 */
type Particle = { x: number; y: number; d: number; r: number; s: number; rot: number; vr: number; col: string; kind: string; flake?: boolean };
interface Fx {
  per: number;
  up?: boolean;
  fireworks?: boolean;
  make: (p: Particle, rnd: () => number) => void;
  draw: (g: CanvasRenderingContext2D, p: Particle) => void;
}

const TAU = Math.PI * 2;
const pick = <T,>(list: T[], rnd: () => number) => list[Math.floor(rnd() * list.length)];

const flowerDraw = (g: CanvasRenderingContext2D, p: Particle) => {
  p.rot += p.vr;
  g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.globalAlpha = 0.95; g.fillStyle = p.col;
  if (p.kind === 'petal') { g.beginPath(); g.ellipse(0, 0, p.r * 0.55, p.r, 0, 0, TAU); g.fill(); g.restore(); return; }
  for (let k = 0; k < 5; k += 1) { g.rotate(TAU / 5); g.beginPath(); g.ellipse(0, -p.r * 0.6, p.r * 0.45, p.r * 0.6, 0, 0, TAU); g.fill(); }
  g.fillStyle = p.col === '#ffc61a' ? '#d96c00' : '#c2185b'; g.beginPath(); g.arc(0, 0, p.r * 0.25, 0, TAU); g.fill();
  g.restore();
};

const snowDraw = (g: CanvasRenderingContext2D, p: Particle) => {
  if (!p.flake) {
    g.globalAlpha = 0.5; g.fillStyle = '#6f8db0'; g.beginPath(); g.arc(p.x, p.y, p.r + 1.1, 0, TAU); g.fill();
    g.globalAlpha = 0.95; g.fillStyle = '#fff'; g.beginPath(); g.arc(p.x, p.y, p.r, 0, TAU); g.fill();
    return;
  }
  p.rot += p.vr;
  g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.lineCap = 'round';
  for (let pass = 0; pass < 2; pass += 1) {
    g.globalAlpha = pass ? 0.95 : 0.45; g.strokeStyle = pass ? '#fff' : '#5f7fa6'; g.lineWidth = pass ? 1.6 : 3.4;
    for (let k = 0; k < 6; k += 1) {
      g.rotate(TAU / 6); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -p.r);
      g.moveTo(0, -p.r * 0.55); g.lineTo(p.r * 0.28, -p.r * 0.78); g.moveTo(0, -p.r * 0.55); g.lineTo(-p.r * 0.28, -p.r * 0.78); g.stroke();
    }
  }
  g.restore();
};
const snowMake = (p: Particle, rnd: () => number) => {
  p.flake = rnd() < 0.28; p.r = p.flake ? 6 + rnd() * 7 : 1.6 + rnd() * 2.6; p.s = p.flake ? 0.5 + rnd() * 0.6 : 0.5 + rnd() * 0.9;
  p.rot = rnd() * TAU; p.vr = (rnd() - 0.5) * 0.02;
};

const glowOrb = (g: CanvasRenderingContext2D, p: Particle, color: string) => {
  const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 3);
  gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(255,214,120,0)');
  g.globalAlpha = 1; g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, p.r * 3, 0, TAU); g.fill();
};

const FX: Partial<Record<ThemeKey, Fx>> = {
  tet: {
    per: 34, fireworks: true,
    make: (p, rnd) => {
      const t = rnd(); p.kind = t < 0.2 ? 'petal' : 'flower'; p.r = p.kind === 'petal' ? 4 + rnd() * 3 : 6 + rnd() * 6; p.s = 0.5 + rnd() * 0.7;
      p.rot = rnd() * TAU; p.vr = (rnd() - 0.5) * 0.05; p.col = t < 0.75 ? pick(['#ff9fbf', '#ffb6cf', '#f77ba6'], rnd) : '#ffc61a';
    },
    draw: flowerDraw,
  },
  xuan: {
    per: 22,
    make: (p, rnd) => { p.kind = rnd() < 0.5 ? 'petal' : 'flower'; p.r = p.kind === 'petal' ? 4 + rnd() * 3 : 5 + rnd() * 5; p.s = 0.4 + rnd() * 0.6; p.rot = rnd() * TAU; p.vr = (rnd() - 0.5) * 0.04; p.col = pick(['#ffc2d6', '#ffd6e5', '#f9a8c9'], rnd); },
    draw: flowerDraw,
  },
  noel: { per: 80, make: snowMake, draw: snowDraw },
  dong: { per: 60, make: snowMake, draw: snowDraw },
  thu: {
    per: 16,
    make: (p, rnd) => { p.r = 7 + rnd() * 6; p.s = 0.6 + rnd() * 0.8; p.rot = rnd() * TAU; p.vr = (rnd() - 0.5) * 0.06; p.col = pick(['#c2410c', '#d97706', '#a16207', '#b45309'], rnd); },
    draw: (g, p) => {
      p.rot += p.vr; g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.globalAlpha = 0.92; g.fillStyle = p.col;
      g.beginPath(); g.moveTo(0, -p.r); g.quadraticCurveTo(p.r * 0.9, -p.r * 0.2, 0, p.r); g.quadraticCurveTo(-p.r * 0.9, -p.r * 0.2, 0, -p.r); g.fill();
      g.strokeStyle = 'rgba(80,30,0,.45)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -p.r); g.lineTo(0, p.r); g.stroke(); g.restore();
    },
  },
  'trung-thu': {
    per: 18, up: true,
    make: (p, rnd) => { p.r = 5 + rnd() * 6; p.s = 0.3 + rnd() * 0.45; p.col = pick(['#ff8a3d', '#ffc24a', '#ff5d7a'], rnd); },
    draw: (g, p) => {
      glowOrb(g, p, 'rgba(255,214,120,.55)');
      g.fillStyle = p.col; g.beginPath(); g.ellipse(p.x, p.y, p.r * 0.85, p.r, 0, 0, TAU); g.fill();
      g.fillStyle = '#ffd36b'; g.fillRect(p.x - p.r * 0.45, p.y - p.r - 2, p.r * 0.9, 2.5); g.fillRect(p.x - p.r * 0.45, p.y + p.r - 0.5, p.r * 0.9, 2.5);
    },
  },
  halloween: {
    per: 26, up: true,
    make: (p, rnd) => { p.r = 2 + rnd() * 4; p.s = 0.4 + rnd() * 0.9; p.col = pick(['#fb923c', '#f97316', '#fdba74'], rnd); },
    draw: (g, p) => { glowOrb(g, p, 'rgba(251,146,60,.5)'); g.globalAlpha = 0.95; g.fillStyle = p.col; g.beginPath(); g.arc(p.x, p.y, p.r, 0, TAU); g.fill(); },
  },
  ha: {
    per: 22, up: true,
    make: (p, rnd) => { p.r = 4 + rnd() * 9; p.s = 0.35 + rnd() * 0.6; },
    draw: (g, p) => {
      g.globalAlpha = 0.7; g.strokeStyle = '#38b6e0'; g.lineWidth = 1.5; g.beginPath(); g.arc(p.x, p.y, p.r, 0, TAU); g.stroke();
      g.globalAlpha = 0.8; g.fillStyle = '#fff'; g.beginPath(); g.arc(p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.22, 0, TAU); g.fill();
    },
  },
};
FX.bien = FX.ha;

const COLORS = ['#ffd34d', '#ff4d6d', '#ff8fb1', '#7dd3fc', '#fff1a8', '#a3e635'];

export function SeasonFx() {
  const { active } = useActiveSeason();
  const key = active.key;
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const fx = key ? FX[key] : undefined;
    const canvas = ref.current;
    if (!fx || !canvas || typeof window === 'undefined') return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const g = canvas.getContext('2d');
    if (!g) return undefined;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const rnd = Math.random;
    let w = 0; let h = 0; let run = true; let frame = 0;
    const list: Particle[] = [];
    const shells: { x: number; y: number; ty: number; vy: number; col: string }[] = [];
    const sparks: { x: number; y: number; vx: number; vy: number; life: number; px: number; py: number; col: string }[] = [];
    const flashes: { x: number; y: number; r: number; life: number }[] = [];
    let nextShot = 0;

    const make = (any: boolean): Particle => {
      const p: Particle = { x: rnd() * w, y: any ? rnd() * h : fx.up ? h + 20 : -20, d: rnd() * TAU, r: 3, s: 1, rot: 0, vr: 0, col: '#fff', kind: '' };
      fx.make(p, rnd);
      return p;
    };
    const size = () => {
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.max(8, Math.round((Math.min(1600, w) / 1000) * fx.per));
      while (list.length < n) list.push(make(true));
      list.length = n;
    };

    const fireworks = (now: number) => {
      if (now > nextShot) {
        nextShot = now + (w < 768 ? 1800 : 1000) + rnd() * 1400;
        shells.push({ x: w * (0.15 + rnd() * 0.7), y: h + 10, ty: h * (0.12 + rnd() * 0.28), vy: -(h * 0.012 + 4), col: pick(COLORS, rnd) });
      }
      for (let i = shells.length - 1; i >= 0; i -= 1) {
        const s = shells[i]; s.y += s.vy; s.vy *= 0.985;
        g.globalAlpha = 0.95; g.strokeStyle = s.col; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(s.x, s.y - s.vy * 3); g.lineTo(s.x, s.y); g.stroke();
        if (s.y <= s.ty || s.vy > -1.5) {
          shells.splice(i, 1);
          const n = w < 768 ? 48 : 84; const sp = (w < 768 ? 4.2 : 6) + rnd() * 2.5;
          flashes.push({ x: s.x, y: s.y, r: 120 + rnd() * 80, life: 1 });
          for (let k = 0; k < n; k += 1) {
            const a = (k / n) * TAU;
            sparks.push({ x: s.x, y: s.y, vx: Math.cos(a) * sp * (0.6 + rnd() * 0.5), vy: Math.sin(a) * sp * (0.6 + rnd() * 0.5), life: 1, px: s.x, py: s.y, col: rnd() < 0.8 ? s.col : '#fff' });
          }
        }
      }
      for (let j = sparks.length - 1; j >= 0; j -= 1) {
        const q = sparks[j]; q.px = q.x; q.py = q.y; q.x += q.vx; q.y += q.vy; q.vy += 0.03; q.vx *= 0.975; q.vy *= 0.975; q.life -= 0.0085;
        if (q.life <= 0) { sparks.splice(j, 1); continue; }
        g.globalAlpha = Math.max(0, q.life); g.strokeStyle = q.col; g.lineWidth = 3.4; g.lineCap = 'round';
        g.beginPath(); g.moveTo(q.px - q.vx * 3, q.py - q.vy * 3); g.lineTo(q.x, q.y); g.stroke();
        g.fillStyle = q.col; g.beginPath(); g.arc(q.x, q.y, 3, 0, TAU); g.fill();
      }
      for (let m = flashes.length - 1; m >= 0; m -= 1) {
        const fl = flashes[m]; fl.life -= 0.05;
        if (fl.life <= 0) { flashes.splice(m, 1); continue; }
        const gr = g.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, fl.r);
        gr.addColorStop(0, 'rgba(255,236,170,.75)'); gr.addColorStop(1, 'rgba(255,240,190,0)');
        g.globalAlpha = fl.life; g.fillStyle = gr; g.beginPath(); g.arc(fl.x, fl.y, fl.r, 0, TAU); g.fill();
      }
    };

    let last = 0;
    const tick = (now: number) => {
      if (!run) return;
      // Nhường máy cho màn mở đầu; chạy lại ngay khi màn mở ra.
      if (document.documentElement.dataset.intro) { last = 0; frame = requestAnimationFrame(tick); return; }
      // Tốc độ theo thời gian thật: màn hình 60 Hz hay 144 Hz đều rơi như nhau.
      const pace = last ? Math.min(3, (now - last) / 16.7) : 1; last = now;
      g.clearRect(0, 0, w, h);
      if (fx.fireworks) fireworks(now || 0);
      for (let i = 0; i < list.length; i += 1) {
        let p = list[i];
        p.y += (fx.up ? -p.s : p.s) * pace; p.d += 0.012 * pace; p.x += Math.sin(p.d) * 0.45 * pace;
        if (p.y > h + 24 || p.y < -24) { p = make(false); list[i] = p; }
        fx.draw(g, p);
      }
      frame = requestAnimationFrame(tick);
    };
    const onVisibility = () => {
      cancelAnimationFrame(frame);
      run = !document.hidden;
      if (run) frame = requestAnimationFrame(tick);
    };

    size();
    window.addEventListener('resize', size);
    document.addEventListener('visibilitychange', onVisibility);
    frame = requestAnimationFrame(tick);
    return () => {
      run = false; cancelAnimationFrame(frame);
      window.removeEventListener('resize', size);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [key]);

  if (!key || !FX[key]) return null;
  return <canvas ref={ref} className="season-fx" aria-hidden="true" data-testid="season-fx" />;
}
