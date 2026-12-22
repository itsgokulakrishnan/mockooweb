export type ArtworkSource = 'manual' | 'shopify' | 'google-drive';
export type ArtworkFormat = 'PNG' | 'JPEG' | 'WebP' | 'SVG';
export interface Artwork {
 revisionFile?:string;
 id:string; name:string; fileName:string; width:number; height:number; size:number; format:ArtworkFormat;
 resolution?:{x:number;y:number}; hash:string; source:ArtworkSource;
 product?:{name:string;sku:string;productId:string;variantId?:string;mediaId?:string;storeDomain:string};
 folderId:string|null; collectionIds:string[]; createdAt:string; updatedAt:string; sample:boolean; localOverride?:boolean;
}
export interface AssetGroup {id:string; name:string; kind:'folder'|'collection'}
export interface ArtworkFiles {id:string; original:Blob; preview:Blob}
export interface PreparedArtwork {artwork:Artwork; original:Blob; preview:Blob}
export interface GenerationSelection {id:string; artworkIds:string[]; templateId:string; createdAt:string; status:'draft'}
export function artworkOrientation(a:Pick<Artwork,'width'|'height'>){return a.width===a.height?'Square':a.width>a.height?'Landscape':'Portrait'}
export function artworkRatio(a:Pick<Artwork,'width'|'height'>){const gcd=(x:number,y:number):number=>y?gcd(y,x%y):x;const n=gcd(a.width,a.height);return `${a.width/n}:${a.height/n}`}
export function artworkSize(bytes:number){return bytes<1024*1024?`${(bytes/1024).toFixed(1)} KB`:`${(bytes/1024/1024).toFixed(1)} MB`}
