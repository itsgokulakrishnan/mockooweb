import {browserOnly} from './mode'
import {state} from './state'
import {artworkRepository} from '../features/artworks/repository'
import {templateRepository} from '../features/templates/repository'
import {generatorRepository} from '../features/generator/repository'
import {useEffect,useState} from 'react'
import {request,workspace,download} from './client'
import {flushed} from './state'
import type {LibraryTemplate} from '../features/templates/types'
import type {GenerationJob,GeneratedMockup} from '../features/generator/model'
export type Mockup={id:string;name:string;url:string;project:string;time:string}
type Summary={stats:number[];recent:number[];templates:LibraryTemplate[];jobs:(GenerationJob&{time:string})[]}
async function browserSummary(days:number,search:string){
 const [{artworks},templates,{outputs}]=await Promise.all([artworkRepository.list(),templateRepository.list(),generatorRepository.load()])
 const since=Date.now()-days*86400000
 const groups=[outputs,templates,artworks]
 const jobs=Object.keys(state).filter(key=>key.startsWith('single-')).flatMap(key=>JSON.parse(state.getItem(key)||'[]') as (GenerationJob&{time:string})[])
 const stats=[...groups.map(group=>group.length),jobs.filter(job=>['queued','processing'].includes(job.status)).length]
 const recent=groups.map(group=>group.filter(item=>Date.parse(item.createdAt)>=since).length)
 const newest=<T extends {createdAt:string}>(items:T[])=>items.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,4)
 const matches=(value:string)=>value.toLowerCase().includes(search.toLowerCase())
 return {stats,recent,jobs:jobs.slice(0,10),templates:newest(templates.filter(t=>matches(t.name))),
 outputs:newest(outputs.filter(o=>matches([o.filename,o.artworkName,o.templateName].join(' '))))}
}
export function useDashboard(page:string,period:string,search:string){
 const [data,set]=useState<Summary&{mockups:Mockup[]}>({stats:[],recent:[],templates:[],jobs:[],mockups:[]})
 const [error,fail]=useState('')
 useEffect(()=>{
 if((!workspace&&!browserOnly)||page!=='Dashboard')return
 const urls:string[]=[]
 let live=true
 const timer=setTimeout(async()=>{
 try{
 await flushed()
 const days=period.includes('7')?7:30
 const summary:Summary&{outputs:(GeneratedMockup&{file?:string})[]}=browserOnly?await browserSummary(days,search):await request('overview',{days,search})
 const mockups=await Promise.all(summary.outputs.map(async m=>{
 const blob=m.file?await download(m.file):m.blob as Blob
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
