import {useEffect,useState} from 'react'
import {artworkRepository as art} from '../artworks/repository'
import {templateRepository as psd} from '../templates/repository'
import {generatorRepository as generated} from '../generator/repository'
import {findCopies} from '../generated/library'
import {artworkSize} from '../artworks/types'

async function usage(){
 const [assets,templates,{outputs},cache]=await Promise.all([art.list(),psd.list(),generated.load(),art.previewCache()])
 const originals=templates.filter(t=>!t.sample)
 const copies=await findCopies(outputs)
 const sizes=[originals.reduce((n,t)=>n+t.fileSize,0),assets.artworks.reduce((n,a)=>n+a.size,0),outputs.reduce((n,o)=>n+o.blob.size,0),cache]
 return {sizes,total:sizes.reduce((a,b)=>a+b,0),copies}
}
export default function Storage(){
 const [stats,set]=useState<Awaited<ReturnType<typeof usage>>>(),[error,fail]=useState(''),[busy,wait]=useState(false)
 async function load(clear=false){
 wait(true);fail('')
 try{if(clear)await art.previewCache(Infinity);set(await usage())}catch(e){fail(String(e))}finally{wait(false)}
 }
 useEffect(()=>{void load()},[])
 if(error)return <p role="alert">{error} <button type="button" onClick={()=>load()}>Retry</button></p>
 if(!stats)return <p>Measuring workspace files…</p>
 return <><h3>{artworkSize(stats.total)} in this workspace</h3>
 <div className="pref-bar">{stats.sizes.map((n,i)=><span key={i} style={{width:n/Math.max(1,stats.total)*100+'%'}}/>)}</div>
 {['PSD templates','Original artworks','Generated mockups','Cached previews'].map((label,i)=><div className="pref-size" key={label}><span>{label}</span>{artworkSize(stats.sizes[i])}</div>)}
 <p>File sizes exclude database overhead and sample PSD scenes. Clearing cached previews removes only temporary artwork previews; PSD templates, their saved configurations and source files, original artwork files, and generated mockups are retained.</p>
 <button type="button" className="button secondary" disabled={!stats.sizes[3]||busy} onClick={()=>load(true)}>Clear cached previews</button>
 <h3>Duplicate files</h3><p>Artwork imports already check for duplicates. {stats.copies.copies.size} extra mockup copies use {artworkSize(stats.copies.extra)}.</p><a href="#/generated">Review duplicates in Generated Mockups →</a></>
}
