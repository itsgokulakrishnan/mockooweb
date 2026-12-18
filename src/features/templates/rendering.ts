import type { SmartObjectSlot, ShopifyMatchingRule } from './types';
// Server integration contracts. No detection or rendering is simulated for uploaded files.
export interface TemplateRenderingAdapter {
 detectSmartObjects(templateId: string): Promise<SmartObjectSlot[]>;
 renderPreview(request: {templateId: string; replacements: {slotId: string; artworkId: string; mode: 'fit' | 'fill'}[]}): Promise<{imageUrl: string}>;
 saveShopifyMatchingRules(templateId: string, rules: ShopifyMatchingRule[]): Promise<void>;
}
