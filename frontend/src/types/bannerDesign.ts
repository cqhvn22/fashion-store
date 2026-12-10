export type BannerPoint = { x: number; y: number };
export type BannerRect = BannerPoint & { width: number; height: number };

type BannerLayerBase = BannerPoint & { id: string; name: string; visible: boolean; opacity: number };
export type BannerImageLayer = BannerLayerBase & {
  kind: 'image';
  source: string;
  width: number;
  height: number;
  erase: { radius: number; points: BannerPoint[] }[];
};
export type BannerTextLayer = BannerLayerBase & {
  kind: 'text';
  text: string;
  font: string;
  fontSize: number;
  fill: string;
  outline: string;
  outlineWidth: number;
  bold: boolean;
};
export type BannerLayer = BannerImageLayer | BannerTextLayer;
export type BannerDesign = { version: 1; crop: BannerRect; layers: BannerLayer[] };
