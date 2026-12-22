import {state as localStorage} from '../../persistence/state'
import {workspace} from '../../persistence/client'
import {token} from '../../persistence/supabase'
export const providers = [
 {id:'shopify',name:'Shopify',category:'Commerce',description:'Import products and artwork, then publish approved mockups to product galleries.',options:['Import product artwork','Sync new products','Enable publishing after review']},
 {id:'photopea',name:'Photopea',category:'Rendering',description:'Process PSD templates and replace smart objects while preserving layer effects.',options:['Inspect layers on upload','Use for batch rendering']},
 {id:'photoshop',name:'Adobe Photoshop',category:'Rendering',description:'Use Photoshop as an alternative rendering engine for layered PSD mockups.',options:['Use as default renderer','Preserve embedded profiles']},
 {id:'drive',name:'Google Drive',category:'File import',description:'Import original artwork from selected folders and export generated mockups to Drive.',options:[]},
 {id:'dropbox',name:'Dropbox',category:'File import',description:'Import original artwork and PSD files from shared Dropbox folders.',options:['Import artworks','Import PSD templates']},
 {id:'cloud',name:'Cloud storage',category:'Storage',description:'Manage storage for original files, PSD templates and generated outputs.',options:['Store original files','Store generated outputs']}
] as const
export type Provider=typeof providers[number]
export type Settings=Record<string,boolean>
export type Account={id:string;label:string;status:'connected'|'expired';settings:Settings}
export type State={enabled:boolean;accounts:Account[]}
export type Operation='connect'|'reconnect'|'configure'|'test'|'disconnect'
export type Request={action:Operation;accountId?:string;domain?:string;settings?:Settings}
export interface Service {
 inspect(provider:Provider,signal:AbortSignal):Promise<State>
 execute(provider:Provider,request:Request,signal:AbortSignal):Promise<{verified?:boolean;authorizationPath?:string}>
}

// Enable only when the same-origin authenticated connection service is deployed.
// OAuth credentials and provider tokens never enter the preferences store.
const deployed=(import.meta as ImportMeta & {env?:Record<string,string>}).env?.VITE_INTEGRATIONS_API==='true'
async function request(provider:Provider,signal:AbortSignal,body?:Request){
 if(provider.id!=='drive')throw Error('This integration service is not available.')
 const headers:Record<string,string>={}
 if(provider.id==='drive'){
  headers['X-Mockoo-Request']='drive'
  if(workspace)headers['X-Workspace']=workspace.id
  const access=await token()
  if(access)headers.Authorization='Bearer '+access
 }
 if(body)headers['Content-Type']='application/json'
 const response=await fetch('/api/integrations/'+provider.id,{
  cache:'no-store',credentials:'same-origin',signal,redirect:'error',headers,
  ...(body?{method:'POST',body:JSON.stringify(body)}:{})
 })
 if(!response.headers.get('content-type')?.includes('application/json'))throw Error('Connection service unavailable. Check the Vercel API and environment settings.')
 const result=await response.json()
 if(!response.ok)throw Error(result?.error||'Connection service unavailable. Try again.')
 return result
}
export const service:Service={
 async inspect(provider,signal){
  if(!deployed||provider.id!=='drive')return {enabled:false,accounts:[]}
  const state=await request(provider,signal)
  if(typeof state?.enabled!=='boolean'||!Array.isArray(state.accounts)||state.accounts.some((a:Account)=>!a?.id||!a.label||!['connected','expired'].includes(a.status)||!a.settings))throw Error('Unable to verify connection status.')
  return state
 },
 async execute(provider,body,signal){
  if(!deployed)throw Error('Connection service is not configured.')
  const result=await request(provider,signal,body)
  if(result?.ok!==true)throw Error('The service did not confirm this request.')
  return result
 }
}
export function preferences(provider:Provider,domain=''){
 const raw=localStorage.getItem('integration:'+provider.id+':'+domain)
 return raw?JSON.parse(raw) as Settings:{}
}
export function normalizeStore(value:string){
 const domain=value.trim().toLowerCase()
 if(!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.myshopify\.com$/.test(domain))throw Error('Use a store domain such as studio.myshopify.com.')
 return domain
}
