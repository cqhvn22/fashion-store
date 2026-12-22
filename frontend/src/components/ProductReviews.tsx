import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { reviewService } from '../services/reviews';
import { reviewImageUrl } from './ReviewEditor';

export function StarRating({ value, size = 16 }: { value: number; size?: number }) {
  const clamped = Math.max(0, Math.min(5, Number.isFinite(value) ? value : 0));
  const percent = (clamped / 5) * 100;
  return (
    <span
      className="relative inline-flex items-center leading-none shrink-0 align-middle"
      aria-label={`${clamped.toFixed(1)} trên 5 sao`}
    >
      <span className="inline-flex items-center gap-0.5 text-[#e5e5e5]">
        {[1, 2, 3, 4, 5].map((index) => (
          <Star
            key={index}
            size={size}
            className="fill-[#e5e5e5] text-[#e5e5e5] shrink-0"
            strokeWidth={1.2}
          />
        ))}
      </span>
      {percent > 0 && (
        <span
          className="absolute inset-y-0 left-0 inline-flex items-center gap-0.5 overflow-hidden whitespace-nowrap"
          style={{ width: `${percent}%` }}
        >
          {[1, 2, 3, 4, 5].map((index) => (
            <Star
              key={index}
              size={size}
              className="fill-[#f59e0b] text-[#f59e0b] shrink-0"
              strokeWidth={1.2}
            />
          ))}
        </span>
      )}
    </span>
  );
}

export function ProductReviews({ productId }: { productId: string }) {
  const [rating, setRating] = useState<number | undefined>();
  const [withImages, setWithImages] = useState(false);
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useQuery({
    queryKey: ['reviews', productId, page, rating, withImages],
    queryFn: () => reviewService.product(productId, page, rating, withImages),
  });
  const counts = data?.starCounts ?? {};
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const average = total
    ? Object.entries(counts).reduce((sum, [star, count]) => sum + Number(star) * count, 0) / total
    : 0;

  const chipClass = (active: boolean) =>
    `px-3.5 py-2 text-xs sm:text-sm font-medium border rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
      active
        ? 'border-brand text-brand bg-[#fff5f5] font-semibold'
        : 'border-[#ddd] text-ink bg-white hover:border-brand/60 hover:text-brand'
    }`;

  return (
    <section id="reviews" className="mt-16 border-t border-[#e5e5e5] pt-10">
      <h2 className="text-xl font-bold uppercase tracking-wide">Đánh giá sản phẩm</h2>

      {/* Shopee-style summary + filter box */}
      <div className="mt-5 mb-6 p-5 sm:p-6 bg-[#fffbf8] border border-[#f5e6dc] rounded-sm flex flex-col md:flex-row md:items-center gap-6">
        <div className="flex flex-col items-center md:items-start shrink-0 min-w-[140px]">
          <div className="flex items-baseline gap-1 text-brand leading-none">
            <strong className="text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums">
              {average.toFixed(1)}
            </strong>
            <span className="text-base font-medium text-brand/80">trên 5</span>
          </div>
          <div className="mt-2">
            <StarRating value={average} size={20} />
          </div>
          <span className="text-xs text-slate-500 mt-1.5">
            {total} đánh giá từ khách đã mua
          </span>
        </div>

        <div className="flex flex-wrap gap-2 flex-1">
          <button
            type="button"
            className={chipClass(rating === undefined && !withImages)}
            onClick={() => {
              setRating(undefined);
              setWithImages(false);
              setPage(1);
            }}
          >
            Tất cả ({total})
          </button>
          {[5, 4, 3, 2, 1].map((star) => (
            <button
              key={star}
              type="button"
              className={chipClass(rating === star)}
              onClick={() => {
                setRating(star);
                setPage(1);
              }}
            >
              {star} sao ({counts[String(star)] ?? 0})
            </button>
          ))}
          <button
            type="button"
            className={chipClass(withImages)}
            onClick={() => {
              setWithImages((v) => !v);
              setPage(1);
            }}
          >
            Có hình ảnh
          </button>
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-slate-500">Đang tải đánh giá...</p>
      ) : error ? (
        <p role="alert" className="text-sm text-brand">
          {error.message}
        </p>
      ) : !data?.content.length ? (
        <p className="text-sm text-slate-500 py-8 border-t">Chưa có đánh giá phù hợp.</p>
      ) : (
        <div className="divide-y border-t">
          {data.content.map((review) => (
            <article key={review.id} className="py-6">
              <div className="flex items-center gap-2">
                <strong className="text-sm">{review.reviewerName}</strong>
                <span className="text-xs text-emerald-700 bg-emerald-50 px-2 py-0.5">
                  Đã mua hàng
                </span>
              </div>
              <div className="mt-1.5">
                <StarRating value={review.rating} size={15} />
              </div>
              <p className="text-xs text-slate-500 mt-1.5">
                {review.color} / {review.size} ·{' '}
                {new Date(review.createdAt).toLocaleDateString('vi-VN')}
              </p>
              <p className="text-sm mt-3 whitespace-pre-wrap leading-relaxed">{review.content}</p>
              {!!review.images?.length && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {review.images.map((url) => (
                    <a
                      href={reviewImageUrl(url)}
                      target="_blank"
                      rel="noreferrer"
                      key={url}
                    >
                      <img
                        src={reviewImageUrl(url)}
                        alt="Ảnh từ khách mua hàng"
                        className="w-24 h-24 object-cover border rounded-sm hover:opacity-90 transition-opacity"
                      />
                    </a>
                  ))}
                </div>
              )}
              {review.sellerReply && (
                <div className="bg-[#fafafa] border-l-2 border-brand/50 p-4 mt-4 text-sm">
                  <strong>Phản hồi từ cửa hàng</strong>
                  <p className="mt-1 text-slate-700">{review.sellerReply}</p>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-center gap-4 mt-6">
          <button
            type="button"
            className="btn-outline"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Trước
          </button>
          <span className="text-sm">
            {page} / {data.totalPages}
          </span>
          <button
            type="button"
            className="btn-outline"
            disabled={data.last}
            onClick={() => setPage(page + 1)}
          >
            Sau
          </button>
        </div>
      )}
    </section>
  );
}
