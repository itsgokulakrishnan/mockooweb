import type {Artwork} from '../artworks/types'
import type {ShopifyArtworkSyncEvent} from '../artworks/shopify'
import type {LibraryTemplate} from '../templates/types'
import {compatibility} from '../bulk/model'

export type Product=NonNullable<Artwork['product']>&{
 status?:'Active'|'Draft'|'Archived';collections?:string[];variants?:string[]
 media?:{artworkId:string;position:number;original:boolean}[]
 syncedAt?:string;error?:string
}
export type Rule={source?:string;templates?:string[];automatic?:boolean;activity?:string[]}
export type Preferences={auto?:boolean;error?:string;syncedAt?:string;rules:Record<string,Rule>;products:Product[]}
export type Catalog=Record<string,Preferences>
// An authenticated backend validates webhooks, deduplicates event IDs, stores original
// media via the artwork repository adapter and returns authoritative store snapshots.
// Only consume successful receipts after imports and rule registration have completed.
export interface StoreConnector{
 stores():Promise<string[]>
 // Subscribe to authenticated, deduplicated notifications from the backend.
 subscribe?(domain:string,receive:(event:ShopifyArtworkSyncEvent)=>void):()=>void
 sync(domain:string,options:{productId?:string;event?:ShopifyArtworkSyncEvent;auto:boolean;rules:Record<string,Rule>},signal:AbortSignal):Promise<{products:Product[];syncedAt:string}>
}
export const disconnected:StoreConnector={async stores(){return []},async sync(){throw Error('Connect Shopify before synchronizing products.')}}
export const blank:Preferences={products:[],rules:{}}
export function productRows(domain:string,assets:Artwork[],prefs:Preferences){
 const products=new Map<string,Product>(),images=new Map<string,Artwork[]>()
 for(const a of assets){
 const p=a.product
 if(!p||p.storeDomain!==domain)continue
 products.set(p.productId,p)
 const list=images.get(p.productId)||[];list.push(a);images.set(p.productId,list)
 }
 for(const p of prefs.products)if(p.storeDomain===domain)products.set(p.productId,p)
 return Array.from(products.values(),p=>{
 const id=p.productId,rule=prefs.rules[id]||{},all=images.get(id)||[]
 const gallery=p.media?[...p.media].sort((a,b)=>a.position-b.position).flatMap(m=>all.filter(a=>a.id===m.artworkId)):all
 const candidates=gallery.filter(a=>!p.media||p.media.some(m=>m.artworkId===a.id&&m.original))
 const source=rule.source?candidates.find(a=>a.id===rule.source):candidates.filter(a=>!a.localOverride).sort((a,b)=>b.width*b.height-a.width*a.height)[0]
 return {id,p,rule,source,gallery,candidates,sample:!!all.length&&all.every(a=>a.sample)}
 })
}
export type Row=ReturnType<typeof productRows>[number]
export function matches(row:Row,templates:LibraryTemplate[]){
 const a=row.source
 return a?templates.filter(t=>compatibility(a,t).allowed).sort((x,y)=>Number(compatibility(a,y).reason.includes('Matching ratio'))-Number(compatibility(a,x).reason.includes('Matching ratio'))):[]
}

// The publisher must also enforce these keys against the remote gallery across devices.
export async function uploadKeys(images:import('../../persistence/files').ImageFile[],shop:string,productId:string){
 const keys:string[]=[]
 for(const blob of images){
  const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())
  const key=JSON.stringify([shop,productId,new Uint8Array(hash).join('.')])
  if(keys.includes(key))throw Error('Duplicate images selected. Keep one copy per product.')
  keys.push(key)
 }
 return keys
}
