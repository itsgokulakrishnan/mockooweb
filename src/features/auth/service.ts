import {browserOnly} from '../../persistence/mode'
import {account,hosted} from '../../persistence/supabase'
export const routes=['sign-in','sign-up','forgot-password','reset-password','verify-email'] as const
export type Page=typeof routes[number]
export type Action=Page|'resend'|'google'|'sign-out'
export type Session={id:string;email:string;verified:boolean}
export interface Auth {
 enabled:boolean
 session(signal:AbortSignal):Promise<Session|null>
 submit(action:Action,fields:Record<string,string|boolean>,signal:AbortSignal):Promise<void>
}
export const unavailable='Authentication is not configured for this workspace. No request was sent.'
const enabled=!browserOnly&&(import.meta as ImportMeta & {env?:Record<string,string>}).env?.VITE_AUTH_API==='true'
async function request(path:string,signal:AbortSignal,fields?:Record<string,string|boolean>){
 if(!enabled)throw Error(unavailable)
 const response=await fetch('/api/auth/'+path,{
  signal,credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
  headers:{Accept:'application/json',...(fields?{'Content-Type':'application/json','X-Mockoo-Request':'auth'}:{})},
  ...(fields?{method:'POST',body:JSON.stringify(fields)}:{})
 })
 if(path==='session'&&response.status===401)return null
 if(response.status===429)throw Error('Too many attempts. Please wait before trying again.')
 if(response.status===401&&path==='sign-in')throw Error('Email or password is incorrect.')
 if(response.status===410)throw Error('This link has expired. Request a new email.')
 if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))throw Error('Unable to reach the account service. Please try again.')
 return response.json()
}
export const auth:Auth=hosted?account:{
 enabled,
 async session(signal){
  const data=await request('session',signal)
  if(data===null)return null
  const user=data?.user
  if(!user||typeof user.id!=='string'||!user.id||typeof user.email!=='string'||!user.email||typeof user.verified!=='boolean')throw Error('Could not verify your session.')
  return user
 },
 async submit(action,fields,signal){
  const result=await request(action,signal,fields)
  if(result?.ok!==true)throw Error('The account service could not confirm this request.')
  if(action==='google'){
   if(typeof result.redirect!=='string')throw Error('Google sign-in is unavailable.')
   const url=new URL(result.redirect)
   if(url.origin!=='https://accounts.google.com'||url.username||url.password)throw Error('Invalid sign-in destination.')
   location.assign(url.href)
  }
 }
}
