/**
 * Cảnh động của màn mở đầu. Mọi chuyển động tính theo thời gian thật (giây) nên không phụ thuộc tốc độ khung hình,
 * và mọi quầng sáng, bông tuyết, cánh hoa được vẽ sẵn một lần thành ảnh nhỏ để máy yếu vẫn chạy mượt.
 */
export type SceneKey = 'noel' | 'tet' | 'trung-thu' | 'halloween' | 'xuan' | 'ha' | 'thu' | 'dong' | 'bien';
type G = CanvasRenderingContext2D;
type Sprite = HTMLCanvasElement;
/** t: tiến độ 0 đến 1; time: số giây đã chạy; dt: số giây của khung hình. */
export type Draw = (g: G, w: number, h: number, t: number, time: number, dt: number) => void;

const TAU = Math.PI * 2;
const rnd = (a = 1, b?: number) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => { const x = clamp((v - a) / (b - a)); return x * x * (3 - 2 * x); };

function sprite(size: number, paint: (g: G, c: number) => void): Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const g = canvas.getContext('2d');
  if (g) paint(g, size / 2);
  return canvas;
}
const glow = (rgb: string, core = 0.9) => sprite(128, (g, c) => {
  const fill = g.createRadialGradient(c, c, 0, c, c, c);
  fill.addColorStop(0, `rgba(255,255,255,${core})`); fill.addColorStop(0.16, `rgba(${rgb},${core * 0.75})`);
  fill.addColorStop(0.45, `rgba(${rgb},.18)`); fill.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = fill; g.fillRect(0, 0, c * 2, c * 2);
});
const soft = (rgb: string, alpha: number) => sprite(128, (g, c) => {
  const fill = g.createRadialGradient(c, c, 0, c, c, c);
  fill.addColorStop(0, `rgba(${rgb},${alpha})`); fill.addColorStop(0.55, `rgba(${rgb},${alpha * 0.45})`); fill.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = fill; g.fillRect(0, 0, c * 2, c * 2);
});
const petal = (light: string, dark: string) => sprite(96, (g, c) => {
  const fill = g.createLinearGradient(0, 8, 0, 90);
  fill.addColorStop(0, light); fill.addColorStop(1, dark);
  g.fillStyle = fill; g.beginPath(); g.moveTo(c, 90);
  g.bezierCurveTo(6, 66, 12, 14, c - 7, 10); g.quadraticCurveTo(c, 20, c + 7, 10); g.bezierCurveTo(84, 14, 90, 66, c, 90); g.fill();
});
const blossom = (light: string, dark: string, eye: string) => sprite(128, (g, c) => {
  for (let i = 0; i < 5; i += 1) {
    g.save(); g.translate(c, c); g.rotate((i / 5) * TAU);
    const fill = g.createLinearGradient(0, 0, 0, -60); fill.addColorStop(0, dark); fill.addColorStop(0.55, light);
    g.fillStyle = fill; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-34, -16, -30, -56, -5, -58); g.quadraticCurveTo(0, -52, 5, -58); g.bezierCurveTo(30, -56, 34, -16, 0, 0); g.fill();
    g.restore();
  }
  g.strokeStyle = eye; g.fillStyle = eye; g.lineWidth = 1.6;
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * TAU; const r = i % 2 ? 20 : 15;
    g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r); g.stroke();
    g.beginPath(); g.arc(c + Math.cos(a) * r, c + Math.sin(a) * r, 2.4, 0, TAU); g.fill();
  }
});
const leaf = (light: string, dark: string) => sprite(128, (g, c) => {
  const fill = g.createLinearGradient(20, 10, 100, 118); fill.addColorStop(0, light); fill.addColorStop(1, dark);
  g.fillStyle = fill; g.beginPath(); g.moveTo(c, 6);
  g.bezierCurveTo(104, 26, 112, 78, c, 108); g.bezierCurveTo(16, 78, 24, 26, c, 6); g.fill();
  g.strokeStyle = 'rgba(70,25,0,.45)'; g.lineWidth = 2; g.beginPath(); g.moveTo(c, 12); g.lineTo(c, 124);
  for (let i = 0; i < 4; i += 1) { const y = 34 + i * 18; g.moveTo(c, y + 10); g.lineTo(c - 22, y - 4); g.moveTo(c, y + 10); g.lineTo(c + 22, y - 4); }
  g.stroke();
});
const crystal = () => sprite(128, (g, c) => {
  g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineCap = 'round'; g.lineWidth = 4;
  for (let i = 0; i < 6; i += 1) {
    g.save(); g.translate(c, c); g.rotate((i / 6) * TAU);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -54);
    for (const [y, r] of [[-22, 11], [-36, 13], [-47, 7]]) { g.moveTo(0, y); g.lineTo(-r, y - r * 0.8); g.moveTo(0, y); g.lineTo(r, y - r * 0.8); }
    g.stroke(); g.restore();
  }
});

