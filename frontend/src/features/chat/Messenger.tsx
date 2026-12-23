import { createContext, useContext, useState, type ReactNode } from 'react';
import { ArrowUpRight, Copy, MessageCircleMore } from 'lucide-react';
import { pageFromInput, useMessengerSettings } from '../../services/messenger';

const MessengerUrl = createContext('');

export function MessengerProvider({ children }: { children: ReactNode }) {
  const { data } = useMessengerSettings(true);
  const page = data?.enabled && pageFromInput(data.page);
  return <MessengerUrl.Provider value={page ? 'https://m.me/' + page : ''}>{children}</MessengerUrl.Provider>;
}

export function MessengerLink({ productSlug, orderCode }: { productSlug?: string; orderCode?: string }) {
  const href = useContext(MessengerUrl);
  const [copied, setCopied] = useState('');
  const [manual, setManual] = useState('');
  if (!href) return null;
  const value = orderCode || (productSlug ? new URL('/products/' + encodeURIComponent(productSlug), window.location.origin).href : '');
  const label = orderCode ? 'Sao chép mã đơn' : 'Sao chép link sản phẩm';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(value);
      setManual('');
    } catch { setManual(value); }
  };
  return (
    <div className={value ? 'my-3' : 'shrink-0 border-b bg-white'}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm border border-brand/20 bg-brand/5 rounded-lg">
        <a href={href} target="_blank" rel="noopener noreferrer"
          className="flex items-center gap-2 text-brand font-semibold hover:underline min-h-8">
          <MessageCircleMore size={18} aria-hidden="true" />
          {orderCode ? 'Hỗ trợ đơn hàng' : 'Chat với cửa hàng'} qua Messenger
          <ArrowUpRight size={15} aria-hidden="true" />
        </a>
        {value && <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 text-xs font-medium min-h-8 hover:underline">
          <Copy size={14} aria-hidden="true" /><span aria-live="polite">{copied === value ? 'Đã sao chép' : label}</span>
        </button>}
        {manual && manual === value && <label className="w-full text-xs">
          Chọn và sao chép để gửi cho cửa hàng
          <input readOnly autoFocus onFocus={e => e.target.select()} value={value} className="field w-full mt-1" />
        </label>}
      </div>
    </div>
  );
}
