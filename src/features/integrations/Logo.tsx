import {Cloud} from 'lucide-react'
import type {Provider} from './service'
export default function Logo({id}:{id:Provider['id']}){
 return <span aria-hidden="true" className={'integration-logo '+id}>
 {id==='cloud'?<Cloud size={26}/>:id==='photoshop'?<b>Ps</b>:
 <svg viewBox="0 0 40 40" width="35" height="35">
 {id==='shopify'&&<><path stroke="#80ac36" strokeWidth="1.8" fill="none" d="M10 14C12 -1 23 -1 22 13M15 13C16 0 26 0 26 10"/><path fill="#95bf47" d="M6 12L26 6L33 10L37 36L26 39L3 34Z"/><path fill="#5e8e3e" d="M26 6L30 10H34L37 36L26 39Z"/><path fill="white" d="M22 13L21 18C16 16 14 19 18 21C26 26 19 37 10 30L11 26C15 29 18 27 14 24C7 19 14 11 22 13Z"/></>}
 {id==='photopea'&&<path fill="none" stroke="white" strokeWidth="3.7" strokeLinecap="round" d="M7 35V19a13 13 0 1 1 13 13 7 7 0 1 1 7-7M14 32V19a6 6 0 1 1 6 6"/>}
 {id==='drive'&&<><path fill="#0f9d58" d="M1 27L14 4H26L13 27Z"/><path fill="#fbbc04" d="M14 4H26L39 27H27Z"/><path fill="#4285f4" d="M1 27H39L33 37H7Z"/><path fill="#188038" d="M1 27H13L7 37Z"/><path fill="#ea4335" d="M27 27H39L33 37Z"/><path fill="#0d652d" d="M14 4H26L20 14Z"/></>}
 {id==='dropbox'&&<path fill="#0665ff" d="M0 10L10 3L20 10L10 17ZM20 10L30 3L40 10L30 17ZM0 24L10 17L20 24L10 31ZM20 24L30 17L40 24L30 31ZM10 33L20 26L30 33L20 40Z"/>}
 </svg>}</span>
}
