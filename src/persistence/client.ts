import {hosted,uploadSignedFile} from './supabase'
export type Change={table:string;id:string;data?:any;insert?:boolean}
export type Workspace={id:string;role:string;user:string;email?:string;hosted:boolean;remote?:boolean;workspaces:{id:string;name:string}[]}
export let workspace:Workspace|undefined
export const active=()=>!!workspace
let getToken:()=>Promise<string>=async()=>''
export async function request(path:string,body:unknown={},signal?:AbortSignal){
 signal?.throwIfAborted()
 const token=await getToken()
 signal?.throwIfAborted()
 const binary=body instanceof Blob
 const response=await fetch('/api/data/'+path,{method:'POST',headers:{
 'X-Mockoo-Request':'database','Content-Type':binary?body.type||'application/octet-stream':'application/json',
 ...(workspace?{'X-Workspace':workspace.id}:{}),...(token?{Authorization:'Bearer '+token}:{})
 },body:binary?body:JSON.stringify(body),signal})
 if(path==='download'&&response.ok)return response.blob()
 if(!response.headers.get('content-type')?.includes('application/json'))throw Error('The workspace API returned HTTP '+response.status+' at /api/data/'+path+'. Start the app server or check the /api/data/ proxy.')
 const result=await response.json()
 if(!response.ok)throw Error(result.error||'Database operation failed.')
 return result
}
export async function init(token:typeof getToken){
 getToken=token
 workspace=undefined
 const root:Workspace=await request('init')
 const choice=sessionStorage.getItem('mockoo-workspace')
 workspace=root
 if(choice&&root.workspaces.some(w=>w.id===choice)){
 workspace={...root,id:choice}
 workspace=await request('init')
 }
 return workspace!
}
export async function upload(blob:Blob):Promise<string>{
 if(hosted&&blob.size>4*1024*1024){
  const type=blob.type||'application/octet-stream'
  const {id,path,token}=await request('upload-url',{size:blob.size,type})
  await uploadSignedFile(path,token,blob)
  return (await request('upload-complete',{id,size:blob.size,type})).id
 }
 return (await request('upload',blob)).id
}
export async function download(id:string):Promise<Blob>{
 if(!hosted)return request('download',{id})
 const {url}=await request('download-url',{id})
 const response=await fetch(url,{cache:'no-store',credentials:'omit'})
 if(!response.ok)throw Error('Could not download stored file (HTTP '+response.status+').')
 return response.blob()
}
async function pack(obj:any):Promise<any>{
 if(typeof obj==='string'&&obj.startsWith('data:image/')&&obj.includes(';base64,')){
 const blob=await (await fetch(obj)).blob()
 return {mockooImage:await upload(blob)}
 }
 if(Array.isArray(obj))return Promise.all(obj.map(pack))
 if(obj&&typeof obj==='object'){
 const result:Record<string,unknown>={}
 for(const [k,v] of Object.entries(obj))result[k]=await pack(v)
 return result
 }
 return obj
}
async function unpack(obj:any):Promise<any>{
 if(obj?.mockooImage&&Object.keys(obj).length===1){
 const blob=await download(obj.mockooImage)
 return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(blob)})
 }
 if(Array.isArray(obj))return Promise.all(obj.map(unpack))
 if(obj&&typeof obj==='object')for(const k of Object.keys(obj))obj[k]=await unpack(obj[k])
 return obj
}
export function change<T extends {id:string}>(table:string,data:T,insert=false):Change{return {table,id:data.id,data,insert}}
export async function write(changes:Change[],signal?:AbortSignal){
 if(!changes.length)return
 signal?.throwIfAborted()
 await request('write',{changes:await pack(changes)},signal)
}
export async function rows<T>(table:string,options:{id?:string;filters?:object;search?:string;idsOnly?:boolean;offset?:number;limit?:number;archived?:boolean}={}):Promise<T[]>{
 const result:T[]=[]
 for(let offset=options.offset||0;;offset+=200){
 const page=await request('list',{table,...options,offset})
 result.push(...await unpack(page))
 if(options.limit||page.length<200)return result
 }
}
export const one=async<T>(table:string,id:string)=>(await rows<T>(table,{id,limit:1}))[0] as T|undefined
export function remove(table:string,ids:string[]){return write(ids.map(id=>({table,id})))}
export async function saveFile(blob:Blob,name:string){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
