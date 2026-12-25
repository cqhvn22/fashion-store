import { useEffect, useState } from 'react';
import type { PageResponse } from '../../types/models';
import { getPaginationItems } from '../../utils/pagination';

export function useAdminSearch() {
  const [input, setInput] = useState('');
  const [q, setQuery] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => {
    if (input.trim() === q) return;
    const timer = window.setTimeout(() => {
      setQuery(input.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [input, q]);
  return { input, setInput, q, page, setPage };
}

export function AdminPager({ data, label, onPage }: {
  data?: PageResponse<unknown>;
  label: string;
  onPage: (page: number) => void;
}) {
  if (!data) return null;
  const { page, totalPages, totalElements, size } = data;
  const first = (page - 1) * size + 1;
  return <nav aria-label={`Phân trang ${label}`} className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
    <span className="text-slate-600" aria-live="polite">
      {totalPages > 1 && first <= totalElements && `${first}–${Math.min(page * size, totalElements)} / `}
      {totalElements} {label}
    </span>
    {(totalPages > 1 || page > 1) && <div className="flex flex-wrap items-center gap-1">
      <button type="button" className="p-2 disabled:opacity-40" disabled={page <= 1}
        onClick={() => onPage(Math.max(1, Math.min(totalPages, page - 1)))}>Trước</button>
      {getPaginationItems(page, totalPages).map((item, index) => item === '...'
        ? <span key={'gap' + index} className="px-1">…</span>
        : <button type="button" key={item} aria-current={item === page ? 'page' : undefined}
            className={`h-9 min-w-9 border px-2 ${item === page ? 'bg-ink border-ink text-white' : 'hover:border-ink'}`}
            onClick={() => onPage(item)}>{item}</button>)}
      <button type="button" className="p-2 disabled:opacity-40" disabled={page >= totalPages}
        onClick={() => onPage(page + 1)}>Sau</button>
    </div>}
  </nav>;
}
