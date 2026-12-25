import { MessengerLink } from '../chat/Messenger';
import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Bot,
  MessageCircle,
  Send,
  Square,
  ImagePlus,
  X,
  BookOpen,
  ChevronRight,
  RotateCcw,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { preparePhoto } from './preparePhoto';
import { chatService } from '../../services/chat';
import { createUuid, readLocal, writeLocal } from '../../services/storage';
import { useAuthStore } from '../../stores/authStore';
import { showProductPlaceholder } from '../../utils/images';
import type { ChatMessage, ChatSource } from '../../types/models';

const prompts = [
  'Tư vấn chọn size',
  'Phí giao hàng thế nào?',
  'Chính sách đổi trả',
  'Gợi ý áo đẹp',
];

function renderInline(text: string): React.ReactNode[] {
  // Link only via server-provided sources. Model-written URLs remain plain text.
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index} className="font-bold text-slate-900">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
}

const citationCode = String.raw`\b(?:SP|TL)\d+\b`;
const citationItem = String.raw`(?:\[\s*${citationCode}\s*\]|${citationCode})`;
const citationSeparator = String.raw`(?:\s*[,;/:–—-]\s*(?:(?:và|hoặc)\s+)?|\s+(?:và|hoặc)\s+|\s*)`;
const citationList = String.raw`${citationItem}(?:${citationSeparator}${citationItem})*`;
const bracketedCitations = String.raw`\[\s*${citationList}\s*\](?:\([^()\s]+\))?`;
const citations = new RegExp(String.raw`\(\s*(?:${bracketedCitations}|${citationList})\s*\)|${bracketedCitations}|${citationList}`, 'gi');

function withoutCitations(text: string) {
  return text.replace(citations, '').replace(/[ \t]+(?=[,.!?;:)])/g, '').replace(/ {2,}/g, ' ').trim();
}

