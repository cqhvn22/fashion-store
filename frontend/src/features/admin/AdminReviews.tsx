import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminPager } from './AdminPager';
import { ChevronDown, Star } from 'lucide-react';
import { reviewService } from '../../services/reviews';
import { reviewImageUrl } from '../../components/ReviewEditor';
import type { ProductReview } from '../../types/models';

export function AdminReviews() {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ProductReview | null>(null);
  const [reply, setReply] = useState('');
  const client = useQueryClient();
  const [expanded, setExpanded] = useState('');
  const [detailPage, setDetailPage] = useState(1);
  const groups = useQuery({
    queryKey: ['admin-reviews', 'products', page],
    queryFn: ({ signal }) => reviewService.adminProducts(page, signal),
  });
  const detail = useQuery({
    queryKey: ['admin-reviews', 'detail', expanded, detailPage],
    queryFn: ({ signal }) => reviewService.adminList(expanded, detailPage, signal),
    enabled: !!expanded,
  });
  const visibility = useMutation({
    mutationFn: (review: ProductReview) => reviewService.setVisibility(review.id, review.status === 'HIDDEN'),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['admin-reviews'] }); void client.invalidateQueries({ queryKey: ['reviews'] }); void client.invalidateQueries({ queryKey: ['products'] }); },
  });
  const respond = useMutation({
    mutationFn: () => reviewService.reply(selected!.id, reply.trim()),
    onSuccess: () => { setSelected(null); void client.invalidateQueries({ queryKey: ['admin-reviews'] }); void client.invalidateQueries({ queryKey: ['reviews'] }); },
  });
  return <div className="p-5 lg:p-8">
    <div className="mb-6"><p className="text-xs text-brand font-bold uppercase tracking-wider">Phản hồi khách hàng</p><h1 className="text-3xl font-black uppercase">Đánh giá sản phẩm</h1><p className="text-sm text-slate-500 mt-2">Xem nhận xét đã mua hàng, phản hồi hoặc ẩn nội dung không phù hợp.</p></div>
    {groups.isPending ? <p>Đang tải sản phẩm…</p> : groups.error ? <p role="alert">{groups.error.message}</p>
      : !groups.data.content.length ? <p className="panel">Chưa có đánh giá nào.</p>
      : <div className="border bg-white divide-y">
      {groups.data.content.map(product => <section key={product.productId}>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <button type="button" className="flex flex-1 items-center gap-3 text-left min-w-48 py-1"
            aria-expanded={expanded === product.productId}
            onClick={() => { setExpanded(expanded === product.productId ? '' : product.productId); setDetailPage(1); }}>
            <ChevronDown size={17} className={expanded === product.productId ? 'rotate-180' : ''} />
            <span className="font-semibold">{product.productName}</span>
            <span className="ml-auto whitespace-nowrap rounded-full bg-slate-100 px-3 py-1 text-xs">
              {product.reviewCount} đánh giá
            </span>
          </button>
          <Link className="px-3 py-2 text-xs font-semibold text-brand hover:underline"
            to={`/products/${product.slug || product.productId}`} target="_blank" rel="noopener">Xem trang sản phẩm ↗</Link>
        </div>
        {expanded === product.productId && <div className="border-t bg-slate-50 px-3">
        {detail.isPending ? <p className="p-4">Đang tải đánh giá…</p> : detail.error
          ? <p role="alert" className="p-4">{detail.error.message}</p>
          : detail.data.content.map((review) => <article key={review.id} className="border-b p-5 last:border-b-0">
        <div className="flex flex-wrap justify-between gap-3"><p className="text-xs text-slate-500 mt-1">{review.reviewerName} · {review.color} / {review.size} · {new Date(review.createdAt).toLocaleDateString('vi-VN')}</p><span className={review.status === 'HIDDEN' ? 'text-slate-500 text-xs' : 'text-emerald-700 text-xs'}>{review.status === 'HIDDEN' ? 'Đã ẩn' : 'Đang hiển thị'}</span></div>
        <div className="flex gap-0.5 mt-3">{[1, 2, 3, 4, 5].map((star) => <Star key={star} size={15} className={star <= review.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'} />)}</div>
        <p className="text-sm whitespace-pre-wrap mt-3">{review.content}</p>
        {!!review.images?.length && <div className="flex flex-wrap gap-2 mt-3">{review.images.map((url) => <img key={url} src={reviewImageUrl(url)} alt="Ảnh đánh giá" className="w-16 h-16 object-cover border" />)}</div>}
        {review.sellerReply && <p className="text-sm bg-slate-50 p-3 mt-3"><strong>Phản hồi:</strong> {review.sellerReply}</p>}
        <div className="flex gap-2 mt-4"><button type="button" className="btn-outline text-xs" disabled={visibility.isPending} onClick={() => visibility.mutate(review)}>{review.status === 'HIDDEN' ? 'Hiển thị lại' : 'Ẩn đánh giá'}</button><button type="button" className="btn-outline text-xs" onClick={() => { setSelected(review); setReply(review.sellerReply ?? ''); }}>Phản hồi</button></div>
      </article>)}
        {detail.data && detail.data.totalPages > 1 && <div className="pb-4">
          <AdminPager data={detail.data} label="đánh giá" onPage={setDetailPage} />
        </div>}
        </div>}
      </section>)}
    </div>}
    {visibility.error && <p role="alert" className="field-error mt-3">{visibility.error.message}</p>}
    <AdminPager data={groups.data} label="sản phẩm" onPage={next => { setPage(next); setExpanded(''); }} />
    {selected && <div className="fixed inset-0 z-[100] bg-black/60 grid place-items-center p-3" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}><section role="dialog" aria-modal="true" aria-label="Phản hồi đánh giá" className="bg-white w-full max-w-lg p-6"><h2 className="text-xl font-bold mb-4">Phản hồi đánh giá</h2><p className="text-sm text-slate-600 mb-4">{selected.content}</p><textarea value={reply} onChange={(event) => setReply(event.target.value)} maxLength={1000} rows={5} className="field w-full" placeholder="Viết phản hồi cho khách hàng..." /><p className="text-xs text-slate-500 text-right">{reply.trim().length}/1000</p>{respond.error && <p role="alert" className="field-error mt-2">{respond.error.message}</p>}<div className="flex justify-end gap-2 mt-5"><button type="button" className="btn-outline" onClick={() => setSelected(null)}>Đóng</button><button type="button" className="btn-primary" disabled={respond.isPending || reply.trim().length < 2} onClick={() => respond.mutate()}>Gửi phản hồi</button></div></section></div>}
  </div>;
}
