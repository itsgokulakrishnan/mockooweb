import {analyse,automatic,recommend} from './analysis'
import {active,change,download,one,remove,rows,upload,write} from '../../persistence/client'
import {storageKey} from '../../persistence/mode'
import {prepareArtwork} from '../artworks/import'
import {newZone,type Scene} from './model'

let db:Promise<IDBDatabase>|undefined
async function local<T>(store:string,mode:IDBTransactionMode,action:(s:IDBObjectStore)=>IDBRequest<T>){
 const connection=await (db??=new Promise<IDBDatabase>((resolve,reject)=>{
 const request=indexedDB.open(storageKey('mockoo-scenes'),1)
 request.onupgradeneeded=()=>{request.result.createObjectStore('rooms');request.result.createObjectStore('files')}
 request.onsuccess=()=>resolve(request.result)
 request.onerror=()=>reject(request.error)
 }))
 return new Promise<T>((resolve,reject)=>{
 const tx=connection.transaction(store,mode)
 const request=action(tx.objectStore(store))
 tx.oncomplete=()=>resolve(request.result)
 tx.onabort=()=>reject(tx.error||Error('Could not save scene. Check available space.'))
 })
}
export const sceneFile=(id:string):Promise<Blob>=>active()?download(id):local('files','readonly',s=>s.get(id))
export const getScene=(id:string):Promise<Scene|undefined>=>active()?one('scenes',id):local('rooms','readonly',s=>s.get(id))
export async function listScenes(){
 const scenes:Scene[]=active()?await rows('scenes'):await local('rooms','readonly',s=>s.getAll())
 return scenes.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))
}
export async function saveScene(scene:Scene,create=false){
 if(active())await write([change('scenes',scene,create)])
 else await local('rooms','readwrite',s=>s.put(scene,scene.id))
}
export async function deleteScene(scene:Scene){
 if(active())return remove('scenes',[scene.id])
 await local('rooms','readwrite',s=>s.delete(scene.id))
 for(const id of [scene.file,scene.thumbnail])await local('files','readwrite',s=>s.delete(id))
}
export async function importScene(file:File,progress:(n:number,stage:string)=>void){
 const {artwork:{width,height,name},original,preview}=await prepareArtwork(file,progress)
 const now=new Date().toISOString(),id=crypto.randomUUID()
 progress(95,'Analysing walls, depth and light')
 const bitmap=await createImageBitmap(original)
 const analysis=await analyse(bitmap).finally(()=>bitmap.close())
 const option=recommend(analysis,width/height,.75)[0]
 const zone=newZone(width,height)
 if(option)Object.assign(zone,automatic(analysis,option))
 else zone.auto=true
 progress(98,'Saving original room')
 const scene:Scene={id,name,width,height,file:id,thumbnail:id+'-preview',createdAt:now,updatedAt:now,analysis,zones:[zone]}
 if(active()){
 ;[scene.file,scene.thumbnail]=await Promise.all([upload(original),upload(preview)])
 }else{
 await local('files','readwrite',s=>s.put(original,scene.file))
 await local('files','readwrite',s=>s.put(preview,scene.thumbnail))
 }
 await saveScene(scene,true)
 return scene
}
