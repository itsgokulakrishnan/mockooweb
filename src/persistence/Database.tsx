import {browserOnly} from './mode'
import {useContext,useEffect,useState,type ReactNode} from 'react'
import {WorkspaceUser} from '../features/auth/Access'
import {init} from './client'
import {migrate} from './migrate'
import {flushed,hydrate} from './state'
import {token} from './supabase'
let boot:Promise<void>|undefined,who=''
function start(user:string){
 if(boot&&who===user)return boot
 who=user
 return boot=(async()=>{
 if(browserOnly)return
 await flushed()
 const db=await init(token)
 if(user!==(db.hosted?'account:'+db.user:'local'))throw Error('Workspace identity mismatch.')
 await migrate()
 await hydrate()
 })()
}
export default function Database({children}:{children:ReactNode}){
 const user=useContext(WorkspaceUser)
 const [error,fail]=useState(''),[ready,show]=useState('')
 useEffect(()=>{
 let live=true
 start(user).then(()=>{if(live)show(user)}).catch(e=>{if(live)fail(String(e))})
 const handler=(e:Event)=>fail((e as CustomEvent<string>).detail)
 window.addEventListener('database-error',handler)
 return ()=>{live=false;window.removeEventListener('database-error',handler)}
 },[user])
 if(error)return <main role="alert"><h2>Workspace storage unavailable</h2><p>{error}</p><button className="button secondary" onClick={()=>location.reload()}>Reload workspace</button></main>
 return ready===user?<>{children}</>:<main>Opening workspace…</main>
}