const numberedLine = /^(?:#{1,6}\s*)?(\d+)[.)]\s+(.*)$/;

const pricePattern = /\d[\d.,]*\s*(?:đ|₫|vnđ|vnd)/i;

// Accept presentation differences, but require the complete catalog name (including SKU).
function productKey(value: string) {
  return value.normalize('NFC').replace(/[*_()[\]]/g, '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
}

function productOnHeading(line: string, sources: ChatSource[] = []) {
  const numbered = line.match(numberedLine);
  const item = (numbered?.[2] ?? line.replace(/^(?:#{1,6}|[-*•])\s+/, ''))
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  const candidates = sources.filter(source => source.url?.startsWith('/products/'));
  if (!candidates.length) return;
  // Try the full line first, then split only at title/description boundaries.
  const boundaries = [...item.matchAll(/\s+[–—-]\s*|[–—:|]|\.(?=\s)|\s+(?=(?:\*{0,2}giá(?=\s|:)|\d[\d.,]*\s*(?:đ|₫|vnd)))/gi)];
  for (const end of [item.length, ...boundaries.map(m => m.index).reverse()]) {
    const key = productKey(item.slice(0, end));
    const matches = candidates.filter(candidate => productKey(candidate.title) === key);
    if (matches.length !== 1) continue;
    const detail = item.slice(end).replace(/^[\s–—:|.-]+/, '');
    return { source: matches[0], detail };
  }
}

export function FormattedChatMessage({ content, sources, onOpenProduct }: { content: string; sources?: ChatSource[]; onOpenProduct?: () => void }) {
  const lines = content.split('\n');
  const nodes: React.ReactNode[] = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].trim();
    const trimmed = withoutCitations(rawLine)
      .replace(/^((?:\d+[.)]\s+)?)(?:\*{1,2}|_+)?\[([^\]]+)\]\s*[*_]*$/, '$1$2');
    const product = productOnHeading(trimmed, sources);

    if (!trimmed) {
      nodes.push(<div key={`empty-${i}`} className="h-1.5" />);
      continue;
    }

    // 0. Horizontal divider rule: "---", "***", "___"
    if (/^[-*_]{3,}$/.test(trimmed)) {
      nodes.push(<div key={`div-${i}`} className="my-2 border-t border-slate-100" />);
      continue;
    }

    const numbered = trimmed.match(numberedLine);
    if (product?.source.url) {
      const { source, detail } = product;
      const leadingPrice = detail.match(/^(?:\*{0,2}(giá(?: bán)?(?: từ)?)\s*:?\**\s*)?\**(\d[\d.,]*\s*(?:đ|₫|vnđ|vnd))\**[.,\s]*/i);
      const description = detail.slice(leadingPrice?.[0].length ?? 0);
      const next = lines[i + 1]?.trim() ?? '';
      const hasPrice = pricePattern.test(detail) || (pricePattern.test(next) && !numberedLine.test(next));
      const price = leadingPrice?.[2] ?? (!hasPrice && source.excerpt?.match(pricePattern)?.[0]);
      nodes.push(
        <div key={i} className="py-1">
          <Link to={product.source.url} onClick={onOpenProduct}
            className="group flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white p-2 text-left transition-colors hover:border-brand focus-visible:outline-brand">
            {source.imageUrl && (
              <img className="h-20 w-16 shrink-0 rounded-md bg-slate-50 object-contain" src={source.imageUrl}
                alt={source.title} onError={showProductPlaceholder} />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm leading-snug text-slate-900">
                {numbered && `${numbered[1]}. `}<strong className="break-words group-hover:underline">{source.title}</strong>
              </p>
              {price && <p className="mt-1 text-sm font-semibold text-brand">{leadingPrice?.[1] && <span>{leadingPrice[1]} </span>}<span>{price}</span></p>}
            </div>
            <ChevronRight size={16} aria-hidden className="shrink-0 text-slate-500 group-hover:text-brand" />
          </Link>
          {description && <p className="mt-1.5 text-sm leading-relaxed text-slate-800">{renderInline(description)}</p>}
        </div>,
      );
      continue;
    }
    if (numbered) {
      nodes.push(
        <p key={i} className="mt-2 text-sm font-medium leading-relaxed">
          {numbered[1]}. {renderInline(numbered[2])}
        </p>,
      );
      continue;
    }

    // 2. Attribute bullet item: "- **Giá:** 99.000 đ" or "| Giá bán: **125.100 đ**" or "- Màu sắc: ..."
    const kvMatch = trimmed.match(
      /^(?:[-*•|]\s*)?(?:\*\*([^*:]+):\*\*|\*\*([^*:]+)\*\*:\s*|([A-Za-zÀ-ỹ\s]{2,20}):)\s*(.*)$/,
    );
    if (kvMatch) {
      const key = (kvMatch[1] || kvMatch[2] || kvMatch[3] || '').trim();
      const rawVal = (kvMatch[4] || '').trim();
      const cleanVal = rawVal.replace(/\*\*/g, '').replace(/^\*|\*$/g, '').trim();
      const kLower = key.toLowerCase();

      if (kLower.includes('giá')) {
        nodes.push(
          <div
            key={`kv-${i}`}
            className="flex items-center gap-2 text-xs py-0.5 pl-2.5 ml-2 border-l-2 border-brand/40"
          >
            <span className="font-medium text-slate-500 min-w-16">Giá bán:</span>
            <span className="chat-price font-bold text-red-600 text-sm">{cleanVal}</span>
          </div>,
        );
        continue;
      }
      if (kLower.includes('màu')) {
        nodes.push(
          <div
            key={`kv-${i}`}
            className="flex items-center gap-2 text-xs py-0.5 pl-2.5 ml-2 border-l-2 border-brand/40"
          >
            <span className="font-medium text-slate-500 min-w-16">Màu sắc:</span>
            <span className="text-slate-800 font-medium">{cleanVal}</span>
          </div>,
        );
        continue;
      }
      if (kLower.includes('size') || kLower.includes('cỡ')) {
        nodes.push(
          <div
            key={`kv-${i}`}
            className="flex items-center gap-2 text-xs py-0.5 pl-2.5 ml-2 border-l-2 border-brand/40"
          >
            <span className="font-medium text-slate-500 min-w-16">Kích cỡ:</span>
            <span className="text-slate-800 font-medium">{cleanVal}</span>
          </div>,
        );
        continue;
      }
      if (
        kLower.includes('lý do') ||
        kLower.includes('phù hợp') ||
        kLower.includes('nổi bật') ||
        kLower.includes('điểm')
      ) {
        nodes.push(
          <div
            key={`kv-${i}`}
            className="text-xs text-slate-600 bg-white/90 border border-slate-200/80 rounded-lg p-2 ml-2 mt-1 leading-relaxed"
          >
            <span className="font-semibold text-slate-700 block mb-0.5">💡 {key}:</span>
            <span className="italic">{renderInline(cleanVal)}</span>
          </div>,
        );
        continue;
      }

      nodes.push(
        <div
          key={`kv-${i}`}
          className="flex items-start gap-1.5 text-xs py-0.5 pl-2.5 ml-2 border-l-2 border-slate-200"
        >
          <span className="font-semibold text-slate-800 shrink-0">{key}:</span>
          <span className="text-slate-700">{renderInline(cleanVal)}</span>
        </div>,
      );
      continue;
    }

    // 3. Bullet line: "- item" or "* item" or "• item"
    const bulletMatch = trimmed.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch) {
      const contentText = bulletMatch[1];
      nodes.push(
        <div key={`bullet-${i}`} className="flex items-start gap-2 py-0.5 text-xs sm:text-sm text-slate-700">
          <span className="text-brand shrink-0 mt-0.5 font-bold">•</span>
          <span className="flex-1 leading-relaxed">{renderInline(contentText)}</span>
        </div>,
      );
      continue;
    }

    // 4. Regular paragraph
    nodes.push(
      <p key={`p-${i}`} className="text-xs sm:text-sm text-slate-800 leading-relaxed mb-1.5 last:mb-0">
        {renderInline(trimmed)}
      </p>,
    );
  }

  return <div className="space-y-1">{nodes}</div>;
}

const CHAT_STORAGE_KEY = 'fashionhub_active_chat_messages';
const CHAT_CONVO_KEY = 'fashionhub_active_conversation_id';

// Keep the request alive when switching between the widget and the full page.
const inFlight = new Map<string, { controller: AbortController; id: string; done: Promise<void> }>();

function useChatSession() {
  const userId = useAuthStore(state => state.user?.id ?? 'guest');
  const conversationKey = `${CHAT_CONVO_KEY}:${userId}`;
  const storageKey = `${CHAT_STORAGE_KEY}:${userId}`;
  const [conversationId, setConversationId] = useState(() => {
    const id = readLocal<string>(conversationKey, '') || createUuid();
    writeLocal(conversationKey, id);
    return id;
  });
  const [messages, setMessages] = useState(() => readLocal<ChatMessage[]>(storageKey, []));
  const [pending, setPending] = useState(() => inFlight.has(conversationId));
  const [error, setError] = useState('');
  const [image, setImage] = useState('');

  useEffect(() => {
    const request = inFlight.get(conversationId);
    if (!request) return;
    let active = true;
    void request.done.then(() => {
      if (active && !request.controller.signal.aborted) {
        setMessages(readLocal<ChatMessage[]>(storageKey, []));
        setPending(false);
      }
    });
    return () => { active = false; };
  }, [conversationId, storageKey]);

  const send = async (value: string) => {
    if ((!value.trim() && !image) || inFlight.has(conversationId)) return;
    const content = value.trim() || 'Gợi ý cả bộ theo phong cách trong ảnh';
    setError('');
    const question: ChatMessage = {
      id: createUuid(), conversationId, role: 'USER', content,
      createdAt: new Date().toISOString(), hasPhoto: !!image,
    };
    const last = messages.at(-1);
    const next = last?.role === 'USER' && last.content === content
      ? [...messages.slice(0, -1), question] : [...messages, question];
    setMessages(next);
    writeLocal(storageKey, next);
    setPending(true);
    const controller = new AbortController();
    const { signal } = controller;
    const request = (async () => {
      try {
        const answer = await chatService.send(content, conversationId, image || undefined, question.id, signal);
        if (signal.aborted || readLocal(conversationKey, conversationId) !== conversationId) return;
        const updated = [...next, answer];
        writeLocal(storageKey, updated);
        setMessages(updated);
        setImage('');
      } catch (caught) {
        if (!signal.aborted && readLocal(conversationKey, conversationId) === conversationId)
          setError(caught instanceof Error ? caught.message : 'Không thể gửi câu hỏi.');
      } finally {
        if (inFlight.get(conversationId)?.controller === controller) {
          inFlight.delete(conversationId);
          if (readLocal(conversationKey, conversationId) === conversationId) setPending(false);
        }
      }
    })();
    inFlight.set(conversationId, { controller, id: question.id, done: request });
    await request;
  };

  const stop = () => {
    const current = inFlight.get(conversationId);
    if (!current) return;
    inFlight.delete(conversationId);
    current.controller.abort();
    const updated = messages.map(msg => msg.id === current.id ? { ...msg, stopped: true } : msg);
    writeLocal(storageKey, updated);
    setMessages(updated);
    setPending(false);
    setError('');
    setImage('');
    // A newer turn also invalidates the old one on the server if this request fails.
    void chatService.stop(conversationId, current.id).catch(() => {});
  };

  const reset = () => {
    stop();
    const newId = createUuid();
    writeLocal(conversationKey, newId);
    writeLocal(storageKey, []);
    setConversationId(newId);
    setMessages([]);
    setPending(false);
    setImage('');
    setError('');
  };

  return { messages, pending, error, send, stop, reset, image, setImage };
}
function ChatPanel({
  expanded = false,
  fullPage = false,
  onBack,
  onClose,
}: {
  expanded?: boolean;
  fullPage?: boolean;
  onBack?: () => void;
  onClose?: () => void;
}) {
  const { messages, pending, error, send, stop, reset, image, setImage } = useChatSession();
  const questionInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const [processing, setProcessing] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const unanswered = !pending && !messages.at(-1)?.stopped && messages.at(-1)?.role === 'USER' ? messages.at(-1) : undefined;
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (!pending) { setWaiting(false); return; }
    const timer = setTimeout(() => setWaiting(true), 8000);
    return () => clearTimeout(timer);
  }, [pending]);
  const [input, setInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof messagesEndRef.current?.scrollIntoView === 'function') {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, pending]);

  const panelClass = fullPage
    ? 'bg-white flex flex-col fixed inset-0 z-50 w-full h-[100dvh] rounded-none border-0 overflow-hidden md:static md:w-full md:h-[640px] md:border md:border-[#e5e5e5] md:shadow-sm'
    : `chat-panel ${expanded ? 'chat-expanded' : ''}`;

  return (
    <div className={panelClass}>
      <div
        className={`bg-ink text-white px-3.5 py-3 sm:px-4 sm:py-3.5 flex items-center justify-between gap-2 border-b border-white/10 shrink-0 ${
          fullPage ? 'pt-[max(0.75rem,env(safe-area-inset-top))]' : ''
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Quay lại"
              className="md:hidden w-8 h-8 -ml-1 flex items-center justify-center text-white hover:bg-white/15 active:scale-95 transition shrink-0"
            >
              <ArrowLeft size={19} />
            </button>
          )}
          {fullPage ? (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 bg-brand text-white flex items-center justify-center shrink-0">
                <Bot size={17} strokeWidth={1.8} />
              </div>
              <div className="min-w-0">
                <strong className="block text-xs font-extrabold uppercase tracking-wider truncate">
                  FashionHub Bot
                </strong>
                <span className="block text-[11px] text-white/65 truncate">
                  Tư vấn mua sắm & chọn size
                </span>
              </div>
            </div>
          ) : (
            <Link
              to="/ai-assistant"
              onClick={() => onClose?.()}
              title="Mở toàn màn hình Trợ lý AI"
              className="flex items-center gap-2.5 min-w-0 group no-underline text-white hover:opacity-90 transition"
            >
              <div className="w-8 h-8 bg-brand text-white flex items-center justify-center shrink-0 transition-transform group-hover:scale-105">
                <Bot size={17} strokeWidth={1.8} />
              </div>
              <div className="min-w-0">
                <strong className="block text-xs font-extrabold uppercase tracking-wider truncate group-hover:underline">
                  FashionHub Bot
                </strong>
                <span className="block text-[11px] text-white/65 truncate">
                  Tư vấn mua sắm & chọn size
                </span>
              </div>
            </Link>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              disabled={processing}
              onClick={() => { reset(); setPhotoError(''); setInput(''); }}
              title="Làm mới cuộc trò chuyện"
              className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-white/80 hover:text-white border border-white/20 hover:border-white/50 px-2.5 py-1.5 transition shrink-0"
            >
              <RotateCcw size={12} />
              <span className="hidden sm:inline">Làm mới</span>
            </button>
          )}
          {onClose && (
            <button
              type="button"
              aria-label="Đóng chat"
              onClick={onClose}
              className="w-8 h-8 flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10 transition shrink-0"
            >
              <X size={18} />
            </button>
          )}
        </div>
      </div>
      <MessengerLink />
      <div className="flex-1 overflow-y-auto p-4 space-y-3.5 min-h-0 bg-white">
        {!messages.length && (
          <div className="text-sm text-[#444] bg-[#fafafa] p-4 border border-[#e5e5e5]">
            <p className="font-bold text-xs uppercase tracking-wider text-ink mb-1">
              Xin chào! Mình có thể giúp gì?
            </p>
            <p className="text-xs text-[#767676]">
              Hỏi về sản phẩm, chọn size, giao hàng hoặc đổi trả.
            </p>
            <div className="flex flex-wrap gap-2 mt-3.5">
              {prompts.map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => void send(prompt)}
                  className="border border-[#ccc] text-ink bg-white px-3 py-1.5 text-xs font-medium hover:border-ink hover:bg-[#f4f4f4] transition"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((message) => {
          const sources = message.sources ?? [];
          return (
          <div
            key={message.id}
            className={message.role === 'USER' ? 'chat-message-user' : 'chat-message-bot'}
          >
            {message.role === 'USER' ? (
              <p className="leading-relaxed">{message.hasPhoto && <span className="block text-xs mb-1">Đã gửi ảnh trang phục</span>}{message.content}
                {message.stopped && <span className="block mt-1 text-xs opacity-90">Đã dừng phản hồi</span>}
              </p>
            ) : (
              <FormattedChatMessage content={message.content} sources={message.sources} onOpenProduct={onClose} />
            )}
            {sources.length > 0 && (
              <section aria-label="Nguồn tham khảo" className="mt-3 pt-2.5 border-t border-[#e5e5e5] space-y-2 w-full min-w-0 overflow-hidden">
                <span className="text-[10px] font-bold text-[#767676] uppercase tracking-wider block">
                  Nguồn tham khảo:
                </span>
                <div className="grid grid-cols-1 gap-1.5 w-full min-w-0">
                  {sources.map((source, idx) => {
                    const cardContent = (
                      <div className="flex items-center gap-2.5 p-2 bg-white border border-[#e5e5e5] hover:border-ink transition-colors group text-left w-full min-w-0 overflow-hidden box-border">
                        {source.imageUrl ? (
                          <img
                            src={source.imageUrl}
                            alt=""
                            className="w-10 h-10 object-contain shrink-0 border border-[#eee] bg-[#f4f4f4]"
                            onError={showProductPlaceholder}
                          />
                        ) : (
                          <div className="w-10 h-10 bg-[#f4f4f4] border border-[#eee] flex items-center justify-center shrink-0 text-[#767676]">
                            <BookOpen size={15} strokeWidth={1.7} />
                          </div>
                        )}
                        <div className="min-w-0 flex-1 overflow-hidden">
                          <p className="text-xs font-bold text-ink truncate group-hover:text-brand transition-colors">
                            {source.title}
                          </p>
                          {source.excerpt && (
                            <p className="text-[11px] text-[#767676] truncate mt-0.5">
                              {source.excerpt}
                            </p>
                          )}
                        </div>
                        <div className="text-[#999] group-hover:text-ink transition-colors shrink-0">
                          <ChevronRight size={14} />
                        </div>
                      </div>
                    );

                    const sourceKey = source.citation ?? `${source.documentId}-${idx}`;
                    const internalUrl = source.url?.startsWith('/') && !source.url.startsWith('//');
                    return internalUrl && source.url ? (
                        <Link
                          key={sourceKey}
                          to={source.url}
                          onClick={onClose}
                          className="block w-full min-w-0 no-underline"
                        >
                          {cardContent}
                        </Link>
                    ) : (
                      <div key={sourceKey} className="w-full min-w-0">{cardContent}</div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
          );
        })}
        {pending && <div role="status" className="chat-message-bot text-slate-600">
          {waiting ? 'AI vẫn đang xử lý, bạn không cần gửi lại.' : image ? 'Đang xem ảnh và tìm trang phục…' : 'Đang trả lời...'}
        </div>}
        {unanswered && <div role="alert" className="text-sm text-red-700">
          <p>{error || 'Chưa nhận được câu trả lời.'}</p>
          {unanswered.hasPhoto && !image ? <p>Hãy chọn lại ảnh để thử lại.</p> :
            <button type="button" className="mt-1 font-semibold underline" disabled={processing}
              onClick={() => void send(unanswered.content)}>Thử gửi lại</button>}
        </div>}
        <div ref={messagesEndRef} />
      </div>
      {photoError && <p role="alert" className="px-3 py-2 text-xs text-red-700">{photoError}</p>}
      {image && <div className="flex shrink-0 gap-3 items-center bg-slate-50 px-3 py-2 text-xs text-slate-700">
        <img src={`data:image/jpeg;base64,${image}`} alt="Ảnh trang phục đã chọn" className="w-12 h-14 object-cover rounded" />
        <p>Ảnh sẽ được gửi tới dịch vụ AI (OpenRouter hoặc Gemini). FashionHub không lưu ảnh trong lịch sử.</p>
        <button type="button" aria-label="Bỏ ảnh" disabled={pending} onClick={() => setImage('')}><X size={18} /></button>
      </div>}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (pending || processing || (!input.trim() && !image)) return;
          void send(input);
          setInput('');
        }}
        className={`border-t border-[#e5e5e5] bg-white p-3 flex gap-2 shrink-0 ${
          fullPage ? 'pb-[max(0.75rem,env(safe-area-inset-bottom))]' : ''
        }`}
      >
        <input ref={photoInput} hidden type="file" accept="image/jpeg,image/png,image/webp"
          aria-label="Chọn tệp ảnh" onChange={async event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            setPhotoError('');
            setProcessing(true);
            try { setImage(await preparePhoto(file)); }
            catch (e) { setImage(''); setPhotoError(e instanceof Error ? e.message : 'Ảnh không hợp lệ.'); }
            finally { setProcessing(false); }
          }} />
        <button type="button" className="px-1 text-slate-600 hover:text-ink disabled:opacity-50"
          aria-label="Thêm ảnh trang phục" title="Chọn ảnh để AI gợi ý cả bộ" disabled={processing || pending}
          onClick={() => photoInput.current?.click()}><ImagePlus size={21} /></button>
        <input
          ref={questionInput}
          maxLength={4000}
          aria-label="Nhập câu hỏi"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={processing ? "Đang xử lý ảnh…" : image ? "Gợi ý cả bộ theo ảnh..." : "Hỏi FashionHub..."}
          className="chat-question min-w-0 flex-1"
        />
        {pending ? (
          <button type="button" aria-label="Dừng phản hồi" title="Dừng phản hồi"
            className="btn-primary px-3 flex items-center gap-1.5 shrink-0"
            onClick={() => { stop(); questionInput.current?.focus(); }}>
            <Square size={13} fill="currentColor" /> <span className="text-xs">Dừng</span>
          </button>
        ) : (
          <button type="submit" disabled={processing || (!input.trim() && !image)} aria-label="Gửi" className="btn-primary px-3">
            <Send size={17} />
          </button>
        )}
      </form>
    </div>
  );
}
export function ChatWidget() {
  const userKey = useAuthStore(state => state.user?.id);
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  if (pathname === '/ai-assistant') return null;
  return (
    <div className="chat-widget fixed bottom-5 right-5 z-40">
      {open && (
        <div className="mb-3 shadow-xl">
          <ChatPanel key={userKey} onClose={() => setOpen(false)} />
        </div>
      )}
      <div className="relative flex justify-end group/fab">
        {!open && (
          <span
            role="tooltip"
            className="hidden sm:inline-flex items-center whitespace-nowrap bg-ink text-white text-[11px] font-bold uppercase tracking-wider px-2.5 py-1.5 mr-2.5 self-center shadow-md opacity-0 translate-x-1 pointer-events-none group-hover/fab:opacity-100 group-hover/fab:translate-x-0 group-focus-within/fab:opacity-100 group-focus-within/fab:translate-x-0 transition-all duration-200"
          >
            Tư vấn mua sắm
          </span>
        )}
        <button
          onClick={() => setOpen(!open)}
          aria-label={open ? 'Đóng tư vấn' : 'Mở tư vấn mua sắm'}
          className="chat-fab"
        >
          {open ? <X size={20} /> : <MessageCircle size={22} strokeWidth={1.8} />}
        </button>
      </div>
    </div>
  );
}
export function ChatPage() {
  const userKey = useAuthStore(state => state.user?.id);
  const navigate = useNavigate();
  const handleBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate('/');
  };
  return (
    <div className="md:container-shell md:py-10">
      <div className="max-w-3xl mx-auto">
        <div className="hidden md:block mb-6">
          <span className="eyebrow text-brand">TRỢ LÝ MUA SẮM</span>
          <h1 className="text-3xl font-bold">Trợ lý mua sắm</h1>
          <p className="text-slate-500 mt-2">
            Hỏi về sản phẩm, cách phối đồ hoặc chính sách mua hàng.
          </p>
        </div>
        <ChatPanel key={userKey} expanded fullPage onBack={handleBack} />
      </div>
    </div>
  );
}
