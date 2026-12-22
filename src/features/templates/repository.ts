import {storageKey,browserOnly} from '../../persistence/mode'
import {active} from '../../persistence/client'
import {templates} from '../../persistence/assets'
import { sampleTemplates } from './sampleData';
import type { LibraryTemplate, StoredTemplate } from './types';
const DB_NAME = storageKey('mockoo-template-library');
let database: Promise<IDBDatabase> | undefined;
function db() {
 if (!database) database = new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => {
   request.result.createObjectStore('templates', {keyPath:'template.id'});
   request.result.createObjectStore('meta');
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => { database = undefined; reject(new Error('Could not open local storage. Check your browser privacy settings.')); };
 });
 return database;
}
function done(tx: IDBTransaction) {
 const completion = new Promise<void>((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = tx.onabort = () => reject(new Error('Could not save your changes. Your browser storage may be full.'));
 });
 // A request can reject before the caller reaches the transaction await.
 void completion.catch(()=>{});
 return completion;
}
function result<T>(request: IDBRequest<T>): Promise<T> {
 return new Promise((resolve, reject) => { request.onsuccess=()=>resolve(request.result); request.onerror=()=>reject(request.error); });
}
async function localEntry(id:string):Promise<StoredTemplate|undefined>{
 const tx=(await db()).transaction('templates','readonly');
 return result<StoredTemplate|undefined>(tx.objectStore('templates').get(id));
}
// Local persistence adapter. Replace with authenticated object storage and template APIs.
export const legacy = {
 async get(id:string):Promise<StoredTemplate|undefined> {
  return localEntry(id);
 },
 async getMetadata(id:string):Promise<StoredTemplate|undefined> {
  const entry=await localEntry(id);
  return entry?{template:entry.template,fileAvailable:!!entry.file}:undefined;
 },
 async getFile(id:string):Promise<Blob|undefined> {
  return (await localEntry(id))?.file;
 },
 async list(): Promise<LibraryTemplate[]> {
  const database = await db();
  const tx = database.transaction(['templates','meta'], 'readwrite');
  const completion = done(tx);
  const initialized = await result(tx.objectStore('meta').get('initialized'));
  if (!browserOnly&&!initialized) {
   sampleTemplates.forEach(template => tx.objectStore('templates').put({template}));
   tx.objectStore('meta').put(true, 'initialized');
  }
  const entries = await result<StoredTemplate[]>(tx.objectStore('templates').getAll());
  await completion;
  return entries.map(entry => entry.template).filter(template=>!template.imageScene);
 },
 async add(template: LibraryTemplate, file?: Blob) {
  const tx = (await db()).transaction('templates', 'readwrite');
  const completion = done(tx);
  tx.objectStore('templates').put({template, file});
  await completion;
 },
 async update(templates: LibraryTemplate[]) {
  const tx = (await db()).transaction('templates', 'readwrite');
  const completion = done(tx);
  await Promise.all(templates.map(async template => {
   const existing = await result<StoredTemplate | undefined>(tx.objectStore('templates').get(template.id));
   if (!existing) throw new Error('This template no longer exists. Return to the library.');
   tx.objectStore('templates').put({...existing, template});
  }));
  await completion;
 },
 async duplicate(templates: LibraryTemplate[]) {
  const tx = (await db()).transaction('templates', 'readwrite');
  const completion = done(tx);
  const copies = await Promise.all(templates.map(async template => {
   const existing = await result<StoredTemplate>(tx.objectStore('templates').get(template.id));
   const copyName=`${template.name} (copy)`;
   const copy = {...template, studioDraft:template.studioDraft?{...template.studioDraft,name:copyName}:undefined,studioConfig:template.studioConfig?{...template.studioConfig,name:copyName}:undefined, id:crypto.randomUUID(), name:copyName, createdAt:new Date().toISOString(), updatedAt:new Date().toISOString()};
   tx.objectStore('templates').put({...existing, template:copy});
   return copy;
  }));
  await completion;
  return copies;
 },
 async remove(ids: string[]) {
  const tx = (await db()).transaction('templates', 'readwrite');
  const completion = done(tx);
  ids.forEach(id=>tx.objectStore('templates').delete(id));
  await completion;
 },
 async download(id: string) {
  const tx = (await db()).transaction('templates','readonly');
  const entry = await result<StoredTemplate>(tx.objectStore('templates').get(id));
  if (!entry?.file) throw new Error('This sample has no source PSD. Upload your own template to download its original file.');
  const url = URL.createObjectURL(entry.file);
  const anchor = document.createElement('a');
  anchor.href=url; anchor.download=entry.template.fileName; anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
 },
};

export const templateRepository:typeof legacy=new Proxy(legacy,{get(target,key){return Reflect.get(active()?templates:target,key)}})