interface Mote { x: number; y: number; z: number; spin: number; rot: number; flip: number; turn: number; seed: number; img: Sprite }
interface FieldOptions { count: number; size: number; fall: number; wind: number; images: Sprite[]; flat?: boolean; near?: Sprite; alpha?: number; add?: boolean }

/** Đám hạt có chiều sâu: hạt gần to, nhanh và mờ nét; hạt xa nhỏ và chậm. Gió đổi theo từng cơn. */
function field(options: FieldOptions): Draw {
  let motes: Mote[] = [];
  const make = (w: number, h: number): Mote => ({ x: rnd(-0.1, 1.1) * w, y: rnd(-0.1, 1.1) * h, z: 0.35 + Math.pow(Math.random(), 2.2) * 1.9,
    spin: rnd(-1.4, 1.4), rot: rnd(TAU), flip: rnd(TAU), turn: rnd(1.2, 3.4), seed: rnd(TAU), img: pick(options.images) });
  return (g, w, h, _t, time, dt) => {
    if (!motes.length) motes = Array.from({ length: Math.round(options.count * clamp(w / 1400, 0.45, 1.15)) }, () => make(w, h)).sort((a, b) => a.z - b.z);
    const gust = options.wind * (0.55 + 0.45 * Math.sin(time * 1.1) + 0.35 * Math.sin(time * 2.3 + 1));
    const margin = 90;
    if (options.add) g.globalCompositeOperation = 'lighter';
    const base = g.globalAlpha;
    for (const mote of motes) {
      mote.x += (gust * mote.z + Math.sin(time * 1.3 + mote.seed) * 26 * mote.z) * dt;
      mote.y += (options.fall * mote.z + Math.cos(time * 1.7 + mote.seed) * 14) * dt;
      mote.rot += mote.spin * dt; mote.flip += mote.turn * dt;
      if (mote.y > h + margin) { mote.y = -margin; mote.x = rnd(w); } else if (mote.y < -margin) { mote.y = h + margin; mote.x = rnd(w); }
      if (mote.x > w + margin) mote.x = -margin; else if (mote.x < -margin) mote.x = w + margin;
      const close = options.near && mote.z > 1.65;
      const size = options.size * mote.z * (close ? 1.7 : 1);
      g.globalAlpha = base * (options.alpha ?? 1) * (close ? 0.5 : clamp(0.35 + mote.z * 0.6));
      g.save(); g.translate(mote.x, mote.y); g.rotate(mote.rot);
      if (!options.flat && !close) g.scale(0.25 + 0.75 * Math.abs(Math.cos(mote.flip)), 1);
      g.drawImage(close ? options.near! : mote.img, -size / 2, -size / 2, size, size); g.restore();
    }
    g.globalAlpha = base; g.globalCompositeOperation = 'source-over';
  };
}

interface Spark { x: number; y: number; vx: number; vy: number; life: number; fade: number; size: number; img: Sprite; pull: number; drag: number; twinkle: number }
function sparks() {
  const list: Spark[] = [];
  return {
    add: (spark: Spark) => { if (list.length < 900) list.push(spark); },
    draw(g: G, dt: number, time: number) {
      const base = g.globalAlpha; g.globalCompositeOperation = 'lighter';
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const s = list[i]; s.life -= s.fade * dt;
        if (s.life <= 0) { list[i] = list[list.length - 1]; list.pop(); continue; }
        const slow = Math.exp(-s.drag * dt); s.vx *= slow; s.vy = s.vy * slow + s.pull * dt; s.x += s.vx * dt; s.y += s.vy * dt;
        const size = s.size * (0.45 + s.life * 0.55);
        g.globalAlpha = base * clamp(s.life * 1.5) * (1 - s.twinkle * (0.5 + 0.5 * Math.sin(time * 24 + i)));
        g.drawImage(s.img, s.x - size / 2, s.y - size / 2, size, size);
      }
      g.globalAlpha = base; g.globalCompositeOperation = 'source-over';
    },
  };
}

