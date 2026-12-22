import type { StudioConfig, StudioDocument } from '../studio/model';
export const categories = ['Living Room', 'Bedroom', 'Office', 'Gallery Wall', 'Canvas', 'Product Display'] as const;
export type Category = typeof categories[number];
export type TemplateStatus = 'Ready' | 'Configuration Required' | 'Failed';
export type Orientation = 'Portrait' | 'Landscape' | 'Square';
export interface SmartObjectSlot {
  id: string; layerPath: string[]; name: string; width: number; height: number;
  artworkId?: string; replacementMode: 'fit' | 'fill';
}
export interface ShopifyMatchingRule {
  productType?: string; tags: string[]; tagMode?: 'any'|'all'; orientation?: Orientation; priority: number;
}
export interface LibraryTemplate {
 imageScene?:{sceneId:string;zoneId:string};
 revisionFile?:string;
  id: string; name: string; category: Category; status: TemplateStatus;
  studioDraft?: StudioConfig; studioConfig?: StudioConfig; studioDocument?: StudioDocument;
  width: number; height: number; fileSize: number; fileName: string;
  frameType?: 'Wood'|'Metal'|'Canvas'|'Frameless';
  smartObjectCount: number | null; smartObjects: SmartObjectSlot[];
  detection: 'pending' | 'complete' | 'failed'; matchingRules: ShopifyMatchingRule[];
  createdAt: string; updatedAt: string; scene: number | null; sample: boolean; error?: string;
}
export interface StoredTemplate { template: LibraryTemplate; file?: Blob; fileAvailable?: boolean }
export function orientationOf(t: Pick<LibraryTemplate, 'width' | 'height'>): Orientation {
  return t.width === t.height ? 'Square' : t.width > t.height ? 'Landscape' : 'Portrait';
}
export function aspectRatio(width: number, height: number): string {
  const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;
  const divisor = gcd(width, height);
  return `${width / divisor}:${height / divisor}`;
}
export const fileSizeLabel = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
