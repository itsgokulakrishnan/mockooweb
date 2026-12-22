import {useMatches} from '../../persistence/search'
import {usePages} from '../../persistence/pagination'
import {read as preferences} from '../settings/preferences'
import {useEffect,useRef,useState} from 'react'
import {Image,LayoutGrid,List,Plus,Download,Expand,X,Minus,ChevronLeft,ChevronRight,HardDrive} from 'lucide-react'
import {generatorRepository as repo} from '../generator/repository'
import {safePart,type GeneratedMockup as Output} from '../generator/model'
import {OutputImage} from '../generator/OutputPanel'
import {downloadBlob,buildZip} from '../generator/zip'
import {outputPath} from '../bulk/model'
import Results from '../bulk/Results'
import Generator from '../generator/MockupGenerator'
import {artworkSize} from '../artworks/types'
import {findCopies,day} from './library'
import './generated.css'

type Data=Awaited<ReturnType<typeof repo.load>>
const initial={Project:'',Artwork:'',Template:'',Category:'',Shopify:'',Review:'',From:'',Through:'',query:''}
const status=(o:Output)=>o.sync||'Not Published'
const review=(o:Output)=>o.review||'In review'
const download=(o:Output)=>downloadBlob(o.blob,o.filename)
export default function Generated({search,dirty,notice}:{search:string;dirty:(v:boolean)=>void;notice:(s:string)=>void}){
 const [data,load]=useState<Data>(),[error,fail]=useState(''),[busy,wait]=useState(false)
 const [filters,filter]=useState(initial),[sort,order]=useState('Newest'),[group,by]=useState('Ungrouped'),[list,view]=useState(preferences().view==='list')
 const [ids,select]=useState<string[]>([]),[modal,open]=useState(''),[focus,look]=useState(''),[zoom,scale]=useState(100)
 const [editing,edit]=useState<Output>(),[duplicates,scan]=useState<Awaited<ReturnType<typeof findCopies>>>(),[onlyCopies,only]=useState(false)
 const dialog=useRef<HTMLDialogElement>(null),unsaved=useRef(false)
 async function refresh(){try{load(await repo.load());fail('')}catch(e){fail(String(e))}}
 useEffect(()=>{void refresh()},[])
 useEffect(()=>{if(modal)dialog.current?.showModal();else dialog.current?.close()},[modal])
 useEffect(()=>{let live=true;scan(undefined)
 if(data)findCopies(data.outputs).then(r=>{if(live)scan(r)}).catch(()=>{if(live)fail('Could not compare file contents. Duplicate detection unavailable.')})
 return ()=>{live=false}},[data])
 function reset(){select([]);open('');fail('')}
 async function run(fn:()=>Promise<void>){wait(true);try{await fn();reset();await refresh()}catch(e){fail(String(e))}finally{wait(false)}}
 const matching=useMatches('outputs',data,filters.query||search,{projectId:filters.Project==='none'?undefined:filters.Project||undefined,artworkId:filters.Artwork||undefined,templateId:filters.Template||undefined,config:filters.Category?{category:filters.Category}:undefined})
 const paginate=usePages(filters,search,sort,group)
 if(!data)return <main>{error?<><p role="alert">{error}</p><button onClick={refresh}>Retry</button></>:'Loading generated mockups…'}</main>
 if(editing)return <><div className="project-return"><button onClick={()=>{if(unsaved.current&&!confirm('Discard unsaved changes and return to the library?'))return;edit(undefined);reset();void refresh()}}>← Generated Mockups</button> · Regenerating {editing.filename} with its original sources</div><Generator sourceOutput={editing} onNotice={notice} onDirtyChange={track}/></>
 function track(v:boolean){unsaved.current=v;dirty(v)}
 const {projects,outputs}=data
 const project=(o:Output)=>projects.find(p=>p.id===o.projectId)?.name||'No project'
 const fields={Project:(o:Output)=>o.projectId||'none',Artwork:(o:Output)=>o.artworkId,Template:(o:Output)=>o.templateId,Category:(o:Output)=>o.config.category,Shopify:status,Review:review}
 type Field=keyof typeof fields
 const keys=Object.keys(fields) as Field[]
 const label=(k:Field,o:Output)=>k==='Project'?project(o):k==='Artwork'?o.artworkName:k==='Template'?o.templateName:fields[k](o)
 const rows=outputs.filter(o=>(!matching||matching.has(o.id))&&keys.every(k=>!filters[k]||fields[k](o)===filters[k])&&(!onlyCopies||duplicates?.matches.has(o.id))&&(!filters.From||day(o.createdAt)>=filters.From)&&(!filters.Through||day(o.createdAt)<=filters.Through)&&[search,filters.query].every(q=>[o.filename,o.artworkName,o.templateName,o.product?.name,o.product?.sku,project(o)].join(' ').toLowerCase().includes(q.trim().toLowerCase()))).sort((a,b)=>sort==='Name'?a.filename.localeCompare(b.filename):sort==='Largest'?b.blob.size-a.blob.size:(sort==='Newest'?1:-1)*b.createdAt.localeCompare(a.createdAt))
 const groups=new Map<string,Output[]>()
 for(const o of rows){
 const key=group==='Artwork'?o.artworkId:group==='Project'?o.projectId||'':group==='Product'?JSON.stringify([o.product?.storeDomain,o.product?.productId]):''
 const items=groups.get(key)||[];items.push(o);groups.set(key,items)
 }
 const visible=Array.from(groups.values()).flat(),chosen=visible.filter(o=>ids.includes(o.id)),first=chosen[0]
 const resultsPage=paginate(visible)
 const current=visible.find(o=>o.id===focus),index=visible.indexOf(current!)
 function preview(o:Output){look(o.id);scale(100);open('Preview')}
 function step(n:number){preview(visible[(index+n+visible.length)%visible.length])}
 function change(k:keyof typeof initial,v:string){filter({...filters,[k]:v});select([])}
 function update(values:Partial<Output>){return run(()=>repo.editOutputs(chosen.map(o=>o.id),o=>({...o,...values})))}
 function action(name:string){
 if(name==='Regenerate'){open('');edit(first);return}
 if(name==='Download')return download(first)
 if(name==='Duplicate')return run(async()=>{await repo.saveOutputs([{...first,id:crypto.randomUUID(),filename:first.filename.replace(/(\.[^.]+)$/,'-copy$1'),bulkKey:undefined,sync:undefined,review:undefined,mediaId:undefined}],first.projectId)})
 open(name)
 }
 function submit(form:FormData){
 const value=String(form.get('value')||'').trim()
 if(modal==='Rename'){if(!value)return fail('Enter a filename.');return update({filename:safePart(value)+'.'+(first.format==='JPEG'?'jpg':first.format.toLowerCase())})}
 if(modal==='Delete')return run(()=>repo.editOutputs(chosen.map(o=>o.id),()=>null))
 if(modal==='Move')return run(async()=>{await repo.saveOutputs(chosen,value||null)})
 if(modal==='Download ZIP')return run(async()=>{const zip=await buildZip(chosen.map(o=>({name:value==='Project'?safePart(project(o))+'/'+o.filename:outputPath(o,value==='Product'?'product':'artwork'),blob:o.blob})),true);downloadBlob(zip,'generated-mockups.zip')})
 }
 const eligible=chosen.filter(o=>o.review==='Approved'&&o.product&&!o.sampleProduct&&o.sync!=='Published')
 const total=outputs.reduce((n,o)=>n+o.blob.size,0)
 return <main className="bulk pc gm">
 <div className="br"><div><h1>Generated Mockups</h1><p>Review, organize and publish your saved renders.</p></div>
 <button onClick={()=>open('Storage')}><HardDrive size={16}/>{artworkSize(total)} · Storage</button>
 <button className="button primary" onClick={()=>location.hash='/generator'}><Plus size={16}/> Generate mockup</button></div>
 {error&&!modal&&<p role="alert">{error}</p>}
 {!outputs.length?<section className="pc-empty"><Image size={38}/><h2>No saved mockups yet</h2><p>Save a render from Mockup Generator or complete a batch to see it here.</p><a className="button secondary" href="#/bulk">Open Bulk Generator</a></section>:<>
 <div className="br pc-tools"><label><input placeholder="Search files, products or SKUs" value={filters.query} onChange={e=>change('query',e.target.value)}/></label>
 <select aria-label="Group by" value={group} onChange={e=>by(e.target.value)}>{['Ungrouped','Artwork','Product','Project'].map(k=><option key={k} value={k}>{k==='Ungrouped'?k:'Group by '+k}</option>)}</select>
 <select aria-label="Sort mockups" value={sort} onChange={e=>order(e.target.value)}>{['Newest','Oldest','Name','Largest'].map(k=><option key={k}>{k}</option>)}</select>
 <button aria-label="Grid view" aria-pressed={!list} onClick={()=>view(false)}><LayoutGrid size={18}/></button><button aria-label="List view" aria-pressed={list} onClick={()=>view(true)}><List size={18}/></button></div>
 <div className="gm-filters">{keys.map(k=><select aria-label={k} key={k} value={filters[k]} onChange={e=>change(k,e.target.value)}><option value="">{k}</option>{Array.from(new Map(outputs.map(o=>[fields[k](o),label(k,o)]))).map(([v,name])=><option key={v} value={v}>{name}</option>)}</select>)}
 {(['From','Through'] as const).map(k=><label key={k}>{k}<input type="date" value={filters[k]} onChange={e=>change(k,e.target.value)}/></label>)}</div>
 <div className="br gm-bar"><label><input type="checkbox" checked={!!rows.length&&chosen.length===rows.length} onChange={e=>select(e.target.checked?rows.map(o=>o.id):[])}/>{chosen.length?chosen.length+' selected':rows.length+' mockups'}</label>
 <button aria-pressed={onlyCopies} onClick={()=>{only(!onlyCopies);select([])}}>Duplicates {duplicates?.matches.size}</button>
 <button onClick={()=>{filter(initial);only(false);select([])}}>Reset filters</button></div>
 {!!chosen.length&&<fieldset disabled={busy} className="br gm-actions">
 {chosen.length===1&&<button onClick={()=>preview(first)}>Preview</button>}
 <button onClick={()=>update({review:'Approved'})}>Approve</button><button onClick={()=>update({review:'Needs changes'})}>Request changes</button>
 {[...(chosen.length===1?['Rename',...(first.sourceType==='image-scene'?[]:['Regenerate']),'Duplicate','Download']:[]),'Move','Download ZIP','Delete','Publish to Shopify'].map(k=><button key={k} onClick={()=>action(k)}>{k}</button>)}</fieldset>}
 {!rows.length&&<p>No matches. Try a different search or reset the filters.</p>}
 {resultsPage.controls}
 {Array.from(groups).filter(([,items])=>items.some(o=>resultsPage.page.includes(o))).map(([key,items])=><div key={key}>{group!=='Ungrouped'&&<h2>{group==='Artwork'?items[0].artworkName:group==='Project'?project(items[0]):items[0].product?.name||'No product'} · {items.length}</h2>}
 <div className={'gm-grid '+(list?'gm-list':'')}>{items.filter(o=>resultsPage.page.includes(o)).map(o=><article key={o.id} className={ids.includes(o.id)?'picked':''}>
 <button className="gm-image" onClick={()=>preview(o)}><OutputImage output={o}/></button>
 <input aria-label={'Select '+o.filename} type="checkbox" checked={ids.includes(o.id)} onChange={e=>select(e.target.checked?[...ids,o.id]:ids.filter(id=>id!==o.id))}/>
 <div><button onClick={()=>preview(o)}>{o.filename}</button><p>{o.width} × {o.height} · {o.format} · {artworkSize(o.blob.size)}</p>
 <small>{review(o)} · {status(o)} {duplicates?.matches.has(o.id)&&'· Duplicate'}</small></div>
 <button aria-label={'Download '+o.filename} onClick={()=>download(o)}><Download size={16}/></button>
 </article>)}</div></div>)}</>}
 <dialog className={modal==='Preview'?'gm-preview':'gm-dialog'} ref={dialog} onCancel={e=>busy?e.preventDefault():resetModal()} onKeyDown={e=>{if(current&&modal==='Preview'){if(e.key==='ArrowLeft')step(-1);if(e.key==='ArrowRight')step(1)}}}>
 <div className="br"><h2>{modal==='Preview'?current?.filename:modal}</h2><button disabled={busy} aria-label="Close" onClick={resetModal}><X size={19}/></button></div>
 {error&&<p role="alert">{error}</p>}
 {modal==='Preview'&&current&&<>
 <div className="gm-stage" key={current.id}><div style={{width:zoom+'%',height:zoom+'%'}}><OutputImage output={current}/></div></div>
 <div className="br"><button aria-label="Previous" onClick={()=>step(-1)}><ChevronLeft/></button>{index+1} / {visible.length}<button aria-label="Next" onClick={()=>step(1)}><ChevronRight/></button>
 <button aria-label="Zoom out" disabled={zoom<=50} onClick={()=>scale(zoom-25)}><Minus size={16}/></button><button onClick={()=>scale(100)}>{zoom}%</button><button aria-label="Zoom in" disabled={zoom>=400} onClick={()=>scale(zoom+25)}><Plus size={16}/></button>
 <button aria-label="Fullscreen" onClick={()=>{const el=dialog.current!;if(el.matches('.full'))el.classList.remove('full');else el.classList.add('full')}}><Expand size={16}/></button></div>
 <p>Artwork · {current.artworkName}　 {current.sourceType==='image-scene'?'Image scene':'PSD'} · {current.templateName}　 {current.config.category}　 {project(current)}</p>
 <p>{current.width} × {current.height} · {current.format} · {artworkSize(current.blob.size)} · {new Date(current.createdAt).toLocaleString(undefined,{timeZone:preferences().timezone})} · {review(current)} · {status(current)}</p>
 <div className="br"><button onClick={()=>download(current)}>Download</button>{current.sourceType!=='image-scene'&&<button onClick={()=>{select([current.id]);open('');edit(current)}}>Regenerate</button>}
 <button onClick={()=>run(()=>repo.editOutputs([current.id],o=>({...o,review:'Needs changes'})))}>Request changes</button>
 <button className="button primary" onClick={()=>run(()=>repo.editOutputs([current.id],o=>({...o,review:'Approved'})))}>Approve</button></div></>}
 {modal==='Storage'&&<><p>{outputs.length} files · {artworkSize(total)} of image data in this workspace</p><p>{duplicates?duplicates.copies.size+' extra copies · '+artworkSize(duplicates.extra)+' of duplicate content':'Checking files…'}</p>
 <button className="button secondary" disabled={!duplicates?.extra} onClick={()=>{filter(initial);only(true);select(Array.from(duplicates!.copies));open('')}}>Review extra copies</button></>}
 {modal==='Publish to Shopify'&&<><p>{eligible.length} of {chosen.length} selected images are eligible. Approve images linked to real Shopify products before publishing. Published images are excluded.</p>
 <Results key={eligible.map(o=>o.id).join()} outputs={eligible} disabled={busy} onSync={refresh}/></>}
 {first&&['Delete','Move','Rename','Download ZIP'].includes(modal)&&<form key={modal} onSubmit={e=>{e.preventDefault();void submit(new FormData(e.currentTarget))}}>
 {modal==='Delete'?<p>Delete {chosen.length} saved files ({artworkSize(chosen.reduce((n,o)=>n+o.blob.size,0))}) from this workspace? Artwork, templates and Shopify images will remain.</p>:modal==='Rename'?<label>Filename without extension<input name="value" required maxLength={90} defaultValue={first.filename.replace(/\.[^.]+$/,'')}/></label>:modal==='Move'?<label>Destination<select name="value"><option value="">No project</option>{projects.filter(p=>!p.archived).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>:<label>Organize by<select name="value" defaultValue={preferences().zip}><option>Artwork</option><option>Project</option><option>Product</option></select></label>}
 <button disabled={busy} className="button primary">{modal==='Delete'?'Confirm deletion':modal==='Download ZIP'?'Download':'Save'}</button></form>}
 </dialog></main>
 function resetModal(){open('');fail('');dialog.current?.classList.remove('full')}
}
