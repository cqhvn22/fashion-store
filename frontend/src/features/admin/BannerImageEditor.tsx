import { createUuid } from '../../services/storage';
import { useEffect, useId, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, Crop, Eraser, Eye, EyeOff, ImagePlus, Move, Redo2, Trash2, Type, Undo2, X } from 'lucide-react';
import { uploadImage } from '../../services/media';
import type { BannerDesign, BannerImageLayer, BannerLayer, BannerPoint, BannerRect } from '../../types/bannerDesign';
import { bannerFonts, bannerFrame, createImageLayer, cropFromPoints, drawBanner, exportBanner, loadBannerImage } from './bannerCanvas';

type Tool = 'move' | 'crop' | 'erase';
type Drag = { start: BannerPoint; original: BannerDesign; draft: BannerDesign; layer?: BannerLayer };
const emptyDesign: BannerDesign = { version: 1, crop: bannerFrame, layers: [] };
const maxLayers = 12;

export function BannerImageEditor({ imageUrl, initialDesign, onApply, onClose }: {
  imageUrl: string;
  initialDesign?: BannerDesign | null;
  onApply: (url: string, design: BannerDesign) => void;
  onClose: () => void;
}) {
  const [history, setHistory] = useState(() => ({ past: [] as BannerDesign[], design: initialDesign ?? emptyDesign, future: [] as BannerDesign[] }));
  const [preview, setPreview] = useState<BannerDesign>();
  const [selection, setSelection] = useState(initialDesign?.layers.at(-1)?.id);
  const [tool, setTool] = useState<Tool>('move');
  const [brush, setBrush] = useState(28);
  const [zoom, setZoom] = useState(100);
  const [cropBox, setCropBox] = useState<BannerRect>();
  const [busy, setBusy] = useState(Boolean(imageUrl || initialDesign));
  const [applying, setApplying] = useState(false);
  const [message, setMessage] = useState('');
  const [, redraw] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const camera = useRef<HTMLCanvasElement>(null);
  const scratch = useRef<HTMLCanvasElement | undefined>(undefined);
  const images = useRef(new Map<string, HTMLImageElement>());
  const uploads = useRef(new Map<string, { file: File; remote?: string }>());
  const drag = useRef<Drag | undefined>(undefined);
  const titleId = useId();
  const design = preview ?? history.design;
  const selected = design.layers.find((layer) => layer.id === selection) ?? design.layers.at(-1);
  const index = selected ? design.layers.indexOf(selected) : -1;

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    let active = true;
    const layers = initialDesign?.layers.filter((layer): layer is BannerImageLayer => layer.kind === 'image') ?? [];
    const sources = initialDesign ? [...new Set(layers.map((layer) => layer.source))] : imageUrl ? [imageUrl] : [];
    void Promise.allSettled(sources.map(async (source) => {
      const image = await loadBannerImage(source);
      if (active) images.current.set(source, image);
    })).then((results) => {
      if (!active) return;
      if (!initialDesign && imageUrl && images.current.has(imageUrl)) {
        const layer = createImageLayer(imageUrl, 'Ảnh banner ban đầu', images.current.get(imageUrl)!, bannerFrame, true);
        setHistory({ past: [], design: { ...emptyDesign, layers: [layer] }, future: [] });
        setSelection(layer.id);
      }
      if (results.some((result) => result.status === 'rejected')) {
        setMessage('Có lớp ảnh không mở được. Hãy tải ảnh thay thế và bỏ hoặc ẩn lớp bị lỗi.');
      }
      redraw((value) => value + 1);
      setBusy(false);
    });
    return () => { active = false; };
  }, [initialDesign, imageUrl]);

  useEffect(() => {
    const pending = uploads.current;
    return () => {
      for (const url of pending.keys()) URL.revokeObjectURL(url);
    };
  }, []);

  useEffect(() => {
    scratch.current ??= document.createElement('canvas');
    drawBanner(camera.current!, design, images.current, scratch.current);
  });

  function commit(next: BannerDesign) {
    setHistory((current) => ({
      design: next, past: [...current.past.slice(-39), current.design], future: [],
    }));
  }

  function step(direction: 'undo' | 'redo') {
    setHistory(({ past, design: current, future }) => {
      if (direction === 'undo' && past.length) {
        return { past: past.slice(0, -1), design: past.at(-1)!, future: [current, ...future] };
      }
      if (direction === 'redo' && future.length) {
        return { past: [...past, current], design: future[0], future: future.slice(1) };
      }
      return { past, design: current, future };
    });
  }

  const replace = (layer: BannerLayer) =>
    commit({ ...design, layers: design.layers.map((item) => item.id === layer.id ? layer : item) });

  function reorder(offset: number) {
    const layers = [...design.layers];
    const target = index + offset;
    if (index < 0 || target < 0 || target >= layers.length) return;
    [layers[index], layers[target]] = [layers[target], layers[index]];
    commit({ ...design, layers });
  }

  async function addImage(file: File) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
      setMessage('Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB.');
      return;
    }
    const source = URL.createObjectURL(file);
    setBusy(true);
    setMessage('');
    try {
      const image = await loadBannerImage(source);
      images.current.set(source, image);
      uploads.current.set(source, { file });
      const layer = createImageLayer(source, file.name, image, design.crop, !design.layers.length);
      commit({ ...design, layers: [...design.layers, layer] });
      setSelection(layer.id);
      setTool('move');
    } catch (error) {
      URL.revokeObjectURL(source);
      setMessage(error instanceof Error ? error.message : 'Không đọc được ảnh.');
    } finally {
      setBusy(false);
    }
  }

  function addText() {
    const layer: BannerLayer = {
      id: createUuid(), kind: 'text', name: 'Chữ', text: 'Nội dung banner',
      x: design.crop.x + design.crop.width * .1, y: design.crop.y + design.crop.height * .2,
      font: bannerFonts[0], fontSize: Math.max(16, Math.round(design.crop.height * .1)),
      fill: '#ffffff', outline: '#1a1a1a', outlineWidth: 2, bold: true, opacity: 1, visible: true,
    };
    commit({ ...design, layers: [...design.layers, layer] });
    setSelection(layer.id);
    setTool('move');
  }

  const getPoint = (event: PointerEvent<HTMLCanvasElement>): BannerPoint => {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: design.crop.x + (event.clientX - box.left) * design.crop.width / box.width,
      y: design.crop.y + (event.clientY - box.top) * design.crop.height / box.height,
    };
  };
  const imagePoint = (point: BannerPoint, layer: BannerImageLayer): BannerPoint => ({
    x: (point.x - layer.x) / layer.width, y: (point.y - layer.y) / layer.height,
  });

  function pointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (busy || applying || event.button !== 0 || (tool !== 'crop' && !selected?.visible)) return;
    if (tool === 'erase' && selected?.kind !== 'image') return;
    const start = getPoint(event);
    drag.current = { start, original: design, draft: design, layer: selected };
    event.currentTarget.setPointerCapture(event.pointerId);
    if (tool === 'erase' && selected?.kind === 'image') {
      const layer = { ...selected, erase: [...selected.erase, { radius: brush / selected.width, points: [imagePoint(start, selected)] }] };
      drag.current.draft = { ...design, layers: design.layers.map((item) => item.id === layer.id ? layer : item) };
      setPreview(drag.current.draft);
    }
  }

  function pointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const gesture = drag.current;
    if (!gesture) return;
    const point = getPoint(event);
    const { original, start, layer } = gesture;
    if (tool === 'crop') {
      setCropBox(cropFromPoints(start, point, original.crop));
      return;
    }
    if (!layer) return;
    if (tool === 'erase' && layer.kind === 'image') {
      const draftLayer = gesture.draft.layers[index] as BannerImageLayer;
      const stroke = draftLayer.erase.at(-1)!;
      const next = imagePoint(point, layer);
      const last = stroke.points.at(-1)!;
      if (Math.hypot((next.x - last.x) * layer.width, (next.y - last.y) * layer.height) < 2) return;
      const erase = [...layer.erase, { ...stroke, points: [...stroke.points, next] }];
      gesture.draft = { ...original, layers: original.layers.map((item) => item.id === layer.id ? { ...layer, erase } : item) };
    } else {
      const position = { x: Math.round(layer.x + point.x - start.x), y: Math.round(layer.y + point.y - start.y) };
      gesture.draft = { ...original, layers: original.layers.map((item) => item.id === layer.id ? { ...layer, ...position } : item) };
    }
    setPreview(gesture.draft);
  }

  function finishGesture(event: PointerEvent<HTMLCanvasElement>, cancelled = false) {
    const gesture = drag.current;
    if (!gesture) return;
    if (!cancelled && tool === 'crop') {
      const crop = cropFromPoints(gesture.start, getPoint(event), gesture.original.crop);
      if (crop.width >= 80 && crop.height >= 40) {
        commit({ ...gesture.original, crop });
        setTool('move');
      }
    } else if (!cancelled && gesture.original !== gesture.draft) {
      commit(gesture.draft);
    }
    drag.current = undefined;
    setPreview(undefined);
    setCropBox(undefined);
  }

  async function apply() {
    if (!design.layers.some((layer) => layer.visible)) {
      setMessage('Cần ít nhất một lớp đang hiển thị.');
      return;
    }
    if (design.layers.some((layer) => layer.kind === 'image' && layer.visible && !images.current.has(layer.source))) {
      setMessage('Hãy tải lại, ẩn hoặc xóa lớp ảnh không mở được.');
      return;
    }
    setApplying(true);
    setMessage('');
    try {
      const file = await exportBanner(camera.current!);
      const sources = [...new Set(design.layers.flatMap((layer) => layer.kind === 'image' ? [layer.source] : []))];
      for (const source of sources) {
        const pending = uploads.current.get(source);
        if (pending && !pending.remote) pending.remote = await uploadImage(pending.file);
      }
      const saved = { ...design, layers: design.layers.map((layer) => layer.kind === 'image'
        ? { ...layer, source: uploads.current.get(layer.source)?.remote ?? layer.source } : layer) };
      const metadata = JSON.stringify(saved, (key, value) => key === 'source' && typeof value === 'string'
        && value.startsWith('data:') ? '' : value);
      if (new Blob([metadata]).size > 512_000) throw new Error('Có quá nhiều nét tẩy. Hãy hoàn tác một số thao tác trước khi lưu.');
      onApply(await uploadImage(file), saved);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không áp dụng được ảnh.');
      setApplying(false);
    }
  }

  const instructions = tool === 'crop' ? 'Kéo để chọn vùng cần giữ.'
    : tool === 'erase' ? 'Kéo để tẩy trên lớp ảnh đang chọn.' : 'Chọn một lớp rồi kéo trên ảnh để di chuyển.';
  const control = 'inline-flex items-center justify-center gap-1.5 border px-2.5 py-2 text-xs font-semibold hover:border-ink disabled:opacity-40';
  return createPortal(
    <dialog ref={dialog} aria-labelledby={titleId} className="m-auto max-h-[94dvh] w-[96%] max-w-[1280px] overflow-auto bg-white p-0 text-ink shadow-2xl backdrop:bg-black/60"
      onCancel={(event) => { event.preventDefault(); if (!applying && !busy) onClose(); }}>
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <h2 id={titleId} className="text-lg font-bold">Chỉnh sửa ảnh banner</h2>
        <button type="button" className="p-2 hover:text-brand" aria-label="Đóng trình chỉnh ảnh" onClick={onClose} disabled={applying || busy}><X size={20} /></button>
      </div>
      <fieldset disabled={busy || applying}>
        <div className="flex flex-wrap gap-2 border-b px-4 py-3">
          <label className={`${control} ${design.layers.length >= maxLayers ? 'pointer-events-none opacity-40' : 'cursor-pointer focus-within:outline'}`}>
            <ImagePlus size={16} /> Thêm ảnh
            <input aria-label="Thêm ảnh vào lớp" className="sr-only" type="file" accept="image/jpeg,image/png,image/webp"
              disabled={design.layers.length >= maxLayers} onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void addImage(file);
              }} />
          </label>
          <button type="button" className={control} disabled={design.layers.length >= maxLayers} onClick={addText}><Type size={16} /> Thêm chữ</button>
          <button type="button" className={control} aria-pressed={tool === 'move'} onClick={() => setTool('move')}><Move size={16} /> Di chuyển</button>
          <button type="button" className={control} aria-pressed={tool === 'crop'} onClick={() => setTool('crop')}><Crop size={16} /> Cắt ảnh</button>
          <button type="button" className={control} aria-pressed={tool === 'erase'} disabled={selected?.kind !== 'image'}
            onClick={() => setTool('erase')}><Eraser size={16} /> Tẩy</button>
          <button type="button" className={control} disabled={!history.past.length} onClick={() => step('undo')}><Undo2 size={16} /> Hoàn tác</button>
          <button type="button" className={control} disabled={!history.future.length} onClick={() => step('redo')}><Redo2 size={16} /> Làm lại</button>
        </div>
        <div className="grid lg:grid-cols-[minmax(0,1fr)_295px]">
          <div className="min-w-0 bg-slate-100 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
              <span>{instructions}</span>
              <label className="flex items-center gap-2">Thu phóng bản xem trước
                <input type="range" min={50} max={200} step={10} value={zoom} onChange={(event) => setZoom(+event.target.value)} />
                <span>{zoom}%</span>
              </label>
            </div>
            {tool === 'erase' && <label className="mt-2 inline-flex items-center gap-2 text-xs">Cỡ tẩy
              <input type="range" min={4} max={150} value={brush} onChange={(event) => setBrush(+event.target.value)} />
              <span>{brush} px</span>
            </label>}
            <div className="my-4 max-h-[52dvh] overflow-auto">
              <div className="relative mx-auto" style={{ width: `${zoom}%` }}>
                <canvas ref={camera} aria-label="Vùng chỉnh ảnh banner"
                  className={`block h-auto w-full touch-none [background:repeating-conic-gradient(#e2e8f0_0%_25%,white_0%_50%)_50%/16px_16px] ${tool === 'move' ? 'cursor-move' : 'cursor-crosshair'}`}
                  onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={finishGesture}
                  onPointerCancel={(event) => finishGesture(event, true)} />
                {cropBox && <div className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_1px_#111,0_0_0_999px_rgba(0,0,0,.35)]"
                  style={{
                    left: `${(cropBox.x - design.crop.x) * 100 / design.crop.width}%`,
                    top: `${(cropBox.y - design.crop.y) * 100 / design.crop.height}%`,
                    width: `${Math.max(0, cropBox.width) * 100 / design.crop.width}%`,
                    height: `${Math.max(0, cropBox.height) * 100 / design.crop.height}%`,
                  }} />}
              </div>
            </div>
            <p className="text-xs text-slate-600">Khung xuất ảnh {design.crop.width} × {design.crop.height} px</p>
          </div>
          <div className="max-h-[64dvh] overflow-y-auto border-t p-4 lg:border-l lg:border-t-0">
            <h3 className="mb-2 text-sm font-bold">Các lớp</h3>
            {design.layers.length === 0 && <p className="text-xs text-slate-600">Thêm ảnh hoặc chữ để bắt đầu.</p>}
            <ul className="max-h-40 space-y-1 overflow-y-auto">
              {[...design.layers].reverse().map((layer) => <li key={layer.id} className="flex border">
                <button type="button" aria-pressed={selected?.id === layer.id} onClick={() => {
                  setSelection(layer.id);
                  if (layer.kind === 'text' && tool === 'erase') setTool('move');
                }} className="min-w-0 flex-1 truncate px-2 py-2 text-left text-xs aria-pressed:bg-brand-light aria-pressed:font-bold aria-pressed:text-brand">
                  {layer.kind === 'text' ? (layer.text.trim() || layer.name) : layer.name}
                </button>
                <button type="button" aria-label={`${layer.visible ? 'Ẩn' : 'Hiện'} lớp ${layer.name}`}
                  className="p-2" onClick={() => replace({ ...layer, visible: !layer.visible })}>
                  {layer.visible ? <Eye size={16} /> : <EyeOff size={16} />}
                </button>
              </li>)}
            </ul>
            {selected && <div className="mt-3 space-y-3 border-t pt-3">
              <div className="flex flex-wrap gap-1">
                <button type="button" className={control} disabled={index === design.layers.length - 1} onClick={() => reorder(1)}><ArrowUp size={15} /> Lên</button>
                <button type="button" className={control} disabled={index === 0} onClick={() => reorder(-1)}><ArrowDown size={15} /> Xuống</button>
                <button type="button" className={control} onClick={() => {
                  commit({ ...design, layers: design.layers.filter((layer) => layer.id !== selected.id) });
                  setTool('move');
                }}><Trash2 size={15} /> Xóa lớp</button>
              </div>
              <label className="form-label">Độ mờ
                <input className="mt-1 block w-full" type="range" min={0} max={100} step={5} value={Math.round(selected.opacity * 100)}
                  onChange={(event) => replace({ ...selected, opacity: +event.target.value / 100 })} />
              </label>
              {selected.kind === 'image' ? (
                <label className="form-label">Chiều rộng lớp ảnh (px)
                  <input type="number" min={20} max={6400} className="field mt-1" value={Math.round(selected.width)}
                    onChange={(event) => {
                      const width = event.target.valueAsNumber;
                      if (width >= 20 && width <= 6400) replace({ ...selected, width, height: selected.height * width / selected.width });
                    }} />
                </label>
              ) : <>
                <label className="form-label">Nội dung chữ
                  <textarea className="field mt-1" rows={2} maxLength={250} value={selected.text}
                    onChange={(event) => replace({ ...selected, text: event.target.value })} />
                </label>
                <label className="form-label">Phông chữ
                  <select className="field mt-1" value={selected.font} onChange={(event) => replace({ ...selected, font: event.target.value })}>
                    {bannerFonts.map((font) => <option key={font}>{font}</option>)}
                  </select>
                </label>
                <label className="form-label">Cỡ chữ (px)
                  <input type="number" min={8} max={400} className="field mt-1" value={selected.fontSize}
                    onChange={(event) => {
                      const fontSize = event.target.valueAsNumber;
                      if (fontSize >= 8 && fontSize <= 400) replace({ ...selected, fontSize });
                    }} />
                </label>
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={selected.bold}
                  onChange={(event) => replace({ ...selected, bold: event.target.checked })} />Chữ đậm</label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="form-label">Màu chữ<input className="mt-1 block h-8 w-full" type="color" value={selected.fill}
                    onChange={(event) => replace({ ...selected, fill: event.target.value })} /></label>
                  <label className="form-label">Màu viền<input className="mt-1 block h-8 w-full" type="color" value={selected.outline}
                    onChange={(event) => replace({ ...selected, outline: event.target.value })} /></label>
                </div>
                <label className="form-label">Độ dày viền ({selected.outlineWidth} px)
                  <input className="mt-1 block w-full" type="range" min={0} max={16} value={selected.outlineWidth}
                    onChange={(event) => replace({ ...selected, outlineWidth: +event.target.value })} />
                </label>
              </>}
            </div>}
          </div>
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
        <p className={message ? 'text-sm text-brand' : 'text-sm text-slate-600'} role={message ? 'alert' : 'status'}>
          {message || (busy ? 'Đang tải ảnh…' : '')}
        </p>
        <div className="ml-auto flex gap-2">
          <button type="button" className="btn-outline" disabled={applying || busy} onClick={onClose}>Hủy</button>
          <button type="button" className="btn-primary" disabled={busy || applying || !design.layers.length}
            onClick={() => void apply()}>{applying ? 'Đang xuất ảnh…' : 'Áp dụng ảnh'}</button>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
