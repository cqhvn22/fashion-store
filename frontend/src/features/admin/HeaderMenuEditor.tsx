import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { categoryService } from '../../services/catalog';
import type { Category } from '../../types/models';
import { automaticMenu, headerMenu, visibleCategories } from '../../utils/headerMenu';

export function HeaderMenuEditor({ categories, onClose, onSaved }: {
  categories: Category[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const client = useQueryClient();
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<string[] | null>(() =>
    categories.some(item => item.menuPosition != null) ? headerMenu(categories).map(item => item.id) : null);
  const visible = visibleCategories(categories);
  const byId = new Map(visible.map(item => [item.id, item]));
  const selected = draft === null ? automaticMenu(visible) : draft.flatMap(id => byId.get(id) ?? []);
  const ids = selected.map(item => item.id);
  const choices = visible.filter(item => (item.name + ' ' + item.slug).toLowerCase().includes(search.trim().toLowerCase()));
  const toggle = (id: string) => setDraft(ids.includes(id) ? ids.filter(key => key !== id) : [...ids, id]);
  const move = (index: number, step: number) => {
    const next = [...ids];
    next.splice(index + step, 0, ...next.splice(index, 1));
    setDraft(next);
  };
  const save = useMutation({
    mutationFn: () => categoryService.saveMenu(draft),
    onSuccess: async () => {
      await Promise.all(['categories', 'admin-categories'].map(key => client.invalidateQueries({ queryKey: [key] })));
      onSaved();
    },
  });

  return <>
    <h2 className="pr-8 text-xl font-bold">Menu đầu trang</h2>
    <p className="mt-1 text-sm text-slate-600">Chọn danh mục trên thanh điều hướng. Bỏ chọn chỉ ẩn liên kết trên menu.</p>
    <fieldset disabled={save.isPending} className="mt-5 min-w-0">
      <div className="grid gap-5 md:grid-cols-2">
        <section className="min-w-0">
          <h3 className="mb-3 font-semibold">Danh mục đang hoạt động</h3>
          <input className="w-full border border-slate-300 px-3 py-2 text-sm" type="search"
            aria-label="Tìm danh mục" placeholder="Tìm danh mục..." value={search} onChange={e => setSearch(e.target.value)} />
          <div className="mt-2 max-h-52 overflow-y-auto divide-y divide-slate-100 md:max-h-72">
            {choices.map(item => (
              <label key={item.id} className="flex cursor-pointer items-center gap-3 px-2 py-2 text-sm hover:bg-slate-50">
                <input type="checkbox" className="h-4 w-4 shrink-0 accent-brand" checked={ids.includes(item.id)}
                  aria-label={item.name} onChange={() => toggle(item.id)} />
                <span className="[overflow-wrap:anywhere]">
                  {item.parentId && <span className="text-slate-500">{byId.get(item.parentId)?.name} / </span>}
                  {item.name}
                </span>
              </label>
            ))}
            {!choices.length && <p className="p-3 text-sm text-slate-500">Không có danh mục phù hợp.</p>}
          </div>
        </section>
        <section className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Thứ tự hiển thị ({ids.length})</h3>
            <button type="button" className="text-sm text-brand underline disabled:text-slate-500 disabled:no-underline"
              disabled={draft === null} onClick={() => setDraft(null)}>
              {draft === null ? 'Đang dùng mặc định' : 'Khôi phục mặc định'}
            </button>
          </div>
          <ol className="max-h-72 divide-y overflow-y-auto border border-slate-200">
            {selected.map((item, index) => (
              <li key={item.id} className="flex items-center gap-1 px-2 py-1 text-sm">
                <span className="w-6 shrink-0 text-center text-slate-500">{index + 1}</span>
                <span className="flex-1 font-medium [overflow-wrap:anywhere]">{item.name}</span>
                <button type="button" className="p-2 hover:bg-slate-100 disabled:opacity-25"
                  aria-label={`Đưa ${item.name} lên`} disabled={!index} onClick={() => move(index, -1)}><ArrowUp size={16} /></button>
                <button type="button" className="p-2 hover:bg-slate-100 disabled:opacity-25"
                  aria-label={`Đưa ${item.name} xuống`} disabled={index === ids.length - 1} onClick={() => move(index, 1)}><ArrowDown size={16} /></button>
                <button type="button" className="p-2 text-brand hover:bg-red-50"
                  aria-label={`Bỏ ${item.name} khỏi menu`} onClick={() => toggle(item.id)}><X size={16} /></button>
              </li>
            ))}
            <li className="bg-slate-50 px-3 py-2 text-sm text-slate-600">Tất cả sản phẩm · Cố định</li>
          </ol>
          <p className="mt-3 text-xs leading-5 text-slate-600">
            {draft === null ? 'Mặc định tự hiển thị các danh mục cha đang hoạt động.' : 'Khi tự chọn, danh mục mới chỉ xuất hiện nếu bạn thêm vào menu.'}
            {ids.length > 5 && ' Trên máy tính, từ mục thứ 6 sẽ nằm trong “Thêm”.'}
          </p>
        </section>
      </div>
      {save.error && <p role="alert" className="mt-3 text-sm text-brand">{save.error.message}</p>}
      <div className="mt-5 flex justify-end gap-3 border-t pt-4">
        <button type="button" className="btn-outline" onClick={onClose}>Hủy</button>
        <button type="button" className="btn-primary" onClick={() => save.mutate()}>
          {save.isPending ? 'Đang lưu…' : 'Lưu menu'}
        </button>
      </div>
    </fieldset>
  </>;
}
