import {browserOnly} from './mode'
import type {Auth} from '../features/auth/service'
const env=(import.meta as ImportMeta & {env?:Record<string,string>}).env
const url=env?.VITE_SUPABASE_URL
const key=env?.VITE_SUPABASE_PUBLISHABLE_KEY
export const hosted=!browserOnly&&Boolean(url&&key)
async function create(){
 const {createClient}=await import('@supabase/supabase-js')
 const storage={
 getItem:(key:string)=>sessionStorage.getItem(key)??localStorage.getItem(key),
 setItem(key:string,value:string){
 const persistent=localStorage.getItem(key)!==null||sessionStorage.getItem('mockoo-remember')==='yes'
 ;(persistent?localStorage:sessionStorage).setItem(key,value)
 },
 removeItem(key:string){sessionStorage.removeItem(key);localStorage.removeItem(key)}
 }
 return createClient(url!,key!,{auth:{flowType:'pkce',storage}})
}
let pending:ReturnType<typeof create>|undefined
const client=()=>pending??=create()
export async function token(){
 if(!hosted)return ''
 const {data}=await (await client()).auth.getSession()
 if(!data.session)throw Error('Sign in required')
 return data.session.access_token
}
export async function uploadSignedFile(path:string,uploadToken:string,file:Blob){
 const {error}=await (await client()).storage.from('mockoo').uploadToSignedUrl(path,uploadToken,file,{contentType:file.type||'application/octet-stream'})
 if(error)throw error
}
export const account:Auth={
 enabled:true,
 async session(){
 const {auth}=await client()
 if(!(await auth.getSession()).data.session)return null
 const {data,error}=await auth.getUser()
 if(error)throw error
 return {id:data.user.id,email:data.user.email||'',verified:!!data.user.email_confirmed_at}
 },
 async submit(action,fields){
 const {auth}=await client(),email=String(fields.email||''),password=String(fields.password||'')
 if(action==='google'||action==='sign-in')sessionStorage.setItem('mockoo-remember',fields.remember?'yes':'no')
 const redirectTo=location.origin+'/'
 const result=await (async()=>{
 switch(action){
 case 'sign-in':return auth.signInWithPassword({email,password})
 case 'sign-up':return auth.signUp({email,password,options:{emailRedirectTo:redirectTo}})
 case 'google':return auth.signInWithOAuth({provider:'google',options:{redirectTo}})
 case 'sign-out':return auth.signOut()
 case 'forgot-password':return auth.resetPasswordForEmail(email,{redirectTo})
 case 'resend':return auth.resend({type:'signup',email})
 case 'verify-email':return auth.verifyOtp({type:'email',token_hash:String(fields.token)})
 case 'reset-password':{
 const verified=await auth.verifyOtp({type:'recovery',token_hash:String(fields.token)})
 if(verified.error)throw verified.error
 return auth.updateUser({password})
 }
 }
 })()
 if(result.error)throw result.error
 }
}