/* ---------- Noel: cỗ xe tuần lộc bằng ánh sáng vàng ---------- */
function limb(g: G, x: number, y: number, upper: number, lower: number, a: number, bend: number, width: number) {
  const kx = x + Math.sin(a) * upper; const ky = y + Math.cos(a) * upper;
  const fx = kx + Math.sin(a - bend) * lower; const fy = ky + Math.cos(a - bend) * lower;
  g.lineWidth = width; g.beginPath(); g.moveTo(x, y); g.lineTo(kx, ky); g.stroke();
  g.lineWidth = width * 0.58; g.beginPath(); g.moveTo(kx, ky); g.lineTo(fx, fy); g.stroke();
}
function deer(g: G, gallop: number, nose: Sprite | null) {
  g.lineCap = 'round'; g.lineJoin = 'round';
  const reach = Math.sin(gallop);
  limb(g, -36, 8, 21, 27, -0.25 + reach * 0.75, -0.75 + reach * 0.45, 10); limb(g, -29, 9, 21, 27, -0.15 + Math.sin(gallop - 0.55) * 0.75, -0.7 + Math.sin(gallop - 0.55) * 0.45, 10);
  limb(g, 31, 9, 20, 25, 0.25 - reach * 0.85, 0.55 + reach * 0.6, 8.5); limb(g, 37, 6, 20, 25, 0.35 - Math.sin(gallop - 0.5) * 0.85, 0.5 + Math.sin(gallop - 0.5) * 0.6, 8.5);
  g.beginPath(); g.moveTo(-48, -12); g.bezierCurveTo(-34, -25, 8, -13, 28, -22);
  g.bezierCurveTo(40, -30, 47, -48, 55, -59); g.bezierCurveTo(62, -68, 74, -64, 80, -57); g.bezierCurveTo(92, -53, 96, -48, 93, -44);
  g.bezierCurveTo(86, -40, 74, -43, 68, -40); g.bezierCurveTo(62, -24, 58, -4, 44, 8); g.bezierCurveTo(28, 20, 2, 7, -22, 14);
  g.bezierCurveTo(-42, 19, -54, 4, -48, -12); g.fill();
  g.beginPath(); g.moveTo(-46, -13); g.quadraticCurveTo(-60, -24, -62, -10); g.quadraticCurveTo(-54, -4, -46, -4); g.fill();
  g.beginPath(); g.moveTo(58, -60); g.quadraticCurveTo(44, -70, 42, -62); g.quadraticCurveTo(48, -56, 57, -55); g.fill();
  g.lineWidth = 3.4;
  for (const dx of [0, 7]) {
    g.beginPath(); g.moveTo(62 + dx, -63); g.bezierCurveTo(56 + dx, -78, 40 + dx, -84, 38 + dx, -102);
    g.moveTo(53 + dx, -78); g.quadraticCurveTo(62 + dx, -84, 61 + dx, -96); g.moveTo(43 + dx, -88); g.quadraticCurveTo(50 + dx, -94, 49 + dx, -106); g.moveTo(60 + dx, -70); g.quadraticCurveTo(70 + dx, -73, 73 + dx, -81); g.stroke();
  }
  if (nose) { const mode = g.globalCompositeOperation; g.globalCompositeOperation = 'lighter'; g.drawImage(nose, 66, -76, 56, 56); g.globalCompositeOperation = mode; }
}
function sleigh(g: G, time: number) {
  g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(-88, 30); g.lineTo(52, 30); g.bezierCurveTo(88, 30, 92, -4, 72, -6); g.bezierCurveTo(60, -6, 60, 8, 70, 8); g.stroke();
  g.lineWidth = 4; g.beginPath(); g.moveTo(-52, 30); g.lineTo(-46, 8); g.moveTo(30, 30); g.lineTo(24, 8); g.stroke();
  g.beginPath(); g.moveTo(-86, -52); g.bezierCurveTo(-70, -54, -62, -40, -54, -26); g.lineTo(18, -24); g.bezierCurveTo(30, -24, 34, -46, 54, -44);
  g.bezierCurveTo(46, -34, 50, 2, 26, 12); g.lineTo(-54, 12); g.bezierCurveTo(-82, 8, -76, -28, -86, -52); g.fill();
  g.beginPath(); g.moveTo(-56, -26); g.bezierCurveTo(-80, -62, -62, -92, -40, -88); g.bezierCurveTo(-46, -98, -26, -100, -31, -87); g.bezierCurveTo(-10, -78, -10, -44, -22, -24); g.fill();
  g.beginPath(); g.moveTo(-20, -22); g.bezierCurveTo(-24, -52, -10, -66, 4, -65); g.bezierCurveTo(18, -63, 24, -44, 20, -22); g.fill();
  g.beginPath(); g.arc(5, -73, 11, 0, TAU); g.fill();
  g.beginPath(); g.moveTo(1, -70); g.bezierCurveTo(8, -46, 24, -50, 17, -72); g.fill();
  g.beginPath(); g.moveTo(-7, -79); g.quadraticCurveTo(2, -102, -20, -99 + Math.sin(time * 9) * 3); g.quadraticCurveTo(-2, -108, 15, -80); g.fill();
  g.beginPath(); g.arc(-22, -98 + Math.sin(time * 9) * 3, 4.5, 0, TAU); g.fill();
  g.lineWidth = 9; const wave = Math.sin(time * 7) * 0.25; g.beginPath(); g.moveTo(12, -54); g.lineTo(30, -58 - wave * 20); g.lineTo(40, -74 - wave * 26); g.stroke();
}
function noel(): Draw {
  const gold = glow('255,205,110'); const ice = glow('190,225,255'); const red = glow('255,60,50'); const trail = sparks();
  const flakes = [crystal(), soft('255,255,255', 0.95), soft('255,255,255', 0.95), soft('235,245,255', 0.9)];
  const snow = field({ count: 150, size: 15, fall: 105, wind: 55, images: flakes, flat: true, near: soft('255,255,255', 0.7) });
  let carry = 0;
  return (g, w, h, t, time, dt) => {
    snow(g, w, h, t, time, dt);
    const scale = clamp(w / 1500, 0.38, 1.05);
    // Đường bay cong: lướt ngang phía dưới lời chào rồi vút lên xa dần ở góc phải.
    const at = (p: number) => { const q = 1 - p; const pts = [[-0.32, 0.93], [0.42, 1.0], [0.9, 0.95], [1.36, -0.12]];
      const b = [q * q * q, 3 * q * q * p, 3 * q * p * p, p * p * p];
      return { x: w * pts.reduce((sum, v, i) => sum + v[0] * b[i], 0), y: h * pts.reduce((sum, v, i) => sum + v[1] * b[i], 0) }; };
    const p = Math.pow(clamp((t - 0.02) / 0.88), 0.92);
    const size = scale * (1.18 - 0.55 * p);
    const length = Math.hypot(at(clamp(p + 0.01)).x - at(clamp(p - 0.01)).x, at(clamp(p + 0.01)).y - at(clamp(p - 0.01)).y) / 0.02 || 1;
    const place = (offset: number) => { const q = p + (offset * size) / length; const a = at(q); const b = at(q + 0.012); return { ...a, angle: Math.atan2(b.y - a.y, b.x - a.x) * 0.85 }; };
    const back = place(-96);
    if (p > 0 && p < 1) for (carry += dt * 150; carry > 1; carry -= 1) trail.add({ x: back.x + rnd(-20, 20) * size, y: back.y + rnd(-14, 34) * size, vx: rnd(-70, 10), vy: rnd(-20, 40), life: 1, fade: rnd(0.38, 0.9), size: rnd(14, 52) * size, img: Math.random() < 0.7 ? gold : ice, pull: 60, drag: 1.2, twinkle: 0.7 });
    trail.draw(g, dt, time);
    if (p <= 0 || p >= 1) return;
    const team = [430, 300, 170].map((offset, i) => ({ ...place(offset), bob: Math.sin(time * 9 + i * 1.3) * 5 * size, i }));
    const car = place(0);
    g.globalCompositeOperation = 'lighter'; const base = g.globalAlpha; g.globalAlpha = base * 0.42;
    for (const spot of [car, ...team]) g.drawImage(gold, spot.x - 170 * size, spot.y - 200 * size, 340 * size, 340 * size);
    g.globalAlpha = base; g.globalCompositeOperation = 'source-over';
    g.strokeStyle = 'rgba(255,226,160,.85)'; g.lineWidth = 2.4 * size; g.beginPath(); g.moveTo(car.x + 34 * size, car.y - 66 * size);
    for (const spot of [...team].reverse()) g.quadraticCurveTo(spot.x - 60 * size, spot.y - 2 * size, spot.x + 30 * size, spot.y - 14 * size + spot.bob);
    g.stroke();
    g.fillStyle = '#ffe9b8'; g.strokeStyle = '#ffe9b8';
    for (const spot of team) { g.save(); g.translate(spot.x, spot.y + spot.bob); g.rotate(spot.angle); g.scale(size, size); deer(g, time * 11 + spot.i * 1.9, spot.i === 0 ? red : null); g.restore(); }
    g.save(); g.translate(car.x, car.y + Math.sin(time * 6) * 3 * size); g.rotate(car.angle); g.scale(size * 1.1, size * 1.1); sleigh(g, time); g.restore();
  };
}

