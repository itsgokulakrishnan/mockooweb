import {StoredImage} from '../../persistence/files'
import type {GeneratedMockup as Output} from '../generator/model'

export async function findCopies(outputs:Output[]){
 const buckets=new Map<number,Output[]>()
 for(const o of outputs){
  const list=buckets.get(o.blob.size)||[]
  list.push(o);buckets.set(o.blob.size,list)
 }
 const copies=new Set<string>(),matches=new Set<string>()
 let extra=0
 for(const list of buckets.values()){
  if(list.length<2)continue
  const seen=new Map<string,string>()
  for(const o of list){
   const key=o.blob instanceof StoredImage?o.blob.id:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await o.blob.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('')
   const first=seen.get(key)
   if(first){copies.add(o.id);matches.add(first);matches.add(o.id);extra+=o.blob.size}
   else seen.set(key,o.id)
  }
 }
 return {copies,matches,extra}
}
export function day(iso:string){
 const d=new Date(iso)
 return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)
}
