import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { productService } from '../services/catalog';
import { formatCurrency } from '../utils/format';
import { getThumbnailUrl, showOriginalOrPlaceholder } from '../utils/images';

const popularKeywords = ['Áo polo', 'Áo phông', 'Quần jeans', 'Áo khoác gió'];

export function ProductSearchBox({ mobile, transparent, onNavigate }: {
  mobile: boolean;
  transparent: boolean;
  onNavigate: () => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState('');
  const [debouncedTerm, setDebouncedTerm] = useState('');
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(-1);
  const query = term.trim();
  const { data, isError } = useQuery({
    queryKey: ['products', 'suggestions', debouncedTerm],
    queryFn: ({ signal }) => productService.suggestions(debouncedTerm, signal),
    enabled: open && query.length >= 2 && query === debouncedTerm,
    staleTime: 30_000,
    retry: false,
  });
  const suggestions = query === debouncedTerm ? data ?? [] : [];

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedTerm(query), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setOpen(false);
    setSelected(-1);
    if (location.pathname === '/search') {
      setTerm((new URLSearchParams(location.search).get('q') ?? '').slice(0, 120));
    }
  }, [location.pathname, location.search]);

  function finishNavigation() {
    setOpen(false);
    setSelected(-1);
    onNavigate();
  }

  function search(keyword: string) {
    const value = keyword.trim();
    if (!value) return;
    setTerm(value);
    navigate(`/search?q=${encodeURIComponent(value)}`);
    finishNavigation();
  }

  return (
    <div
      className={`relative ${mobile
        ? 'flex sm:hidden w-full my-2'
        : 'hidden sm:flex flex-1 min-w-[190px] max-w-[220px] md:max-w-[260px] lg:max-w-[300px] xl:max-w-[340px] ml-auto mr-1 sm:mr-3'}`}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
          setSelected(-1);
        }
      }}
    >
      <form
        role="search"
        className={`search-box w-full ${transparent
          ? 'bg-white/95 backdrop-blur-sm border-white/60 text-ink shadow-sm focus-within:bg-white focus-within:ring-2 focus-within:ring-white/80'
          : 'border-[#ccc] bg-[#f8f8f8] focus-within:border-ink focus-within:bg-white'}`}
        onSubmit={(event) => {
          event.preventDefault();
          search(term);
        }}
      >
        <input
          ref={input}
          role="combobox"
          aria-label="Tìm kiếm sản phẩm"
          aria-autocomplete="list"
          aria-expanded={open && suggestions.length > 0}
          aria-controls={open && suggestions.length ? listId : undefined}
          aria-activedescendant={open && suggestions[selected] ? `${listId}-${selected}` : undefined}
          autoComplete="off"
          maxLength={120}
          value={term}
          onChange={(event) => {
            setTerm(event.target.value);
            setSelected(-1);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Escape' && open) {
              event.preventDefault();
              setOpen(false);
              setSelected(-1);
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              if (!suggestions.length) return;
              event.preventDefault();
              const last = suggestions.length - 1;
              setOpen(true);
              setSelected(event.key === 'ArrowDown'
                ? (selected >= last ? 0 : selected + 1)
                : (selected <= 0 ? last : selected - 1));
            } else if (event.key === 'Enter' && open && suggestions[selected]) {
              event.preventDefault();
              navigate(`/products/${suggestions[selected].slug}`);
              finishNavigation();
            }
          }}
          placeholder="Tên sản phẩm, danh mục hoặc SKU"
          className="min-w-0 flex-1 outline-none bg-transparent text-xs sm:text-sm placeholder:text-[#666] text-ink"
        />
        {term && (
          <button type="button" aria-label="Xóa từ khóa" className="p-1.5 text-slate-500 hover:text-ink"
            onClick={() => { setTerm(''); setSelected(-1); input.current?.focus(); setOpen(true); }}>
            <X size={15} />
          </button>
        )}
        <button type="submit" className="search-submit" aria-label="Tìm kiếm" title="Tìm kiếm">
          <Search size={17} strokeWidth={2} />
        </button>
      </form>

      {open && (
        <div className="search-suggestions absolute top-full left-0 right-0 mt-2 border bg-white rounded-2xl overflow-hidden z-50 text-ink">
          {!query ? (
            <div className="p-4">
              <p className="mb-2 text-xs font-semibold text-slate-600">Từ khóa gợi ý</p>
              <div className="flex flex-wrap gap-1.5">
                {popularKeywords.map((keyword) => (
                  <button key={keyword} type="button" onClick={() => search(keyword)}
                    className="rounded-full px-3 py-1.5 text-xs font-medium transition-colors">
                    {keyword}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {suggestions.length > 0 ? (
                <ul role="listbox" id={listId} aria-label="Sản phẩm gợi ý" className="max-h-[55dvh] overflow-y-auto">
                  {suggestions.map((product, index) => (
                    <li key={product.id} role="presentation">
                      <Link to={`/products/${product.slug}`} role="option" id={`${listId}-${index}`}
                        aria-selected={selected === index} tabIndex={-1} onClick={finishNavigation}
                        className={`flex items-center gap-3 border-b border-[#eee] px-3 py-2 hover:bg-slate-50 ${selected === index ? 'bg-red-50' : ''}`}>
                        <img alt="" src={getThumbnailUrl(product.imageUrl ?? '')}
                          onError={(event) => showOriginalOrPlaceholder(event, product.imageUrl)}
                          className="h-12 w-10 shrink-0 rounded object-cover bg-slate-100" />
                        <span className="min-w-0 text-xs">
                          <span className="line-clamp-2 font-semibold">{product.name}</span>
                          {product.minPrice !== null && <span className="mt-1 block font-bold text-brand">{formatCurrency(product.minPrice)}</span>}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p role="status" className="px-3 py-3 text-xs text-slate-600">
                  {query.length < 2 ? 'Nhập thêm ký tự để xem gợi ý.'
                    : query !== debouncedTerm || (!data && !isError) ? 'Đang tìm sản phẩm…'
                      : isError ? 'Chưa tải được gợi ý.' : 'Chưa tìm thấy sản phẩm phù hợp.'}
                </p>
              )}
              <button type="button" onClick={() => search(query)}
                className="flex w-full items-center justify-between gap-2 px-3 py-3 text-left text-xs font-bold hover:bg-slate-50">
                <span className="truncate">Xem kết quả cho “{query}”</span>
                <ArrowRight size={14} className="shrink-0" />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