/* ---------- Tết: pháo hoa nhiều kiểu và mưa hoa đào, hoa mai ---------- */
function tet(): Draw {
  const colors = ['255,196,70', '255,84,96', '255,140,190', '255,232,160', '120,215,255'].map((rgb) => glow(rgb));
  const flash = soft('255,220,150', 0.55); const burst = sparks();
  const flowers = field({ count: 46, size: 34, fall: 95, wind: 60, images: [petal('#ffd0e0', '#f0578f'), petal('#ffc0d6', '#e8437f'), blossom('#ffc3d8', '#e8437f', '#ffe08a'), blossom('#ffe27a', '#f5a800', '#c65a00')], near: soft('255,150,190', 0.75) });
  const shells: { x: number; from: number; to: number; age: number; time: number; kind: number; img: Sprite }[] = [];
  const flashes: { x: number; y: number; life: number; size: number }[] = [];
  let next = 0.1; let shot = 0;
  const explode = (x: number, y: number, kind: number, img: Sprite, h: number) => {
    const power = h * rnd(0.95, 1.25); const count = kind === 1 ? 70 : 95;
    flashes.push({ x, y, life: 1, size: h * 0.95 });
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * TAU + rnd(0.05); const speed = power * (kind === 2 ? 1 : Math.sqrt(rnd(0.12, 1)));
      burst.add({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed * (kind === 2 ? 0.42 : 1), life: 1, fade: kind === 1 ? rnd(0.36, 0.5) : rnd(0.6, 0.95), size: kind === 1 ? rnd(16, 28) : rnd(18, 38), img: kind === 1 ? colors[0] : Math.random() < 0.82 ? img : colors[3], pull: kind === 1 ? h * 0.13 : h * 0.1, drag: kind === 1 ? 2.1 : 2.5, twinkle: kind === 1 ? 0.75 : 0.35 });
    }
  };
  return (g, w, h, t, time, dt) => {
    if (time > next && t < 0.74) {
      const spots = [0.24, 0.77, 0.5, 0.13, 0.88, 0.36, 0.66]; const x = w * (spots[shot % spots.length] + rnd(-0.04, 0.04));
      shells.push({ x, from: h * 1.02, to: h * rnd(0.16, 0.4), age: 0, time: rnd(0.55, 0.75), kind: shot % 3, img: pick(colors) });
      shot += 1; next = time + (shot % 3 === 0 ? 0.5 : 0.24);
    }
    g.globalCompositeOperation = 'lighter'; const base = g.globalAlpha;
    for (let i = flashes.length - 1; i >= 0; i -= 1) {
      const f = flashes[i]; f.life -= dt * 2.4; if (f.life <= 0) { flashes.splice(i, 1); continue; }
      g.globalAlpha = base * f.life * 0.55; g.drawImage(flash, f.x - f.size / 2, f.y - f.size / 2, f.size, f.size);
    }
    g.globalAlpha = base; g.globalCompositeOperation = 'source-over';
    for (let i = shells.length - 1; i >= 0; i -= 1) {
      const s = shells[i]; s.age += dt; const p = clamp(s.age / s.time); const y = s.from + (s.to - s.from) * (1 - Math.pow(1 - p, 2.4));
      burst.add({ x: s.x + rnd(-2, 2), y, vx: rnd(-8, 8), vy: rnd(20, 70), life: 1, fade: 2.6, size: 15, img: colors[3], pull: 40, drag: 1, twinkle: 0.5 });
      if (p >= 1) { shells.splice(i, 1); explode(s.x, y, s.kind, s.img, h); }
    }
    burst.draw(g, dt, time);
    flowers(g, w, h, t, time, dt);
  };
}

