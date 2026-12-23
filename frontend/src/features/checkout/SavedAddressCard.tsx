import { Check, MapPin, Pencil, Plus, X } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { Address } from '../../types/models';
import { readLocal } from '../../services/storage';
import { checkoutSchema, DeliveryFields, type AddressType, type CheckoutValues } from './DeliveryFields';

export const typeKey = (userId: string, id: string) => `fashionhub_address_type_${userId}_${id}`;
export type AddressModal = { view: 'list' } | { view: 'form'; address?: Address; fromList?: boolean };

function AddressText({ address, userId }: { address: Address; userId: string }) {
  const type = address.id ? readLocal<AddressType | null>(typeKey(userId, address.id), null) : null;
  return (
    <span className="address-text">
      <span className="recipient-line">
        <strong>{address.recipientName}</strong>
        <span className="recipient-phone"><span aria-hidden="true">|</span>{address.phone}</span>
        {address.isDefault && <span className="address-tag">Mặc định</span>}
        {!address.id && <span className="address-kind">Chỉ đơn này</span>}
        {type && <span className="address-kind">{type}</span>}
      </span>
      <span>{[address.detail, address.ward, address.province].join(', ')}</span>
    </span>
  );
}

type CardProps = {
  address: Address;
  userId: string;
  open: (modal: AddressModal) => void;
};

export function SavedAddressCard({ address, userId, open }: CardProps) {
  return (
    <div className="delivery-book">
      <div className="delivery-summary">
        <MapPin size={19} strokeWidth={1.5} className="text-brand" aria-hidden="true" />
        <AddressText address={address} userId={userId} />
        <button type="button" className="address-edit" aria-haspopup="dialog"
          onClick={() => open({ view: 'form', address })}><Pencil size={14} /> Sửa</button>
      </div>
      <div className="delivery-links">
        <button type="button" aria-haspopup="dialog" onClick={() => open({ view: 'list' })}>Thay đổi</button>
        <button type="button" aria-haspopup="dialog" onClick={() => open({ view: 'form' })}>
          <Plus size={16} /> Thêm địa chỉ mới
        </button>
      </div>
    </div>
  );
}

type DialogProps = {
  modal: AddressModal;
  open: CardProps['open'];
  close: () => void;
  userId: string;
  addresses: Address[];
  selectedId: string;
  initial: Address;
  addressType: AddressType;
  onSelect: (item: Address) => void;
  onApply: (item: Address, type: AddressType, remember: boolean) => Promise<void>;
};

export function AddressDialog({ modal, open, close, userId, addresses, selectedId, initial,
  addressType, onSelect, onApply }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const editing = modal.view === 'form' ? modal.address : undefined;
  const [kind, setKind] = useState<AddressType>(() => editing?.id
    ? readLocal<AddressType>(typeKey(userId, editing.id), 'Nhà riêng')
    : editing ? addressType : 'Nhà riêng');
  const [remember, setRemember] = useState(!editing || !!editing.id);
  const [makeDefault, setMakeDefault] = useState(!!editing?.isDefault || !addresses.length);
  const [error, setError] = useState('');
  const form = useForm<CheckoutValues>({ resolver: zodResolver(checkoutSchema), defaultValues: editing ?? initial });
  const busy = form.formState.isSubmitting;
  const back = () => modal.view === 'form' && modal.fromList ? open({ view: 'list' }) : close();

  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  return (
    <dialog ref={dialog} className="address-dialog" aria-labelledby="address-title"
      onCancel={event => { event.preventDefault(); if (!busy) close(); }}
      onClick={event => { if (!busy && event.target === event.currentTarget) close(); }}>
      <div className="address-dialog-head">
        <h2 id="address-title">{modal.view === 'list' ? 'Chọn địa chỉ nhận hàng' :
          editing ? 'Sửa địa chỉ' : 'Thêm địa chỉ mới'}</h2>
        <button type="button" aria-label="Đóng" onClick={close} disabled={busy}><X size={21} /></button>
      </div>
      {modal.view === 'list' ? (
        <>
          <div className="address-dialog-body delivery-options">
            {addresses.map(item => (
              <div key={item.id} className="address-option" data-selected={item.id === selectedId}>
                <button type="button" aria-pressed={item.id === selectedId} onClick={() => onSelect(item)}>
                  <span className="address-check">{item.id === selectedId && <Check size={13} strokeWidth={3} />}</span>
                  <AddressText address={item} userId={userId} />
                </button>
                <button type="button" className="address-edit" aria-label={`Sửa địa chỉ của ${item.recipientName}`}
                  onClick={() => open({ view: 'form', address: item, fromList: true })}><Pencil size={14} /> Sửa</button>
              </div>
            ))}
          </div>
          <div className="address-dialog-footer">
            <button type="button" className="btn-primary w-full" onClick={() => open({ view: 'form', fromList: true })}>
              <Plus size={17} /> Thêm địa chỉ mới
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={form.handleSubmit(async values => {
          setError('');
          try {
            const { recipientName, phone, province, ward, detail } = values;
            await onApply({ id: editing?.id, recipientName, phone, province, ward, detail,
              isDefault: remember && makeDefault }, kind, remember);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Chưa lưu được địa chỉ. Vui lòng thử lại.');
          }
        })}>
          <div className="address-dialog-body">
            <fieldset disabled={busy} className="min-w-0">
              <DeliveryFields form={form} addressType={kind} setAddressType={setKind} />
              {!editing?.id && (
                <label className="address-preference">
                  <input type="checkbox" className="accent-brand" checked={remember}
                    onChange={event => setRemember(event.target.checked)} /> Lưu vào sổ địa chỉ
                </label>
              )}
              {remember && !editing?.isDefault && addresses.length > 0 && (
                <label className="address-preference">
                  <input type="checkbox" className="accent-brand" checked={makeDefault}
                    onChange={event => setMakeDefault(event.target.checked)} /> Đặt làm địa chỉ mặc định
                </label>
              )}
            </fieldset>
          </div>
          <div className="address-dialog-footer">
            {error && <p className="field-error w-full" role="alert">{error}</p>}
            <button type="button" className="address-cancel" onClick={back} disabled={busy}>
              {modal.fromList ? 'Quay lại' : 'Hủy'}
            </button>
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? 'Đang lưu…' : !remember ? 'Dùng cho đơn này' : editing?.id ? 'Cập nhật và dùng' : 'Lưu và dùng'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
