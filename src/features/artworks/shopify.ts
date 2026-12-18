import type { Artwork } from './types';
// Future authenticated server connector. Originals are separate from product mockup outputs.
export interface ShopifyArtworkImportRequest {collectionId?:string;productIds?:string[];includeExisting:boolean;syncNewProducts:boolean}
export interface ShopifyArtworkSyncEvent {eventId:string;topic:'products/create'|'products/update';shopDomain:string;productId:string;occurredAt:string}
export interface ShopifyArtworkConnector {
 readonly connected:boolean;
 importOriginals(request:ShopifyArtworkImportRequest,signal:AbortSignal):Promise<{artworkIds:string[]}>;
 syncProduct(event:ShopifyArtworkSyncEvent,signal:AbortSignal):Promise<{artworks:Artwork[];skippedLocalOverrides:string[]}>;
}
export const shopifyArtworkConnector:ShopifyArtworkConnector={connected:false,async importOriginals(){throw new Error('Connect an authenticated Shopify service to import originals. No products have been imported.')},async syncProduct(){throw new Error('Automatic artwork synchronization is not connected.')}};
// The server must verify webhook signatures, deduplicate eventId, fetch media originals,
// and upsert by shopDomain + productId + mediaId. Never overwrite localOverride assets.