/* ---------- Trung thu: đèn trời bay lên và đoàn rước đèn ông sao ---------- */
const starLantern = () => sprite(192, (g, c) => {
  const point = (i: number, r: number) => { const a = (i / 10) * TAU - Math.PI / 2; return [c + Math.cos(a) * r, c + Math.sin(a) * r] as const; };
  g.strokeStyle = '#ffd76a'; g.lineWidth = 3; g.beginPath(); g.arc(c, c, 74, 0, TAU); g.stroke();
  for (let i = 0; i < 10; i += 1) {
    const outer = i % 2 === 0; const a = point(i, outer ? 72 : 31); const b = point(i + 1, outer ? 31 : 72);
    const fill = g.createRadialGradient(c, c, 0, c, c, 74); fill.addColorStop(0, '#fff3b0'); fill.addColorStop(0.45, i % 2 ? '#ff6a4d' : '#ff3d4f'); fill.addColorStop(1, i % 2 ? '#d81e3a' : '#b30d2a');
    g.fillStyle = fill; g.beginPath(); g.moveTo(c, c); g.lineTo(...a); g.lineTo(...b); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(255,224,130,.8)'; g.lineWidth = 1.8; g.stroke();
  }
});
const skyLantern = (light: string, dark: string) => sprite(160, (g, c) => {
  const fill = g.createLinearGradient(0, 24, 0, 138); fill.addColorStop(0, dark); fill.addColorStop(0.75, light); fill.addColorStop(1, '#fff6c8');
  g.fillStyle = fill; g.beginPath(); g.moveTo(c - 30, 134); g.bezierCurveTo(c - 48, 96, c - 54, 30, c, 24); g.bezierCurveTo(c + 54, 30, c + 48, 96, c + 30, 134); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(120,40,0,.28)'; g.lineWidth = 1.6; for (const k of [-0.5, 0, 0.5]) { g.beginPath(); g.moveTo(c + k * 40, 134); g.quadraticCurveTo(c + k * 88, 70, c, 25); g.stroke(); }
  g.fillStyle = '#7a3410'; g.fillRect(c - 30, 133, 60, 4);
});
function trungThu(): Draw {
  const warm = glow('255,170,60', 0.7); const star = starLantern(); const sky = [skyLantern('#ffb347', '#e0501f'), skyLantern('#ffc65c', '#d8382f'), skyLantern('#ffd98a', '#ef7d2a')];
  const dust = field({ count: 40, size: 10, fall: -26, wind: 14, images: [glow('255,214,130')], flat: true, add: true, alpha: 0.8 });
  let lamps: { x: number; y: number; z: number; seed: number; img: Sprite }[] = [];
  return (g, w, h, t, time, dt) => {
    if (!lamps.length) lamps = Array.from({ length: w < 700 ? 12 : 22 }, () => ({ x: rnd(w), y: rnd(0.15, 1.5) * h, z: 0.3 + Math.pow(Math.random(), 1.7) * 1.1, seed: rnd(TAU), img: pick(sky) })).sort((a, b) => a.z - b.z);
    dust(g, w, h, t, time, dt); const base = g.globalAlpha;
    for (const lamp of lamps) {
      lamp.y -= (46 + 62 * lamp.z) * dt; lamp.x += Math.sin(time * 0.8 + lamp.seed) * 16 * dt * lamp.z;
      const size = 104 * lamp.z * clamp(h / 850, 0.6, 1.1); const sway = Math.sin(time * 1.5 + lamp.seed) * 0.09;
      g.globalAlpha = base * clamp(0.4 + lamp.z * 0.6); g.globalCompositeOperation = 'lighter'; g.drawImage(warm, lamp.x - size * 1.3, lamp.y - size * 1.1, size * 2.6, size * 2.6);
      g.globalCompositeOperation = 'source-over'; g.save(); g.translate(lamp.x, lamp.y); g.rotate(sway); g.drawImage(lamp.img, -size / 2, -size / 2, size, size); g.restore();
    }
    g.globalAlpha = base;
    const gap = clamp(w / 8, 86, 170); const count = Math.ceil(w / gap) + 4; const unit = clamp(h / 800, 0.62, 1.15); const walk = time * gap * 0.62;
    const lift = (1 - smooth(0, 0.22, t)) * 170 * unit;
    for (let i = 0; i < count; i += 1) {
      const x = ((i * gap + walk) % (count * gap)) - gap * 1.5; const tall = 0.86 + ((i * 37) % 10) / 34; const step = Math.sin(time * 6.2 + i * 1.7); const y = h + lift - Math.abs(step) * 6 * unit;
      const u = unit * tall; const hx = x + 40 * u + step * 4; const hy = y - 176 * u;
      g.globalCompositeOperation = 'lighter'; g.drawImage(warm, hx - 120 * u, hy - 120 * u, 240 * u, 240 * u); g.globalCompositeOperation = 'source-over';
      g.fillStyle = '#140a22'; g.strokeStyle = '#140a22'; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x - 36 * u, y + 20); g.bezierCurveTo(x - 34 * u, y - 46 * u, x - 16 * u, y - 56 * u, x, y - 56 * u); g.bezierCurveTo(x + 16 * u, y - 56 * u, x + 34 * u, y - 46 * u, x + 36 * u, y + 20); g.fill();
      g.beginPath(); g.ellipse(x, y - 76 * u, 19 * u, 21 * u, 0, 0, TAU); g.fill();
      if (i % 2) { for (const side of [-1, 1]) { g.beginPath(); g.ellipse(x + side * 21 * u, y - 78 * u + step * 2, 8 * u, 12 * u, side * 0.5, 0, TAU); g.fill(); } } else { g.beginPath(); g.ellipse(x, y - 88 * u, 21 * u, 14 * u, 0, Math.PI, TAU); g.fill(); }
      g.lineWidth = 11 * u; g.beginPath(); g.moveTo(x + 18 * u, y - 40 * u); g.lineTo(x + 33 * u, y - 62 * u); g.stroke();
      g.lineWidth = 3.4 * u; g.beginPath(); g.moveTo(x + 30 * u, y - 44 * u); g.lineTo(hx, hy + 30 * u); g.stroke();
      g.save(); g.translate(hx, hy); g.rotate(step * 0.1); g.drawImage(star, -46 * u, -46 * u, 92 * u, 92 * u); g.restore();
    }
  };
}

