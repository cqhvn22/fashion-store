import { Building2, House } from 'lucide-react';
import type { UseFormReturn } from 'react-hook-form';
import { z } from 'zod';
import { isValidDivision } from '../../components/ProvinceWardFields';
import { DeliveryDivisions as ProvinceWardFields } from './DeliveryDivisions';

export const checkoutSchema = z.object({
  recipientName: z.string().trim().min(2, 'Vui lòng nhập họ tên').max(150, 'Họ tên tối đa 150 ký tự'),
  phone: z.string().regex(/^0\d{9}$/, 'Số điện thoại phải có 10 chữ số'),
  province: z.string().min(2, 'Chọn tỉnh/thành phố'),
  ward: z.string().min(2, 'Chọn phường/xã'),
  detail: z.string().trim().min(5, 'Nhập địa chỉ chi tiết').max(300, 'Địa chỉ tối đa 300 ký tự'),
  note: z.string().max(1000, 'Ghi chú tối đa 1000 ký tự').optional(),
}).refine((value) => isValidDivision(value.province, value.ward), {
  path: ['ward'], message: 'Chọn phường/xã thuộc tỉnh/thành phố đã chọn',
});

export type CheckoutValues = z.infer<typeof checkoutSchema>;
export type AddressType = 'Nhà riêng' | 'Văn phòng';

export function DeliveryFields({ form, addressType, setAddressType }: {
  form: UseFormReturn<CheckoutValues>;
  addressType: AddressType;
  setAddressType: (type: AddressType) => void;
}) {
  const { register, watch, setValue, formState: { errors } } = form;
  return <>
    <div className="delivery-grid">
      {([
        ['recipientName', 'Họ tên người nhận'],
        ['phone', 'Số điện thoại'],
      ] as const).map(([name, label]) => (
        <label key={name} className="delivery-field">
          <span>{label} <span aria-hidden="true">*</span></span>
          <input className="field" type={name === 'phone' ? 'tel' : 'text'}
            autoComplete={name === 'phone' ? 'tel' : 'name'} aria-required="true"
            aria-invalid={!!errors[name]} {...register(name)} />
          {errors[name] && <span className="field-error">{errors[name]?.message}</span>}
        </label>
      ))}
      <ProvinceWardFields province={watch('province')} ward={watch('ward')}
        onProvinceChange={(province) => {
          setValue('province', province, { shouldValidate: Boolean(province) });
          setValue('ward', '');
        }}
        onWardChange={(ward) => {
          setValue('ward', ward, { shouldValidate: Boolean(ward) });
        }}
        provinceError={errors.province?.message} wardError={errors.ward?.message} />
      <label className="delivery-field col-span-full">
        <span>Địa chỉ chi tiết <span aria-hidden="true">*</span></span>
        <input className="field" autoComplete="address-line1" placeholder="Số nhà, tên đường, tòa nhà…"
          aria-required="true" aria-invalid={!!errors.detail} {...register('detail')} />
        {errors.detail && <span className="field-error">{errors.detail.message}</span>}
      </label>
    </div>
    <div className="address-types" role="group" aria-label="Loại địa chỉ">
      <span>Loại địa chỉ</span>
      {(['Nhà riêng', 'Văn phòng'] as const).map(type => (
        <button type="button" key={type} aria-pressed={addressType === type} onClick={() => setAddressType(type)}>
          {type === 'Nhà riêng' ? <House size={15} strokeWidth={1.5} /> : <Building2 size={15} strokeWidth={1.5} />}
          {type}
        </button>
      ))}
    </div>
  </>;
}
