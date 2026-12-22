import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import jsQR from 'jsqr';
import { Camera, ImageUp, QrCode, StopCircle } from 'lucide-react';
import { PageHeading } from '../../components/common';
import { useDbAuth } from '../../services/httpClient';

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function extractQrApprovalToken(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (TOKEN_RE.test(trimmed)) return trimmed;

  // Handle full URL or relative path ending in /login/qr#<token>
  const hashIndex = trimmed.indexOf('#');
  if (hashIndex !== -1) {
    const candidate = trimmed.slice(hashIndex + 1).trim();
    if (TOKEN_RE.test(candidate)) return candidate;
  }
  return null;
}

interface BarcodeDetectorLike {
  detect(source: HTMLImageElement | HTMLCanvasElement | ImageBitmap): Promise<Array<{ rawValue?: string }>>;
}

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

function decodeImageData(imageData: ImageData): string | null {
  const result = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: 'attemptBoth',
  });
  return result?.data ?? null;
}

function boostContrastGrayscale(src: ImageData): ImageData {
  const out = new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
  const d = out.data;
  let min = 255;
  let max = 0;
  for (let i = 0; i < d.length; i += 4) {
    const gray = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0;
    if (gray < min) min = gray;
    if (gray > max) max = gray;
  }
  const range = Math.max(1, max - min);
  for (let i = 0; i < d.length; i += 4) {
    const gray = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0;
    const stretched = Math.min(255, Math.max(0, Math.round(((gray - min) / range) * 255)));
    d[i] = stretched;
    d[i + 1] = stretched;
    d[i + 2] = stretched;
    d[i + 3] = 255;
  }
  return out;
}

async function decodeQrFromImage(
  img: HTMLImageElement,
  canvas: HTMLCanvasElement,
): Promise<string | null> {
  // 1. Native BarcodeDetector (best for phone photos of monitors with glare/tilt/moiré)
  const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (Detector) {
    try {
      const detector = new Detector({ formats: ['qr_code'] });
      const results = await detector.detect(img);
      const found = results.find((r) => r.rawValue)?.rawValue;
      if (found) return found;
    } catch {
      // Fallback to jsQR passes below
    }
  }

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;

  // 2. Multi-scale full-frame + center-crop passes with jsQR
  const attempts: Array<{ maxDim: number; crop: number; boost?: boolean }> = [
    { maxDim: 1200, crop: 1 },
    { maxDim: 800, crop: 1 },
    { maxDim: 1800, crop: 1 },
    { maxDim: 1000, crop: 0.65 },
    { maxDim: 1000, crop: 0.45 },
    { maxDim: 1200, crop: 1, boost: true },
    { maxDim: 900, crop: 0.65, boost: true },
    { maxDim: 560, crop: 1, boost: true },
  ];

  for (const { maxDim, crop, boost } of attempts) {
    const sw = Math.max(1, Math.round(naturalW * crop));
    const sh = Math.max(1, Math.round(naturalH * crop));
    const sx = Math.floor((naturalW - sw) / 2);
    const sy = Math.floor((naturalH - sh) / 2);
    const scale = Math.min(1, maxDim / Math.max(sw, sh));
    const dw = Math.max(1, Math.round(sw * scale));
    const dh = Math.max(1, Math.round(sh * scale));

    canvas.width = dw;
    canvas.height = dh;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
    const rawData = ctx.getImageData(0, 0, dw, dh);
    const decoded = decodeImageData(boost ? boostContrastGrayscale(rawData) : rawData);
    if (decoded) return decoded;
  }

  return null;
}