/* ---------- Halloween: đàn dơi lao về phía người xem, sương và tia chớp nhẹ ---------- */
function batShape(g: G, flap: number) {
  const tip = -20 * flap; const mid = -30 * flap;
  g.beginPath(); g.moveTo(0, -9);
  g.quadraticCurveTo(26, -16 + mid, 62, tip - 6); g.quadraticCurveTo(53, 2 + tip * 0.6, 50, 17 + tip * 0.35); g.quadraticCurveTo(40, 4 + mid * 0.3, 30, 16); g.quadraticCurveTo(20, 6, 8, 17); g.lineTo(0, 24);
  g.lineTo(-8, 17); g.quadraticCurveTo(-20, 6, -30, 16); g.quadraticCurveTo(-40, 4 + mid * 0.3, -50, 17 + tip * 0.35); g.quadraticCurveTo(-53, 2 + tip * 0.6, -62, tip - 6); g.quadraticCurveTo(-26, -16 + mid, 0, -9); g.fill();
  g.beginPath(); g.moveTo(-9, -8); g.lineTo(-8, -23); g.lineTo(-2, -14); g.lineTo(2, -14); g.lineTo(8, -23); g.lineTo(9, -8); g.quadraticCurveTo(0, 6, -9, -8); g.fill();
}
const ghostSprite = () => sprite(256, (g, c) => {
  const fill = g.createLinearGradient(0, 30, 0, 246); fill.addColorStop(0, 'rgba(250,246,255,.95)'); fill.addColorStop(0.55, 'rgba(214,200,255,.6)'); fill.addColorStop(1, 'rgba(170,140,255,0)');
  g.fillStyle = fill; g.beginPath(); g.moveTo(c - 52, 110); g.bezierCurveTo(c - 56, 20, c + 56, 20, c + 52, 110); g.bezierCurveTo(c + 58, 160, c + 82, 200, c + 58, 246); g.bezierCurveTo(c + 30, 218, c + 20, 250, c - 4, 236); g.bezierCurveTo(c - 30, 222, c - 40, 250, c - 66, 240); g.bezierCurveTo(c - 40, 200, c - 52, 160, c - 52, 110); g.fill();
  g.fillStyle = 'rgba(30,12,56,.9)'; for (const side of [-1, 1]) { g.beginPath(); g.ellipse(c + side * 18, 96, 8, 13, side * 0.15, 0, TAU); g.fill(); } g.beginPath(); g.ellipse(c, 130, 8, 12, 0, 0, TAU); g.fill();
});
function halloween(): Draw {
  const fog = soft('150,110,235', 0.34); const haze = soft('235,225,255', 0.7); const spook = ghostSprite();
  const embers = field({ count: 60, size: 15, fall: -70, wind: 26, images: [glow('255,130,40'), glow('255,170,70')], flat: true, add: true });
  const bats = Array.from({ length: 34 }, (_, i) => ({ start: (i / 34) * 0.62 + rnd(0.03), a: rnd(TAU), far: rnd(0.75, 1.35), curl: rnd(-0.9, 0.9), beat: rnd(13, 20), seed: rnd(TAU), size: rnd(0.7, 1.25) }));
  return (g, w, h, t, time, dt) => {
    const base = g.globalAlpha;
    for (let i = 0; i < 7; i += 1) { const size = h * (0.8 + (i % 3) * 0.25); const x = ((i * 0.23 * w + time * (28 + i * 9)) % (w + size)) - size / 2; g.drawImage(fog, x - size / 2, h * 0.94 - size * 0.42 + Math.sin(time * 0.7 + i) * 18, size * 1.5, size * 0.75); }
    // Một tia chớp dịu duy nhất, tránh nhấp nháy gây khó chịu.
    const bolt = smooth(0.2, 0.23, t) * (1 - smooth(0.24, 0.4, t));
    if (bolt > 0) { g.globalAlpha = base * bolt * 0.6; g.drawImage(haze, w * 0.1, -h * 0.75, w * 1.1, h * 1.5); g.globalAlpha = base; }
    for (let i = 0; i < 2; i += 1) {
      const p = clamp((t - 0.16 - i * 0.12) / 0.66); if (p <= 0 || p >= 1) continue;
      const size = h * (0.3 + i * 0.09); const x = i ? w * (0.98 - 0.26 * smooth(0, 1, p)) : w * (0.02 + 0.22 * smooth(0, 1, p));
      g.globalAlpha = base * Math.sin(p * Math.PI) * 0.8; g.save(); g.translate(x, h * (0.72 - 0.3 * p) + Math.sin(time * 2 + i * 2) * 14); g.rotate(Math.sin(time * 1.4 + i) * 0.1); g.scale(i ? -1 : 1, 1); g.drawImage(spook, -size / 2, -size / 2, size, size); g.restore();
    }
    g.globalAlpha = base; embers(g, w, h, t, time, dt);
    g.fillStyle = '#07030f';
    for (const bat of bats) {
      const p = clamp((t - bat.start) / 0.34); if (p <= 0 || p >= 1) continue;
      const push = Math.pow(p, 2.1); const a = bat.a + bat.curl * p; const reach = Math.max(w, h) * bat.far * push;
      const x = w * 0.68 + Math.cos(a) * reach; const y = h * 0.3 + Math.sin(a) * reach * 0.72 + Math.sin(time * 5 + bat.seed) * 8;
      const size = bat.size * (0.14 + push * 2.7) * clamp(w / 1400, 0.5, 1.1);
      g.globalAlpha = base * clamp(p * 7); g.save(); g.translate(x, y); g.rotate(Math.cos(a) * 0.35 + Math.sin(time * 3 + bat.seed) * 0.14); g.scale(size, size); batShape(g, Math.sin(time * bat.beat + bat.seed)); g.restore();
    }
    g.globalAlpha = base;
  };
}

