import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { categoryService } from '../../services/catalog';
import {
  featuredCategoryLimit, featuredCategoryService, visibleChildCategories,
} from '../../services/featuredCategories';

export function FeaturedCategorySettings() {
  const client = useQueryClient();
  const settings = useQuery({
    queryKey: ['admin-featured-categories'],
    queryFn: featuredCategoryService.settings,
  });
  const categories = useQuery({ queryKey: ['categories'], queryFn: categoryService.list });
  const [draft, setDraft] = useState<string[] | null>(null);
  const pins = draft ?? settings.data ?? [];
  const children = visibleChildCategories(categories.data ?? []);
  const names = new Map((categories.data ?? []).map((category) => [category.id, category.name]));
  const childNames = new Map(children.map((category) =>
    [category.id, `${names.get(category.parentId!) ?? ''} / ${category.name}`]));
  const save = useMutation({
    mutationFn: featuredCategoryService.save,
    onSuccess: (_, ids) => {
      client.setQueryData(['admin-featured-categories'], ids);
      void client.invalidateQueries({ queryKey: ['featured-categories'] });
      setDraft(null);
    },
  });
  const refresh = useMutation({
    mutationFn: featuredCategoryService.refresh,
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['featured-categories'] }); },
  });

  const move = (index: number, offset: number) => {
    const reordered = [...pins];
    [reordered[index], reordered[index + offset]] = [reordered[index + offset], reordered[index]];
    setDraft(reordered);
  };

  return (
    <section className="panel mb-6" aria-labelledby="featured-category-settings">
      <h2 id="featured-category-settings" className="text-lg font-bold">Danh mục nổi bật</h2>
      <p className="mt-1 text-sm text-slate-600">
        Ghim tối đa {featuredCategoryLimit} danh mục con. Hệ thống cập nhật thứ hạng theo số lượng đã bán mỗi 12 giờ.
      </p>
      {settings.isError || categories.isError ? (
        <p className="field-error mt-3">Không tải được cấu hình danh mục nổi bật.</p>
      ) : settings.isPending || categories.isPending ? (
        <p className="mt-3 text-sm text-slate-500">Đang tải cấu hình…</p>
      ) : (
        <fieldset disabled={save.isPending || refresh.isPending} className="mt-4">
          <ol className="max-w-xl space-y-2">
            {pins.map((id, index) => (
              <li key={id} className="flex items-center justify-between gap-2 border px-3 py-2 text-sm">
                <span>{childNames.get(id) ?? 'Danh mục không còn hiển thị'}</span>
                <div className="flex shrink-0 gap-1">
                  <button type="button" aria-label={`Đưa danh mục ${index + 1} lên`}
                    disabled={index === 0} onClick={() => move(index, -1)}
                    className="p-1.5 hover:text-brand disabled:opacity-30"><ArrowUp size={16} /></button>
                  <button type="button" aria-label={`Đưa danh mục ${index + 1} xuống`}
                    disabled={index === pins.length - 1} onClick={() => move(index, 1)}
                    className="p-1.5 hover:text-brand disabled:opacity-30"><ArrowDown size={16} /></button>
                  <button type="button" aria-label={`Bỏ ghim danh mục ${index + 1}`}
                    onClick={() => setDraft(pins.filter((entry) => entry !== id))}
                    className="p-1.5 hover:text-brand"><X size={16} /></button>
                </div>
              </li>
            ))}
          </ol>
          <label className="form-label mt-3 max-w-xl">
            Ghim danh mục con
            <select className="field mt-1" value="" disabled={pins.length >= featuredCategoryLimit}
              onChange={(event) => setDraft([...pins, event.target.value])}>
              <option value="" disabled>Chọn danh mục</option>
              {children.filter((item) => !pins.includes(item.id)).map((item) =>
                <option key={item.id} value={item.id}>{childNames.get(item.id)}</option>
              )}
            </select>
          </label>
          {save.isError && <p className="field-error" role="alert">Không lưu được cấu hình danh mục nổi bật.</p>}
          {save.isSuccess && !draft && <p className="mt-2 text-sm text-emerald-700" role="status">Đã lưu danh mục nổi bật.</p>}
          {refresh.isError && <p className="field-error" role="alert">Không cập nhật được xếp hạng.</p>}
          {refresh.isSuccess && <p className="mt-2 text-sm text-emerald-700" role="status">Đã cập nhật xếp hạng.</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-primary" disabled={!draft}
              onClick={() => save.mutate(pins)}>Lưu danh mục nổi bật</button>
            <button type="button" className="btn-outline" onClick={() => refresh.mutate()}>
              {refresh.isPending ? 'Đang cập nhật…' : 'Cập nhật xếp hạng'}
            </button>
          </div>
        </fieldset>
      )}
    </section>
  );
}
