import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { httpClient } from '../../services/httpClient';

type Provider = 'openrouter' | 'gemini';
interface Choice { provider: Provider; model: string; allowFallback: boolean }
interface Settings extends Choice {
  configured: Record<Provider, boolean>;
  defaults: Record<Provider, string>;
}
const names = { openrouter: 'OpenRouter', gemini: 'Gemini' };
const url = '/admin/ai/chat-settings';
const queryKey = ['admin-chat-settings'];

export function ChatModelSettings() {
  const client = useQueryClient();
  const [draft, setDraft] = useState<Choice>();
  const { data, isError } = useQuery({ queryKey, queryFn: async () =>
    (await httpClient.get<{ data: Settings }>(url)).data.data });
  const save = useMutation({
    mutationFn: async (value: Choice) => (await httpClient.put<{ data: Settings }>(url, value)).data.data,
    onSuccess: saved => { client.setQueryData(queryKey, saved); setDraft(undefined); },
  });
  if (isError) return <p className="mb-4 text-red-700">Không tải được cấu hình mô hình trả lời.</p>;
  if (!data) return <p className="mb-4">Đang tải cấu hình trợ lý…</p>;
  const { provider, model, allowFallback } = draft ?? data;
  const other = provider === 'gemini' ? 'openrouter' : 'gemini';
  const ready = data.configured[provider];
  const change = (next: Choice) => { save.reset(); setDraft(next); };
  return <section aria-label="Mô hình trả lời" className="panel mb-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-bold">Mô hình trả lời</h2>
      <span className="text-sm text-slate-600 break-all">Đang dùng · {names[data.provider] ?? data.provider} / {data.model}</span>
    </div>
    <fieldset disabled={save.isPending} className="mt-4 grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
      <label className="text-sm font-medium">Nhà cung cấp
        <select className="field mt-1 w-full" value={provider} onChange={event => {
          const next = event.target.value as Provider;
          change({ provider: next, model: data.defaults[next], allowFallback: false });
        }}>
          {!names[provider] && <option disabled value={provider}>{provider}</option>}
          <option value="openrouter">OpenRouter</option>
          <option value="gemini">Gemini</option>
        </select>
      </label>
      <label className="text-sm font-medium">Mã mô hình
        <input className="field mt-1 w-full" maxLength={150} list="chat-models" value={model}
          onChange={event => change({ provider, model: event.target.value, allowFallback })} />
        <datalist id="chat-models">
          <option value={data.defaults[provider]} />
          {provider === 'gemini'
            ? <><option value="gemini-flash-latest" /><option value="gemini-flash-lite-latest" /></>
            : <><option value="nvidia/nemotron-3.5-super-vl:free" /><option value="google/gemma-4-26b-a4b-it:free" /></>}
        </datalist>
      </label>
      <button className="btn-primary" disabled={!ready || !draft || !model.trim()}
        onClick={() => save.mutate({ provider, model: model.trim(), allowFallback })}>
        {save.isPending ? 'Đang lưu…' : 'Lưu cấu hình'}
      </button>
      <label className="flex items-start gap-2 text-sm sm:col-span-3">
        <input type="checkbox" className="mt-1 accent-brand" disabled={!data.configured[other] || !ready}
          checked={allowFallback} onChange={e => change({ provider, model, allowFallback: e.target.checked })} />
        <span>Nếu mô hình chính gặp lỗi, cho phép gửi yêu cầu sang {names[other]} ({data.defaults[other]}), kể cả ảnh đính kèm.</span>
      </label>
    </fieldset>
    <p className="mt-2 text-sm text-slate-600">
      {model === 'openrouter/free' && 'Chế độ miễn phí có thể đổi mô hình sau mỗi lượt. '}
      Chọn mô hình hỗ trợ hình ảnh để tư vấn theo ảnh. Kiểm tra mã và chi phí với nhà cung cấp trước khi lưu.
      Thay đổi áp dụng từ tin nhắn tiếp theo, không đổi mô hình tạo vector của Ollama.
    </p>
    {!ready && <p className="mt-2 text-amber-800">Chưa cấu hình khóa API tương ứng trên máy chủ.</p>}
    {save.isSuccess && <p role="status" className="mt-2 text-emerald-700">Đã lưu mô hình trả lời.</p>}
    {save.error && <p role="alert" className="mt-2 text-red-700">{save.error.message}</p>}
  </section>;
}