export function QrScanPage() {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setScanning(false);
  }, []);

  const handleDecoded = useCallback(
    (raw: string) => {
      const token = extractQrApprovalToken(raw);
      if (!token) {
        setError('Mã QR này không phải mã đăng nhập FashionHub hợp lệ.');
        return false;
      }
      stopCamera();
      navigate(`/login/qr#${token}`, { replace: true });
      return true;
    },
    [navigate, stopCamera],
  );

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const startCamera = async () => {
    setError('');
    setStatus('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Trình duyệt này không hỗ trợ camera trực tiếp. Hãy chọn "Chụp / chọn ảnh mã QR".');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setScanning(true);
      setStatus('Đưa mã QR trên màn hình máy tính vào giữa khung hình…');

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }

      const tick = () => {
        const v = videoRef.current;
        const c = canvasRef.current;
        if (!v || !c || !streamRef.current) return;
        if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
          c.width = v.videoWidth;
          c.height = v.videoHeight;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(v, 0, 0, c.width, c.height);
            const data = ctx.getImageData(0, 0, c.width, c.height);
            const decoded = decodeImageData(data);
            if (decoded && handleDecoded(decoded)) {
              return;
            }
          }
        }
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    } catch {
      stopCamera();
      setError(
        'Không thể mở camera trực tiếp (có thể do chưa cấp quyền hoặc đang dùng HTTP qua LAN). Hãy bấm "Chụp / chọn ảnh mã QR" bên dưới.',
      );
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError('');
    setStatus('Đang đọc mã QR từ ảnh…');
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      try {
        const canvas = canvasRef.current ?? document.createElement('canvas');
        const decoded = await decodeQrFromImage(img, canvas);
        setStatus('');
        if (!decoded) {
          setPreviewUrl(url);
          setError(
            'Không tìm thấy mã QR trong ảnh. Hãy chụp gần hơn, thẳng góc, tránh chói đèn hoặc dùng ứng dụng Camera gốc của điện thoại để quét.',
          );
          return;
        }
        URL.revokeObjectURL(url);
        handleDecoded(decoded);
      } catch {
        setPreviewUrl(url);
        setStatus('');
        setError('Không thể phân tích ảnh này. Hãy thử chụp lại rõ nét hơn.');
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setStatus('');
      setError('Không đọc được tệp ảnh này.');
    };
    img.src = url;
  };

  return (
    <div className="container-shell max-w-lg py-8 sm:py-12">
      <PageHeading
        eyebrow="ĐĂNG NHẬP NHANH"
        title="Quét mã QR"
        description="Quét mã QR hiển thị trên trang đăng nhập máy tính để đăng nhập nhanh bằng điện thoại."
      />

      {!useDbAuth ? (
        <div className="panel space-y-3 text-sm text-slate-600">
          <p>Chức năng quét mã QR chỉ hoạt động khi kết nối hệ thống đăng nhập backend.</p>
          <Link to="/login" className="btn-outline inline-flex">
            Về trang đăng nhập
          </Link>
        </div>
      ) : (
        <div className="panel space-y-5">
          {/* Live camera preview */}
          <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-900 aspect-square flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full object-cover ${scanning ? 'block' : 'hidden'}`}
            />
            {scanning ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-56 h-56 border-2 border-white/90 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.4)]" />
              </div>
            ) : previewUrl ? (
              <img
                src={previewUrl}
                alt="Ảnh mã QR vừa chụp"
                className="h-full w-full object-contain bg-slate-900"
              />
            ) : (
              <div className="text-center text-white/80 px-6 space-y-3">
                <QrCode size={56} className="mx-auto text-white/70" strokeWidth={1.4} />
                <p className="text-xs sm:text-sm leading-relaxed">
                  Mở trang <strong>/login</strong> trên máy tính, sau đó chọn quét camera hoặc chụp ảnh mã QR.
                </p>
              </div>
            )}
          </div>

          <canvas ref={canvasRef} className="hidden" />

          {/* Action buttons */}
          <div className="grid grid-cols-1 gap-2.5">
            {scanning ? (
              <button
                type="button"
                onClick={stopCamera}
                className="btn-secondary w-full py-3.5 text-xs sm:text-sm"
              >
                <StopCircle size={18} />
                Dừng camera
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startCamera()}
                className="btn-primary w-full py-3.5 text-xs sm:text-sm"
              >
                <Camera size={18} />
                Bật camera quét trực tiếp
              </button>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn-outline w-full py-3 text-xs sm:text-sm"
            >
              <ImageUp size={18} />
              Chụp / chọn ảnh mã QR
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
              aria-label="Chọn ảnh mã QR"
            />
          </div>

          {status && (
            <p role="status" className="text-xs text-center text-slate-600 font-medium">
              {status}
            </p>
          )}
          {error && (
            <p role="alert" className="field-error text-center">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
