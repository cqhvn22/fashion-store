import { createUuid } from '../../services/storage';
import type { BannerDesign, BannerImageLayer, BannerPoint, BannerRect } from '../../types/bannerDesign';

export const bannerFrame: BannerRect = { x: 0, y: 0, width: 1600, height: 700 };
export const bannerFonts = ['Arial', 'Georgia', 'Verdana', 'Tahoma', 'Courier New'];

export function loadBannerImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Không mở được ảnh. Hãy tải tệp ảnh lên hoặc dùng ảnh cùng nguồn với cửa hàng.'));
    image.src = source;
  });
}

export function createImageLayer(source: string, name: string, image: HTMLImageElement,
  frame: BannerRect, cover: boolean): BannerImageLayer {
  const ratio = cover ? Math.max(frame.width / image.naturalWidth, frame.height / image.naturalHeight)
    : Math.min(frame.width * .65 / image.naturalWidth, frame.height * .65 / image.naturalHeight, 1);
  const width = image.naturalWidth * ratio;
  const height = image.naturalHeight * ratio;
  return {
    id: createUuid(), kind: 'image', source, name, width, height,
    x: frame.x + (frame.width - width) / 2, y: frame.y + (frame.height - height) / 2,
    visible: true, opacity: 1, erase: [],
  };
}

export function drawBanner(canvas: HTMLCanvasElement, design: BannerDesign,
  images: Map<string, HTMLImageElement>, scratch: HTMLCanvasElement) {
  const { crop } = design;
  if (canvas.width !== crop.width || canvas.height !== crop.height) {
    canvas.width = crop.width;
    canvas.height = crop.height;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, crop.width, crop.height);
  for (const layer of design.layers) {
    if (!layer.visible) continue;
    ctx.globalAlpha = layer.opacity;
    const x = layer.x - crop.x;
    const y = layer.y - crop.y;
    if (layer.kind === 'text') {
      ctx.font = `${layer.bold ? 'bold ' : ''}${layer.fontSize}px "${layer.font}"`;
      ctx.textBaseline = 'top';
      ctx.lineJoin = 'round';
      ctx.fillStyle = layer.fill;
      ctx.strokeStyle = layer.outline;
      ctx.lineWidth = Math.max(1, layer.outlineWidth * 2);
      layer.text.split('\n').forEach((line, i) => {
        const lineY = y + i * layer.fontSize * 1.2;
        if (layer.outlineWidth > 0) ctx.strokeText(line, x, lineY);
        ctx.fillText(line, x, lineY);
      });
      continue;
    }
    const image = images.get(layer.source);
    if (!image) continue;
    if (!layer.erase.length) {
      ctx.drawImage(image, x, y, layer.width, layer.height);
      continue;
    }
    if (scratch.width !== crop.width || scratch.height !== crop.height) {
      scratch.width = crop.width;
      scratch.height = crop.height;
    }
    const isolated = scratch.getContext('2d')!;
    isolated.globalCompositeOperation = 'source-over';
    isolated.clearRect(0, 0, crop.width, crop.height);
    isolated.drawImage(image, x, y, layer.width, layer.height);
    isolated.globalCompositeOperation = 'destination-out';
    isolated.lineCap = 'round';
    isolated.lineJoin = 'round';
    for (const stroke of layer.erase) {
      const [first, ...rest] = stroke.points;
      if (!first) continue;
      const radius = stroke.radius * layer.width;
      isolated.beginPath();
      isolated.arc(x + first.x * layer.width, y + first.y * layer.height, radius, 0, 2 * Math.PI);
      isolated.fill();
      if (!rest.length) continue;
      isolated.beginPath();
      isolated.lineWidth = radius * 2;
      isolated.moveTo(x + first.x * layer.width, y + first.y * layer.height);
      rest.forEach((point) => isolated.lineTo(x + point.x * layer.width, y + point.y * layer.height));
      isolated.stroke();
    }
    ctx.drawImage(scratch, 0, 0);
  }
  ctx.globalAlpha = 1;
}

export function cropFromPoints(start: BannerPoint, end: BannerPoint, frame: BannerRect): BannerRect {
  const x = Math.round(Math.max(frame.x, Math.min(start.x, end.x)));
  const y = Math.round(Math.max(frame.y, Math.min(start.y, end.y)));
  const right = Math.round(Math.min(frame.x + frame.width, Math.max(start.x, end.x)));
  const bottom = Math.round(Math.min(frame.y + frame.height, Math.max(start.y, end.y)));
  return { x, y, width: right - x, height: bottom - y };
}

export async function exportBanner(canvas: HTMLCanvasElement): Promise<File> {
  for (const quality of [.92, .8, .65]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
    if (blob && blob.size <= 5 * 1024 * 1024) {
      return new File([blob], blob.type === 'image/webp' ? 'banner.webp' : 'banner.png', { type: blob.type });
    }
  }
  throw new Error('Ảnh xuất vượt quá 5 MB. Hãy cắt nhỏ khung hoặc giảm số lớp ảnh.');
}
