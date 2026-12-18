import {browserOnly,storageKey} from './mode'
import {workspace,change,write,rows,type Change} from './client'
const values=new Map<string,string>()
let queue=Promise.resolve()
let fault:unknown
let outstanding=0
export async function flushed(){await queue;if(fault)throw fault}
if(typeof window!=='undefined')window.addEventListener('beforeunload',event=>{
 if(outstanding){event.preventDefault();event.returnValue=''}
})
function decode(v:string){try{return JSON.parse(v)}catch{return v}}
function record(key:string){
 const personal=key.startsWith('mockoo.onboarding')||key.startsWith('single-')||key.startsWith('upload-')||key.startsWith('publish-')||key.startsWith('profile:')
 const table=personal?'user_preferences':key.startsWith('integration:')?'integrations':'preferences'
 const id=personal?workspace!.user+':'+key:key
 return {table,id}
}
function changes(key:string,raw:string|null):Change[]{
 const {id,table}=record(key)
 if(raw===null)return [{table,id}]
 const value=decode(raw)
 const result:Change[]=[]
 if(key==='mockoo.settings.v1'){
 const {profile,email,notify,...shared}=value
 result.push(...changes('profile:current',JSON.stringify({profile,email,notify})))
 if(workspace!.role==='owner')result.push(change(table,{id,key,value:shared}))
 return result
 }
 if(key!=='mockoo.catalog.v1')result.push(change(table,{id,key,value}))
 if(key==='mockoo.catalog.v1')for(const domain of Object.keys(value)){
 const {products,...store}=value[domain]
 result.push(change('stores',{...store,id:domain,productIds:(products||[]).map((p:{productId:string})=>p.productId)}))
 for(const product of products||[])result.push(change('products',{...product,id:JSON.stringify([domain,product.productId])}))
 }
 const jobs=key.startsWith('single-')?value:value?.jobs
 if(Array.isArray(jobs))for(const job of jobs){
 const batchId=value.batchId||job.batchId||''
 result.push(change('jobs',{...job,id:JSON.stringify([batchId,job.id]),batchId,scope:key}))
 }
 return result
}
function persist(key:string,raw:string|null){
 if(workspace?.role==='viewer')throw Error('Read-only workspace.')
 const updates=changes(key,raw)
 outstanding++
 queue=queue.then(()=>write(updates)).catch(e=>{
 fault=e
 window.dispatchEvent(new CustomEvent('database-error',{detail:String(e)}))
 }).finally(()=>{outstanding--})
}
export const state=new Proxy({
 getItem(key:string){return workspace?values.get(key)??null:localStorage.getItem(storageKey(key))},
 setItem(key:string,raw:string){
 if(!workspace)return localStorage.setItem(storageKey(key),raw)
 if(values.get(key)===raw)return
 persist(key,raw);values.set(key,raw)
 },
 removeItem(key:string){
 if(!workspace)return localStorage.removeItem(storageKey(key))
 persist(key,null);values.delete(key)
 }
},{ownKeys(){return workspace?[...values.keys()]:browserOnly?Object.keys(localStorage).filter(key=>key.startsWith(storageKey(''))).map(key=>key.slice(storageKey('').length)):Object.keys(localStorage)},getOwnPropertyDescriptor(){return {configurable:true,enumerable:true}}})
export async function hydrate(){
 values.clear()
 const loadSettings=(table:string)=>rows<{key:string;value:unknown}>(table)
 const [shared,personal,integrations,stores]=await Promise.all([
 loadSettings('preferences'),loadSettings('user_preferences'),loadSettings('integrations'),
 rows<{id:string;productIds?:string[]}>('stores')
 ])
 for(const row of [...shared,...personal,...integrations])values.set(row.key,typeof row.value==='string'?row.value:JSON.stringify(row.value))
 if(stores.length){
 const products=await rows<{id:string;storeDomain:string;productId:string}>('products')
 const index=new Map(products.map(({id,...p})=>[id,p]))
 const catalog=Object.fromEntries(stores.map(({id,productIds,...store})=>[id,{...store,products:productIds?productIds.map(pid=>index.get(JSON.stringify([id,pid]))).filter(Boolean):products.filter(p=>p.storeDomain===id)}]))
 values.set('mockoo.catalog.v1',JSON.stringify(catalog))
 }
 const settings='mockoo.settings.v1'
 if(workspace?.email&&!values.has('profile:current'))values.set('profile:current',JSON.stringify({profile:workspace.email.split('@')[0],email:workspace.email}))
 if(values.has('profile:current'))values.set(settings,JSON.stringify({...decode(values.get(settings)||'{}'),...decode(values.get('profile:current')!)}))
}
export function legacyPreferences(){
 return Object.keys(localStorage).filter(k=>/^(mockoo\.(settings|bulk|catalog|onboarding)\.v1|mockoo-artwork-import-preferences|integration:|batch-|single-|shop-batch-|upload-|publish-)/.test(k)).flatMap(k=>changes(k,localStorage.getItem(k)))
}
