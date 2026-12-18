import {useEffect,useState} from 'react'
import {rows,workspace} from './client'

// Keep selections across pages. Query IDs only, since pickers and detail views share metadata.
export function useMatches(table:string,snapshot:unknown,term:string,filters:object){
 const search=term.trim(),criteria=JSON.stringify(filters)
 const [result,set]=useState<{snapshot:unknown;search:string;criteria:string;ids:Set<string>}>()
 useEffect(()=>{
 if(!workspace||!snapshot||(!search&&criteria==='{}'))return
 let live=true
 const timer=setTimeout(async()=>{
 try{
 const ids=await rows<string>(table,{search,filters:JSON.parse(criteria),idsOnly:true})
 if(live)set({snapshot,search,criteria,ids:new Set(ids)})
 }catch(e){
 if(live)window.dispatchEvent(new CustomEvent('mockoo-batch',{detail:'Using loaded results. '+String(e)}))
 }
 },180)
 return ()=>{live=false;clearTimeout(timer)}
 },[table,snapshot,search,criteria])
 return result&&result.snapshot===snapshot&&result.search===search&&result.criteria===criteria?result.ids:undefined
}
