import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PageHeading } from '../../components/common';
import { messengerKey, pageFromInput, saveMessenger, useMessengerSettings } from '../../services/messenger';

export function AdminMessenger() {
  const client = useQueryClient();
  const { data, isPending, refetch } = useMessengerSettings();
  const [draft, setDraft] = useState<typeof data>();
  const save = useMutation({
    mutationFn: saveMessenger,
    onSuccess: async (_, settings) => {
      await client.cancelQueries({ queryKey: messengerKey });
      client.setQueryData(messengerKey, settings);
      setDraft(undefined);
    },
  });
  if (isPending) return <p>Đang tải cấu hình…</p>;
  if (!data) return <button type="button" onClick={() => void refetch()}>Không tải được cấu hình. Thử lại</button>;
  const settings = draft ?? data;
  const page = pageFromInput(settings.page);
  const invalid = !page && (settings.enabled || !!settings.page.trim());
  return (
    <div className="container-shell py-8">
      <PageHeading title="Facebook Messenger" eyebrow="Chăm sóc khách hàng"
        description="Kết nối khách hàng với Fanpage của cửa hàng. Trợ lý AI vẫn hoạt động độc lập." />
      <form className="panel max-w-2xl space-y-5" onSubmit={event => {
        event.preventDefault();
        if (!invalid && !save.isPending) save.mutate({ enabled: settings.enabled, page });
      }}>
        <fieldset disabled={save.isPending} className="space-y-5 min-w-0">
          <label className="flex items-center gap-3 font-semibold">
            <input type="checkbox" className="size-4 accent-brand" checked={settings.enabled}
              onChange={e => setDraft({ ...settings, enabled: e.target.checked })} />
            Bật chat qua Messenger
          </label>
          <p className="text-sm text-slate-600">Nút liên hệ sẽ xuất hiện trong khung trợ lý, trang sản phẩm và chi tiết đơn hàng.</p>
          <label className="block text-sm font-medium">
            Link Fanpage, tên người dùng hoặc ID trang
            <input className="field mt-2 w-full" placeholder="https://www.facebook.com/tenfanpage"
              value={settings.page} onChange={e => setDraft({ ...settings, page: e.target.value })} aria-invalid={invalid} />
          </label>
          {invalid && <p role="alert" className="field-error">Hãy nhập link Facebook, m.me hoặc tên Fanpage hợp lệ.</p>}
          {page && <a className="text-brand inline-block break-all underline" target="_blank" rel="noopener noreferrer"
            href={'https://m.me/' + page}>Mở thử m.me/{page} ↗</a>}
          <div><button className="btn-primary" type="submit" disabled={invalid || !draft || save.isPending}>
            {save.isPending ? 'Đang lưu…' : 'Lưu cấu hình'}
          </button></div>
        </fieldset>
        {save.isError && <p role="alert" className="field-error">{save.error.message}</p>}
        {save.isSuccess && !draft && <p role="status">Đã lưu cấu hình Messenger.</p>}
      </form>
    </div>
  );
}
