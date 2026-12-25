import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { RefreshCw, Smartphone } from 'lucide-react';
import { PageHeading } from '../../components/common';
import { endpoints } from '../../services/endpoints';
import { hasAccessToken, httpClient, useDbAuth } from '../../services/httpClient';
import { useAuthStore, type AuthSession } from '../../stores/authStore';

const approvalPath = '/login/qr';
const QR_TTL_SECONDS = 120;
type Challenge = { claimToken: string; approvalToken: string };
type Claim = { status: 'pending' | 'expired' } | { status: 'approved'; session: AuthSession };

function verificationCode(token: string) {
  return token.slice(0, 6).toUpperCase();
}

function formatCountdown(seconds: number) {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function QrLogin({ returnTo }: { returnTo: string }) {
  const navigate = useNavigate();
  const acceptSession = useAuthStore((state) => state.acceptSession);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [generation, setGeneration] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(QR_TTL_SECONDS);
  const [message, setMessage] = useState('');
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);

  const manualRefresh = useCallback(() => {
    setChallenge(null);
    setMessage('');
    setSecondsLeft(QR_TTL_SECONDS);
    setGeneration((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!challenge) return;
    setSecondsLeft(QR_TTL_SECONDS);
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [challenge]);

  useEffect(() => {
    if (loopback) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let renewal: number | undefined;
    function renew() {
      controller.abort();
      window.clearTimeout(timer);
      window.clearTimeout(renewal);
      setChallenge(null);
      setMessage('');
      setSecondsLeft(QR_TTL_SECONDS);
      setGeneration((n) => n + 1);
    }
    async function start() {
      try {
        const { data } = await httpClient.post<{ data: Challenge }>(
          endpoints.auth.startQr, undefined, { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        setChallenge(data.data);
        renewal = window.setTimeout(renew, QR_TTL_SECONDS * 1000);
        void poll(data.data.claimToken);
      } catch {
        if (controller.signal.aborted) return;
        setMessage('Chưa thể tạo mã QR. Hệ thống sẽ thử lại sau 5 giây.');
        timer = window.setTimeout(renew, 5000);
      }
    }
    async function poll(claimToken: string) {
      try {
        const { data } = await httpClient.post<{ data: Claim }>(
          endpoints.auth.claimQr, { claimToken }, { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        const result = data.data;
        if (result.status === 'approved') {
          window.clearTimeout(renewal);
          acceptSession(result.session);
          navigate(result.session.user.role === 'ADMIN' ? '/admin' : returnTo, { replace: true });
        } else if (result.status === 'pending') {
          timer = window.setTimeout(() => void poll(claimToken), 2000);
        } else {
          renew();
        }
      } catch {
        if (controller.signal.aborted) return;
        timer = window.setTimeout(() => void poll(claimToken), 5000);
      }
    }
    void start();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.clearTimeout(renewal);
    };
  }, [generation, loopback, acceptSession, navigate, returnTo]);

  const isExpiringSoon = secondsLeft <= 15;

  return (
    <section
      className="panel flex flex-col bg-[#fafafa] border-t-2 border-t-brand"
      aria-labelledby="qr-heading"
    >
      <div className="border-b border-[#e8e8e8] pb-3">
        <h2 id="qr-heading" className="text-base font-extrabold uppercase tracking-wider text-ink">
          Hoặc đăng nhập bằng mã QR
        </h2>
        <p className="mt-1 text-xs text-[#666]">
          Dùng camera điện thoại quét mã rồi xác nhận đăng nhập.
        </p>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-4 pt-5 text-center">
        {challenge ? (
          <div className="space-y-4 text-center w-full max-w-[310px]">
            {/* Clean larger QR code */}
            <div className="inline-block p-2.5 bg-white border border-[#e5e5e5] shadow-sm">
              <QRCodeSVG
                className="mx-auto h-auto max-w-full bg-white block"
                value={new URL(`${approvalPath}#${challenge.approvalToken}`, window.location.origin).href}
                size={260}
                level="M"
                marginSize={4}
                title="Mã QR đăng nhập FashionHub"
              />
            </div>

            {/* Verification code pill */}
            <div className="flex items-center justify-center gap-2 text-xs text-[#666]">
              <span>Mã đối chiếu</span>
              <strong className="font-mono text-sm text-ink bg-white border border-[#dcdcdc] px-2.5 py-0.5 tracking-[0.2em]">
                {verificationCode(challenge.approvalToken)}
              </strong>
            </div>

            {/* Simple countdown text + manual refresh */}
            <div className="flex items-center justify-center gap-3 text-sm text-[#555]" role="status">
              <span>
                Làm mới trong{' '}
                <strong
                  className={`font-mono tabular-nums ${
                    isExpiringSoon ? 'text-amber-600' : 'text-ink'
                  }`}
                >
                  {formatCountdown(secondsLeft)}
                </strong>
              </span>
              <button
                type="button"
                onClick={manualRefresh}
                className="inline-flex items-center gap-1 text-xs font-bold text-ink hover:text-brand transition-colors"
              >
                <RefreshCw size={13} />
                Làm mới
              </button>
            </div>

            {/* Subtle 3-step micro-guide */}
            <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#e8e8e8] text-[10px] font-semibold uppercase tracking-wide text-[#767676]">
              <span className="inline-flex items-center gap-1">
                <Smartphone size={12} className="text-brand" />
                1. Quét mã
              </span>
              <span className="text-[#ccc]">›</span>
              <span>2. Đối chiếu</span>
              <span className="text-[#ccc]">›</span>
              <span>3. Xác nhận</span>
            </div>
          </div>
        ) : (
          !loopback &&
          !message && (
            <div className="space-y-3 py-10" role="status">
              <div className="w-[260px] h-[260px] mx-auto shimmer-box border border-[#e5e5e5]" />
              <p className="text-xs text-slate-600">Đang tạo mã QR…</p>
            </div>
          )
        )}
        {loopback && (
          <p className="text-xs text-slate-600 max-w-xs leading-relaxed">
            Mở FashionHub bằng địa chỉ IP LAN của máy để tạo mã cho điện thoại.
          </p>
        )}
        {message && (
          <p className="field-error" role="alert">
            {message}
          </p>
        )}
      </div>
    </section>
  );
}

export function QrApprovalPage() {
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const token = location.hash.slice(1);
  const [status, setStatus] = useState<'idle' | 'submitting' | 'approved'>('idle');
  const [error, setError] = useState('');
  const valid = useDbAuth && /^[A-Za-z0-9_-]{43}$/.test(token);

  async function approve() {
    setStatus('submitting');
    setError('');
    try {
      await httpClient.get(`${endpoints.auth.me}/session`);
      await httpClient.post(endpoints.auth.approveQr, { approvalToken: token });
      setStatus('approved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xác nhận đăng nhập.');
      setStatus('idle');
    }
  }

  return (
    <div className="container-shell max-w-lg py-12">
      <div className="panel space-y-4">
        <PageHeading title="Xác nhận đăng nhập bằng QR" />
        {!valid ? (
          <p>Mã QR không hợp lệ. Hãy tạo mã mới trên máy tính.</p>
        ) : status === 'approved' ? (
          <p role="status">Đã xác nhận. Hãy quay lại máy tính để tiếp tục.</p>
        ) : (
          <>
            <p className="text-sm">Chỉ xác nhận nếu mã trên máy tính của bạn trùng với mã bên dưới.</p>
            <p className="rounded-lg bg-slate-100 p-4 text-center font-mono text-2xl font-bold tracking-widest">
              {verificationCode(token)}
            </p>
            {user && hasAccessToken() ? (
              <>
                <p className="text-sm">Đăng nhập trên máy tính bằng tài khoản <strong>{user.email}</strong>.</p>
                <button type="button" className="btn-primary w-full" disabled={status === 'submitting'} onClick={() => void approve()}>
                  {status === 'submitting' ? 'Đang xác nhận…' : 'Xác nhận đăng nhập'}
                </button>
              </>
            ) : (
              <Link to="/login" state={{ from: approvalPath + location.hash }} className="btn-primary block text-center">
                Đăng nhập trên điện thoại
              </Link>
            )}
            {error && <p role="alert" className="field-error">{error}</p>}
          </>
        )}
      </div>
    </div>
  );
}
