import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Bot,
  MessageCircle,
  Send,
  X,
  BookOpen,
  ChevronRight,
  RotateCcw,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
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

function productOnHeading(line: string, sources: ChatSource[] = []) {
  const numbered = line.trim().match(numberedLine);
  const item = numbered?.[2] ?? line.trim().replace(/^(?:#{1,6}|[-*•])\s+/, '');
  const candidates = sources.filter(source => source.url?.startsWith('/products/'));
  const title = withoutCitations(item)
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_\[\]]/g, '').normalize('NFC').trim().toLocaleLowerCase('vi');
  const named = candidates
    .filter(source => {
      const name = source.title.normalize('NFC').trim().toLocaleLowerCase('vi');
      if (title === name || title === name + ':') return true;
      // A sentence beginning with a product name must retain its description.
      return title.startsWith(name) && /^\s*(?:[:–—-]\s*)?(?:giá (?:bán|từ):?\s*)?\d[\d.,]*\s*(?:đ|₫|vnđ|vnd)$/.test(title.slice(name.length));
    })
    .sort((a, b) => b.title.length - a.title.length)[0];
  return named;
}

export function FormattedChatMessage({ content, sources }: { content: string; sources?: ChatSource[] }) {
  const lines = content.split('\n');
  const nodes: React.ReactNode[] = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].trim();
    const trimmed = withoutCitations(rawLine)
      .replace(/^((?:\d+[.)]\s+)?)(?:\*{1,2}|_+)?\[([^\]]+)\]\s*[*_]*$/, '$1$2');
    const source = productOnHeading(rawLine, sources);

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
    if (numbered || source) {
      if (source?.url) {
        const price = source.excerpt?.match(/\d[\d.,]*\s*(?:đ|vnđ|vnd)/i)?.[0];
        const hasPrice = /^[-*\s]*(?:giá bán|giá từ|giá)[*\s]*:/i.test(lines[i + 1]?.trim() ?? '');
        const number = rawLine.match(numberedLine)?.[1];
        nodes.push(
          <Link key={i} to={source.url} className="group my-2 flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-2 transition hover:border-brand focus-visible:outline-brand">
            {source.imageUrl && (
              <img className="h-20 w-16 shrink-0 rounded-md bg-slate-50 object-contain" src={source.imageUrl} alt={source.title}
                onError={showProductPlaceholder} />
            )}
            <div className="min-w-0">
              <p className="text-sm">
                {number && `${number}. `}<strong className="break-words text-slate-900 group-hover:text-brand group-hover:underline">{source.title}</strong>
              </p>
              {price && !hasPrice && <p className="text-xs text-brand">{price}</p>}
            </div>
          </Link>,
        );
        continue;
      }
      if (numbered) nodes.push(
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
            <span className="font-bold text-red-600 text-sm">{cleanVal}</span>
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

function useChatSession() {
  const userId = useAuthStore((state) => state.user?.id ?? 'guest');
  const conversationKey = `${CHAT_CONVO_KEY}:${userId}`;
  const storageKey = `${CHAT_STORAGE_KEY}:${userId}`;
  const [conversationId, setConversationId] = useState<string>(() => {
    const storedId = readLocal<string>(conversationKey, '');
    if (storedId) return storedId;
    const newId = createUuid();
    writeLocal(conversationKey, newId);
    return newId;
  });

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    return readLocal<ChatMessage[]>(storageKey, []);
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const storedId = readLocal<string>(conversationKey, '');
    const nextId = storedId || createUuid();
    if (!storedId) writeLocal(conversationKey, nextId);
    setConversationId(nextId);
    setMessages(readLocal<ChatMessage[]>(storageKey, []));
    setError('');
  }, [conversationKey, storageKey]);

  // Persist messages whenever state updates
  useEffect(() => {
    writeLocal(storageKey, messages);
  }, [messages, storageKey]);

  const send = async (content: string) => {
    if (!content.trim() || pending) return;
    setError('');
    const question: ChatMessage = {
      id: createUuid(),
      conversationId,
      role: 'USER',
      content,
      createdAt: new Date().toISOString(),
    };
    setMessages((items) => {
      const next = [...items, question];
      writeLocal(storageKey, next);
      return next;
    });
    setPending(true);
    try {
      const answer = await chatService.send(content, conversationId);
      setMessages((items) => {
        const next = [...items, answer];
        writeLocal(storageKey, next);
        return next;
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không thể gửi câu hỏi.');
    } finally {
      setPending(false);
    }
  };

  const reset = () => {
    const newId = createUuid();
    writeLocal(conversationKey, newId);
    writeLocal(storageKey, []);
    setConversationId(newId);
    setMessages([]);
    setError('');
  };

  return { messages, pending, error, send, reset };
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
  const { messages, pending, error, send, reset } = useChatSession();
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
              onClick={reset}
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
          const inline = new Set(message.content.split('\n').map(line => productOnHeading(line, message.sources)));
          const sources = message.sources ?? [];
          return (
          <div
            key={message.id}
            className={message.role === 'USER' ? 'chat-message-user' : 'chat-message-bot'}
          >
            {message.role === 'USER' ? (
              <p className="leading-relaxed">{message.content}</p>
            ) : (
              <FormattedChatMessage content={message.content} sources={message.sources} />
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
                        {source.imageUrl && !inline.has(source) ? (
                          <img
                            src={source.imageUrl}
                            alt={source.title}
                            className="w-10 h-10 object-cover shrink-0 border border-[#eee] bg-[#f4f4f4]"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src = '/images/product-placeholder.svg';
                            }}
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
        {pending && <div className="chat-message-bot text-slate-500">Đang trả lời...</div>}
        {error && <p className="field-error text-sm">{error}</p>}
        <div ref={messagesEndRef} />
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send(input);
          setInput('');
        }}
        className={`border-t border-[#e5e5e5] bg-white p-3 flex gap-2 shrink-0 ${
          fullPage ? 'pb-[max(0.75rem,env(safe-area-inset-bottom))]' : ''
        }`}
      >
        <input
          aria-label="Nhập câu hỏi"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Hỏi FashionHub..."
          className="field flex-1"
        />
        <button disabled={pending || !input.trim()} aria-label="Gửi" className="btn-primary px-3">
          <Send size={17} />
        </button>
      </form>
    </div>
  );
}
export function ChatWidget() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  if (pathname === '/ai-assistant') return null;
  return (
    <div className="fixed bottom-5 right-5 z-40">
      {open && (
        <div className="mb-3 shadow-xl">
          <ChatPanel onClose={() => setOpen(false)} />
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
        <ChatPanel expanded fullPage onBack={handleBack} />
      </div>
    </div>
  );
}