/* ---------- Bốn mùa và biển ---------- */
const layers = (...draws: Draw[]): Draw => (g, w, h, t, time, dt) => { for (const draw of draws) draw(g, w, h, t, time, dt); };
/** Vạt nắng xoay chậm từ góc trên. */
function rays(rgb: string, x: number, power: number): Draw {
  // Chồng nhiều tia mảnh, đậm ở giữa và nhạt dần ra mép, để vạt nắng mềm chứ không có cạnh cứng.
  const beam = sprite(256, (g, c) => {
    const fill = g.createLinearGradient(0, 0, 256, 0); fill.addColorStop(0, `rgba(${rgb},.9)`); fill.addColorStop(0.5, `rgba(${rgb},.35)`); fill.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = fill;
    for (let k = 1; k <= 26; k += 1) { g.globalAlpha = 0.075; const half = k * 3.6; g.beginPath(); g.moveTo(0, c - 1); g.lineTo(256, c - half); g.lineTo(256, c + half); g.lineTo(0, c + 1); g.fill(); }
  });
  const sun = soft(rgb, 0.85);
  return (g, w, h, t, time) => {
    const base = g.globalAlpha; const reach = Math.hypot(w, h) * 1.05; const grow = smooth(0, 0.35, t);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i += 1) { g.save(); g.translate(w * x, -h * 0.06); g.rotate(0.35 + i * 0.3 + time * 0.07); g.globalAlpha = base * power * grow * (0.35 + 0.3 * Math.sin(time * 0.9 + i * 2)); g.drawImage(beam, 0, -reach * 0.2, reach, reach * 0.4); g.restore(); }
    g.globalAlpha = base * grow * power; const size = h * 1.25; g.drawImage(sun, w * x - size / 2, -h * 0.06 - size / 2, size, size);
    g.globalAlpha = base; g.globalCompositeOperation = 'source-over';
  };
}
const bubble = () => sprite(128, (g, c) => {
  const fill = g.createRadialGradient(c, c, 34, c, c, 60); fill.addColorStop(0, 'rgba(255,255,255,0)'); fill.addColorStop(0.8, 'rgba(210,245,255,.28)'); fill.addColorStop(1, 'rgba(255,255,255,.85)');
  g.fillStyle = fill; g.beginPath(); g.arc(c, c, 60, 0, TAU); g.fill(); g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.arc(c, c, 43, Math.PI * 1.05, Math.PI * 1.4); g.stroke();
});

