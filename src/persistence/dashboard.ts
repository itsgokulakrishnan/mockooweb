import {useEffect,useState} from 'react'
import {request,workspace,download} from './client'
import {flushed} from './state'
import type {LibraryTemplate} from '../features/templates/types'
import type {GenerationJob,GeneratedMockup} from '../features/generator/model'
export type Mockup={id:string;name:string;url:string;project:string;time:string}
type Summary={stats:number[];recent:number[];templates:LibraryTemplate[];jobs:(GenerationJob&{time:string})[]}
export function useDashboard(page:string,period:string,search:string){
 const [data,set]=useState<Summary&{mockups:Mockup[]}>({stats:[],recent:[],templates:[],jobs:[],mockups:[]})
 const [error,fail]=useState('')
 useEffect(()=>{
 if(!workspace||page!=='Dashboard')return
 const urls:string[]=[]
 let live=true
 const timer=setTimeout(async()=>{
 try{
 await flushed()
 const summary:Summary&{outputs:(GeneratedMockup&{file:string})[]}=await request('overview',{days:period.includes('7')?7:30,search})
 const mockups=await Promise.all(summary.outputs.map(async m=>{
 const blob=await download(m.file)
 const url=live?URL.createObjectURL(blob):''
 urls.push(url)
 return {id:m.id,url,name:m.filename,project:m.artworkName,time:new Date(m.createdAt).toLocaleDateString()}
 }))
 if(live){set({...summary,mockups});fail('')}
 }catch(e){if(live)fail(String(e))}
 },150)
 return ()=>{live=false;clearTimeout(timer);urls.forEach(url=>URL.revokeObjectURL(url))}
 },[page,period,search])
 return {...data,error}
}
