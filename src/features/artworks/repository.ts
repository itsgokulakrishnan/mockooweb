import {storageKey,browserOnly} from '../../persistence/mode'
import {active} from '../../persistence/client'
import {artworks} from '../../persistence/assets'
import { sampleArtworks, starterGroups } from './samples';
import type { Artwork, ArtworkFiles, AssetGroup, GenerationSelection, PreparedArtwork } from './types';
let connection:Promise<IDBDatabase>|undefined;
function open(){return connection??=new Promise((resolve,reject)=>{const r=indexedDB.open(storageKey('mockoo-original-artworks'),1);r.onupgradeneeded=()=>{const db=r.result;const artworks=db.createObjectStore('artworks',{keyPath:'id'});artworks.createIndex('hash','hash',{unique:true});db.createObjectStore('files',{keyPath:'id'});db.createObjectStore('groups',{keyPath:'id'});db.createObjectStore('drafts',{keyPath:'id'});db.createObjectStore('meta')};r.onsuccess=()=>resolve(r.result);r.onerror=()=>{connection=undefined;reject(new Error('Cannot open local artwork storage. Check browser storage permissions.'))}})}
function result<T>(r:IDBRequest<T>){return new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
function complete(tx:IDBTransaction){const p=new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(new Error('Could not save changes. Browser storage may be full.'))});void p.catch(()=>{});return p}
export class DuplicateArtworkError extends Error {constructor(public artwork:Artwork){super(`Already in your library as “${artwork.name}”.`);this.name='DuplicateArtworkError'}}
export const legacy={
 async list(){const db=await open(),tx=db.transaction(['artworks','files','groups','meta'],'readwrite'),done=complete(tx);if(!browserOnly&&!await result(tx.objectStore('meta').get('seeded'))){for(const {artwork,original,preview} of sampleArtworks()){tx.objectStore('artworks').put(artwork);tx.objectStore('files').put({id:artwork.id,original,preview})}starterGroups.forEach(g=>tx.objectStore('groups').put(g));tx.objectStore('meta').put(true,'seeded')}const artworks=await result<Artwork[]>(tx.objectStore('artworks').getAll());const groups=await result<AssetGroup[]>(tx.objectStore('groups').getAll());await done;return {artworks,groups}},
 async previewCache(before?:number){
  const tx=(await open()).transaction(['files','artworks'],before===undefined?'readonly':'readwrite'),done=complete(tx)
  const store=tx.objectStore('files')
  const [files,assets]=await Promise.all([result<ArtworkFiles[]>(store.getAll()),result<Artwork[]>(tx.objectStore('artworks').getAll())])
  const dates=new Map(assets.map(a=>[a.id,Date.parse(a.updatedAt)]))
  let bytes=0
  for(const file of files){
   if(!file.preview||file.preview.type==='image/svg+xml')continue
   if(before!==undefined&&(dates.get(file.id)??Infinity)<before)store.put({id:file.id,original:file.original})
   else bytes+=file.preview.size
  }
  await done
  return bytes
 },
 async preview(id:string){const tx=(await open()).transaction('files');const file=await result<ArtworkFiles|undefined>(tx.objectStore('files').get(id));if(!file)throw new Error('Preview unavailable.');return file.preview||file.original},
 async original(id:string){const tx=(await open()).transaction('files');const file=await result<ArtworkFiles|undefined>(tx.objectStore('files').get(id));if(!file)throw new Error('Original file not found.');return file.original},
 async findDuplicate(hash:string){return result<Artwork|undefined>((await open()).transaction('artworks').objectStore('artworks').index('hash').get(hash))},
 async put(prepared:PreparedArtwork,replaceId?:string){const tx=(await open()).transaction(['artworks','files'],'readwrite'),done=complete(tx),store=tx.objectStore('artworks');const duplicate=await result<Artwork|undefined>(store.index('hash').get(prepared.artwork.hash));if(duplicate&&duplicate.id!==replaceId){await done;throw new DuplicateArtworkError(duplicate)}let artwork=prepared.artwork;if(replaceId){const previous=await result<Artwork|undefined>(store.get(replaceId));if(!previous){await done;throw new Error('The artwork no longer exists.')}artwork={...artwork,id:replaceId,name:previous.name,source:previous.source,product:previous.product,folderId:previous.folderId,collectionIds:previous.collectionIds,createdAt:previous.createdAt,localOverride:previous.source==='shopify',sample:false}}store.put(artwork);tx.objectStore('files').put({id:artwork.id,original:prepared.original,preview:prepared.preview});await done;return artwork},
 async update(artworks:Artwork[]){const tx=(await open()).transaction('artworks','readwrite'),done=complete(tx);for(const a of artworks)tx.objectStore('artworks').put(a);await done},
 async remove(ids:string[]){const tx=(await open()).transaction(['artworks','files'],'readwrite'),done=complete(tx);ids.forEach(id=>{tx.objectStore('artworks').delete(id);tx.objectStore('files').delete(id)});await done},
 async saveGroup(group:AssetGroup){const tx=(await open()).transaction('groups','readwrite'),done=complete(tx);const existing=await result<AssetGroup[]>(tx.objectStore('groups').getAll());if(existing.some(g=>g.id!==group.id&&g.kind===group.kind&&g.name.toLowerCase()===group.name.toLowerCase())){await done;throw new Error(`A ${group.kind} with this name already exists.`)}tx.objectStore('groups').put(group);await done},
 async removeGroup(id:string){const tx=(await open()).transaction(['groups','artworks'],'readwrite'),done=complete(tx);const all=await result<Artwork[]>(tx.objectStore('artworks').getAll());for(const a of all)if(a.folderId===id||a.collectionIds.includes(id))tx.objectStore('artworks').put({...a,folderId:a.folderId===id?null:a.folderId,collectionIds:a.collectionIds.filter(c=>c!==id)});tx.objectStore('groups').delete(id);await done},
 async saveGenerationDraft(artworkIds:string[],templateId:string){const tx=(await open()).transaction(['drafts','artworks'],'readwrite'),done=complete(tx);for(const id of artworkIds)if(!await result(tx.objectStore('artworks').get(id))){await done;throw new Error('A selected artwork no longer exists. Refresh your selection.')}const draft:GenerationSelection={id:crypto.randomUUID(),artworkIds,templateId,createdAt:new Date().toISOString(),status:'draft'};tx.objectStore('drafts').put(draft);await done;return draft},
 async download(artwork:Artwork){const blob=await this.original(artwork.id),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=artwork.fileName;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000)},
};

export const artworkRepository:typeof legacy=new Proxy(legacy,{get(target,key){return Reflect.get(active()?artworks:target,key)}})
