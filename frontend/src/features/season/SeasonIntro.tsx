import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useActiveSeason } from './seasonHooks';
import { createScene } from './introScenes';
import { THEMES, type ThemeKey } from '../../utils/season';

/**
 * Màn mở đầu khi vào trang chủ, một lần mỗi phiên cho mỗi giao diện: ảnh thật của mùa zoom chậm, cảnh động phía trên,
 * lời chào hiện từng từ, rồi màn mở ra trang web. Bấm bất kỳ đâu, cuộn trang hoặc nhấn Esc để vào ngay.
 */
export const INTRO_MS: Record<ThemeKey, number> = {
  noel: 5200, tet: 5200, 'trung-thu': 5000, halloween: 4800, bien: 3800, ha: 3800, xuan: 3800, thu: 3800, dong: 3800,
};
export const INTRO_TEXT: Record<ThemeKey, string> = {
  noel: 'Giáng sinh an lành', tet: 'Chúc mừng năm mới', 'trung-thu': 'Trung thu đoàn viên', halloween: 'Halloween vui vẻ',
  bien: 'Hè ra biển thôi', ha: 'Hè rực rỡ', xuan: 'Xuân về', thu: 'Thu dịu dàng', dong: 'Đông ấm áp',
};
const INTRO_SUB: Record<ThemeKey, string> = {
  noel: 'Quà nhỏ, áo ấm, một mùa lễ thật vui', tet: 'Áo mới đón xuân, lộc về đầy tay', 'trung-thu': 'Thắp đèn lên, mình cùng đi rước trăng',
  halloween: 'Đêm nay bạn hóa thân thành ai?', bien: 'Nắng, gió và những bộ đồ thật mát', ha: 'Nhẹ, mát và đầy màu nắng',
  xuan: 'Diện đồ nhẹ nhàng, dạo phố đầy hoa', thu: 'Phối nhiều lớp cho ngày se lạnh', dong: 'Quấn thêm một lớp ấm nhé',
};
/** Cách màn mở ra: hai cánh cửa, thu tròn, kéo lên hoặc lướt ngang. */
const INTRO_EXIT: Record<ThemeKey, 'doors' | 'iris' | 'up' | 'side'> = {
  tet: 'doors', 'trung-thu': 'doors', noel: 'up', dong: 'up', halloween: 'iris', bien: 'iris', xuan: 'side', ha: 'side', thu: 'side',
};
export const INTRO_EXIT_MS = 850;
type Phase = 'loading' | 'playing' | 'leaving';

export function SeasonIntro() {
  const { active, appearance } = useActiveSeason();
  const { pathname } = useLocation();
  const key = active.key;
  const [running, setRunning] = useState<ThemeKey | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const started = useRef(false);
  const ref = useRef<HTMLCanvasElement>(null);
  const leave = useCallback(() => setPhase('leaving'), []);

  useEffect(() => {
    if (pathname !== '/' || !key) {
      setRunning(null);
      return;
    }
    if (started.current) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    started.current = true;
    const id = `season-intro:${key}`;
    try { if (sessionStorage.getItem(id) === '1') return; sessionStorage.setItem(id, '1'); } catch { /* trình duyệt chặn bộ nhớ */ }
    setRunning(key);
  }, [key, pathname]);

  // Chờ ảnh và phông sẵn sàng (tối đa 1,2 giây) để không khựng giữa chừng.
  useEffect(() => {
    if (!running) return undefined;
    let alive = true;
    const image = new Image();
    image.src = appearance?.cover ?? THEMES[running].cover;
    const ready = Promise.all([image.decode?.().catch(() => undefined), document.fonts?.ready]);
    const limit = new Promise((resolve) => { window.setTimeout(resolve, 1200); });
    void Promise.race([ready, limit]).then(() => { if (alive) setPhase((now) => (now === 'loading' ? 'playing' : now)); });
    return () => { alive = false; };
  }, [running, appearance?.cover]);

  useEffect(() => {
    if (!running) return undefined;
    const root = document.documentElement;
    if (phase === 'leaving') {
      const timer = window.setTimeout(() => setRunning(null), INTRO_EXIT_MS);
      return () => window.clearTimeout(timer);
    }
    root.dataset.intro = '1';
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') leave(); };
    window.addEventListener('keydown', key);
    window.addEventListener('wheel', leave, { passive: true });
    window.addEventListener('touchmove', leave, { passive: true });
    const timer = phase === 'playing' ? window.setTimeout(leave, INTRO_MS[running] - INTRO_EXIT_MS) : 0;
    return () => {
      delete root.dataset.intro; window.clearTimeout(timer);
      window.removeEventListener('keydown', key); window.removeEventListener('wheel', leave); window.removeEventListener('touchmove', leave);
    };
  }, [running, phase, leave]);

  const animate = phase !== 'loading';
  useEffect(() => {
    const canvas = ref.current;
    const g = running && animate ? canvas?.getContext('2d') : null;
    if (!running || !canvas || !g) return undefined;
    const draw = createScene(running);
    const total = INTRO_MS[running] / 1000;
    let ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    let w = 0; let h = 0; let frame = 0; let time = 0; let last = 0; let slow = 0;
    const size = () => {
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); g.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    const tick = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      // Máy yếu: hạ độ nét của lớp hiệu ứng thay vì để giật hình.
      if (last && now - last > 26) slow += 1;
      if (slow > 14 && ratio > 0.75) { ratio = 0.75; size(); }
      last = now; time += dt;
      g.clearRect(0, 0, w, h);
      g.globalAlpha = Math.min(1, time / 0.5);
      draw(g, w, h, time / total, time, dt);
      frame = requestAnimationFrame(tick);
    };
    size();
    window.addEventListener('resize', size);
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', size); };
  }, [running, animate]);

  if (!running || running !== key || pathname !== '/') return null;
  const cover = appearance?.cover ?? THEMES[running].cover;
  return (
    <div className={`season-intro si-${phase}`} data-testid="season-intro" data-theme-key={running} data-exit={INTRO_EXIT[running]}
      style={{ ['--intro-ms' as string]: `${INTRO_MS[running]}ms`, ['--exit-ms' as string]: `${INTRO_EXIT_MS}ms` }} onClick={leave}>
      <div className="si-panel si-panel-a" aria-hidden="true"><span style={{ backgroundImage: `url(${cover})` }} /></div>
      <div className="si-panel si-panel-b" aria-hidden="true"><span style={{ backgroundImage: `url(${cover})` }} /></div>
      <canvas ref={ref} aria-hidden="true" />
      <div className="season-intro-caption" aria-live="polite">
        <span className="text-white font-black tracking-widest">FASHIONHUB</span>
        <p className="si-title">{INTRO_TEXT[running].split(' ').map((word, index) =>
          <span key={index}>{index > 0 && ' '}<span className="si-word" style={{ ['--i' as string]: index }}><span>{word}</span></span></span>)}</p>
        <span className="si-line" aria-hidden="true" />
        <p className="si-sub">{INTRO_SUB[running]}</p>
      </div>
      <button type="button" className="season-intro-skip">Bỏ qua</button>
    </div>
  );
}