const SCENES: Record<SceneKey, () => Draw> = {
  noel, tet, 'trung-thu': trungThu, halloween,
  xuan: () => layers(rays('255,236,200', 0.85, 0.45), field({ count: 72, size: 34, fall: 78, wind: 210, images: [petal('#fff0f5', '#ff9dbf'), petal('#ffe1ec', '#fb87b0'), blossom('#ffe3ed', '#ff8fb5', '#ffd35c')], near: soft('255,190,212', 0.8) })),
  thu: () => layers(rays('255,196,110', 0.14, 0.5), field({ count: 60, size: 42, fall: 92, wind: 230, images: [leaf('#ffb347', '#c2410c'), leaf('#ffd166', '#d97706'), leaf('#ff8c42', '#8f2d0c')], near: soft('230,120,40', 0.75) })),
  dong: () => field({ count: 230, size: 17, fall: 170, wind: 260, images: [crystal(), soft('255,255,255', 1), soft('255,255,255', 1), soft('225,240,255', 0.95)], flat: true, near: soft('255,255,255', 0.75) }),
  ha: () => layers(rays('255,222,130', 0.82, 0.6), field({ count: 46, size: 40, fall: -34, wind: 40, images: [soft('255,232,150', 0.7), soft('255,250,220', 0.8), soft('255,190,80', 0.55)], flat: true, add: true })),
  bien: () => layers(rays('255,240,200', 0.8, 0.5), field({ count: 54, size: 36, fall: -88, wind: 34, images: [bubble()], flat: true, near: soft('220,248,255', 0.5) })),
};
export const createScene = (key: SceneKey): Draw => SCENES[key]();
