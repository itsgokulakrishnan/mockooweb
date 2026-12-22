import {useMatches} from '../../persistence/search'
import {usePages} from '../../persistence/pagination'
import {state as localStorage} from '../../persistence/state'
import {read as preferences} from '../settings/preferences'
import {useEffect,useState,useRef} from 'react'
import {Folder,Plus,LayoutGrid,List,Download,Layers,Sparkles,Search,ArrowLeft} from 'lucide-react'
import {generatorRepository as repo} from '../generator/repository'
import type {GenerationJob} from '../generator/model'
import {defaultExport,safePart,validateExport,type Project,type ExportSettings} from '../generator/model'
import {artworkRepository as ar} from '../artworks/repository'
import {templateRepository as tr} from '../templates/repository'
import ArtworkImage from '../artworks/ArtworkImage'
import TemplateThumbnail from '../templates/TemplateThumbnail'
import {OutputImage} from '../generator/OutputPanel'
import BulkPicker from '../bulk/BulkPicker'
import Results from '../bulk/Results'
import {restoreDraft} from '../bulk/model'
import {buildZip,downloadBlob} from '../generator/zip'
import Bulk from '../bulk/Bulk'
import Generator from '../generator/MockupGenerator'
import './projects.css'

async function load(){
 const [assets,templates,stored]=await Promise.all([ar.list(),tr.list(),repo.load()])
 return {...assets,templates,...stored}
}
type Data=Awaited<ReturnType<typeof load>>
const tabs=['Overview','Artworks','Templates','Generated Mockups','Activity']
const date=(at:string)=>new Date(at).toLocaleDateString(undefined,{timeZone:preferences().timezone,month:'short',day:'numeric',year:'numeric'})
function contents(p:Project,data:Data){
 const outputs=data.outputs.filter(o=>o.projectId===p.id)
 const arts=data.artworks.filter(a=>p.artworkIds?.includes(a.id)||outputs.some(o=>o.artworkId===a.id))
 const scenes=data.templates.filter(t=>p.templateIds?.includes(t.id)||outputs.some(o=>o.templateId===t.id))
 const modified=[p.updatedAt||p.createdAt,...outputs.map(o=>o.createdAt)].sort().pop()!
 return {arts,scenes,outputs,modified}
}
async function archive(p:Project,data:Data){
 const {arts,scenes,outputs}=contents(p,data)
 const files:{name:string;blob:import('../../persistence/files').ImageFile}[]=[],missing:string[]=[]
 for(const a of arts)files.push({name:'Artworks/'+safePart(a.fileName),blob:await ar.original(a.id)})
 for(const t of scenes){
 const file=(await tr.get(t.id))?.file
 if(file)files.push({name:'Templates/'+safePart(t.fileName),blob:file})
 else if(t.sample)missing.push(t.name)
 else throw Error('Missing original PSD for '+t.name)
 }
 for(const o of outputs){
 const group=data.groups.find(g=>o.collectionIds?.includes(g.id))
 files.push({name:'Mockups/'+(group?safePart(group.name)+'/':'')+safePart(o.filename),blob:o.blob})
 }
 files.push({name:'project.json',blob:new Blob([JSON.stringify({project:p,artworks:arts,templates:scenes,outputs:outputs.map(({blob,...rest})=>rest),sampleScenesWithoutPSD:missing},null,2)])})
 downloadBlob(await buildZip(files,true),safePart(p.name)+'.zip')
 return missing.length?'ZIP includes sample metadata only for '+missing.length+' scenes without PSD files.':'Project ZIP prepared.'
}
export default function Projects({id,notice,dirty,search}:{id:string;notice:(s:string)=>void;dirty:(b:boolean)=>void;search:string}){
 const [data,setData]=useState<Data>(),[error,fail]=useState(''),[q,query]=useState(''),[status,filter]=useState('All statuses'),[sort,order]=useState('Last modified'),[list,view]=useState(false)
 const [tab,open]=useState(tabs[0]),[picker,pick]=useState<'artworks'|'templates'>(),[editor,launch]=useState(''),[selected,choose]=useState<string[]>([])
 const [action,ask]=useState(''),dialog=useRef<HTMLDialogElement>(null)
 const [settings,configure]=useState<ExportSettings>(defaultExport)
 const [busy,wait]=useState(false)
 async function refresh(){setData(await load())}
 useEffect(()=>{refresh().catch(e=>fail(String(e)))},[])
 useEffect(()=>{if(action)dialog.current?.showModal();else dialog.current?.close()},[action])
 async function run(fn:()=>Promise<void>){wait(true);fail('');try{await fn();await refresh();ask('')}catch(e){fail(String(e))}finally{wait(false)}}
 const matching=useMatches('projects',data,q||search,{archived:status==='Archived'?true:undefined})
 const paginate=usePages(q,search,status,sort)
 if(!data)return <main>{error||'Loading projects…'}</main>
 const current=data.projects.find(x=>x.id===id)
 if(id&&!current)return <main><a href="#/projects">Back to Projects</a><p>Project unavailable.</p></main>
 const p=current||{id:'',name:'',createdAt:''} as Project
 const {arts,scenes,outputs,modified}=contents(p,data)
 const counts=[arts.length,scenes.length,outputs.length]
 const batch=restoreDraft(localStorage.getItem('batch-'+id))
 const jobs=batch?.jobs||[]
 const individual:GenerationJob[]=JSON.parse(localStorage.getItem('single-'+id)||'[]')
 const workspace={...p,artworkIds:arts.map(a=>a.id),templateIds:scenes.map(t=>t.id)}
 async function save(values:Partial<Project>,text:string,mode:'save'|'duplicate'='save'){
 const at=new Date().toISOString()
 const project={...workspace,...values,updatedAt:at,events:[{at,text},...(mode==='duplicate'?[]:p.events||[])]}
 await repo.changeProject(project,mode,id)
 if(batch&&id&&mode==='save'&&(values.settings||values.artworkIds||values.templateIds)){
 localStorage.setItem('batch-'+id,JSON.stringify({...batch,...values,status:'draft',jobs:[],batchId:''}))
 }
 if(!id||mode==='duplicate')location.hash='/projects/'+project.id
 }
 function form(f:FormData){
 const name=String(f.get('name')||'').trim(),fresh={name,id:crypto.randomUUID(),createdAt:new Date().toISOString(),archived:false}
 return run(async()=>{
 if(action==='Delete'){await repo.changeProject(p,'delete');localStorage.removeItem('batch-'+id);localStorage.removeItem('single-'+id);location.hash='/projects';return}
 if(action==='Link Shopify'){
 const store=String(f.get('store')).trim().toLowerCase(),kind=f.get('kind') as 'product'|'collection',external=String(f.get('external')).trim()
 if(!store||!external)throw Error('Enter the store domain and resource ID.')
 const links=p.links||[]
 if(links.some(l=>l.store===store&&l.id===external&&l.kind===kind))throw Error('Already linked.')
 return save({links:[...links,{store,kind,id:external}]},'Linked Shopify '+kind+' '+external)
 }
 if(!name)throw Error('Enter a name.')
 if(action==='Collection'){
 let group=data!.groups.find(g=>g.kind==='collection'&&g.name.toLowerCase()===name.toLowerCase())
 if(!group){group={id:crypto.randomUUID(),name,kind:'collection'};await ar.saveGroup(group)}
 await repo.saveOutputs(outputs.filter(o=>selected.includes(o.id)).map(o=>({...o,collectionIds:[...new Set([...(o.collectionIds||[]),group!.id])]})),id)
 return save({},'Added '+selected.length+' mockups to '+name)
 }
 if(action==='Rename')return save({name},'Renamed from '+p.name)
 return save(fresh,id?'Duplicated from '+p.name:'Project created',id?'duplicate':'save')
 })
 }
 const back=<a href="#/projects"><ArrowLeft size={15}/> All projects</a>
 if(editor)return <><div className="project-return"><button onClick={()=>{if(editor!=='bulk'&&!confirm('Leave the generator? Unsaved changes and outputs will be lost.'))return;launch('');refresh().catch(e=>fail(String(e)))}}>← Back to {p.name}</button></div>{editor==='bulk'?<Bulk project={workspace}/>:<Generator initialArtwork={editor.split(':')[1]} projectId={id} onNotice={notice} onDirtyChange={dirty}/>}</>
 const cards=data.projects.map(item=>({item,...contents(item,data)})).filter(({item})=>(!matching||matching.has(item.id))&&[q,search].every(v=>item.name.toLowerCase().includes(v.trim().toLowerCase()))&&(status==='All statuses'||!!item.archived===(status==='Archived'))).sort((a,b)=>sort==='Name'?a.item.name.localeCompare(b.item.name):sort==='Newest'?b.item.createdAt.localeCompare(a.item.createdAt):b.modified.localeCompare(a.modified))
 const cover=({arts:a,scenes:t,outputs:o}:ReturnType<typeof contents>)=><div className="pc-cover">{o.length?<OutputImage output={o[0]}/>:t.length?<TemplateThumbnail template={t[0]}/>:a.length?<ArtworkImage artwork={a[0]}/>:<Folder size={44} strokeWidth={1.4}/>}</div>
 const chosen=outputs.filter(o=>selected.includes(o.id))
 const linked=chosen.filter(o=>o.product&&p.links?.some(l=>l.kind==='product'&&l.store===o.product!.storeDomain.toLowerCase()&&l.id===o.product!.productId))
 const activity=[...(p.events||[{at:p.createdAt,text:'Project created'}]),...outputs.map(o=>({at:o.createdAt,text:'Generated '+o.filename}))].sort((a,b)=>b.at.localeCompare(a.at))
 const manage=(kind:'artworks'|'templates')=><button className="button secondary" disabled={p.archived} onClick={()=>pick(kind)}><Plus size={14}/> Add {kind}</button>
 return <main className="pc bulk">
 {error&&!action&&<p role="alert">{error}</p>}
 {!id?<><div className="br"><div><h1>Projects</h1><p>Organize artwork, templates and mockups by project.</p></div><button className="button primary" onClick={()=>ask('Create project')}><Plus size={16}/> New project</button></div>
 <div className="br pc-tools"><label><Search size={15}/><input placeholder="Search projects" value={q} onChange={e=>query(e.target.value)}/></label>
 <select aria-label="Status" value={status} onChange={e=>filter(e.target.value)}>{['All statuses','Active','Archived'].map(v=><option key={v}>{v}</option>)}</select>
 <select aria-label="Sort projects" value={sort} onChange={e=>order(e.target.value)}>{['Last modified','Newest','Name'].map(v=><option key={v}>{v}</option>)}</select>
 <button aria-label="Grid view" aria-pressed={!list} onClick={()=>view(false)}><LayoutGrid size={17}/></button><button aria-label="List view" aria-pressed={list} onClick={()=>view(true)}><List size={18}/></button></div>
 <div className={'pc-grid '+(list?'pc-list':'')}>{paginate(cards).page.map(c=><a key={c.item.id} href={'#/projects/'+c.item.id}>{cover(c)}<div><small>{c.item.archived?'Archived':'Active'} · {date(c.modified)}</small><h2>{c.item.name}</h2><p>{c.arts.length} artworks · {c.scenes.length} templates · {c.outputs.length} mockups</p></div></a>)}</div>
 {paginate(cards).controls}
 {!cards.length&&<section className="pc-empty"><Folder size={34}/><h2>{data.projects.length?'No matching projects':'Create your first project'}</h2><p>{data.projects.length?'Try another search or status.':'Choose assets from your libraries to build a workspace.'}</p>{!data.projects.length&&<button className="button secondary" onClick={()=>ask('Create project')}>Create project</button>}</section>}</>:<>
 {back}<div className="br pc-tools"><div><h1>{p.name}</h1><p>{p.archived?'Archived':'Active'} · Modified {date(modified)}</p></div>
 <button disabled={busy} onClick={()=>run(async()=>notice(await archive(workspace,data)))}><Download size={16}/> Download ZIP</button>
 <button className="button secondary" disabled={p.archived} onClick={()=>launch('bulk')}><Layers size={15}/> Bulk Generator</button><button className="button primary" disabled={p.archived} onClick={()=>launch('single')}><Sparkles size={15}/> Generate mockup</button></div>
 <div className="pc-tabs">{tabs.map((v,i)=><button key={v} aria-pressed={tab===v} onClick={()=>open(v)}>{v} {counts[i-1]}</button>)}</div>
 {tab==='Overview'&&<>
 <section className="pc-info">{cover({arts,scenes,outputs,modified})}<div><h2>Project assets</h2><p>{arts.length} artworks · {scenes.length} templates · {outputs.length} generated mockups</p><div className="br">{manage('artworks')}{manage('templates')}</div>
 <h2>Generation progress</h2>{!!individual.length&&<p>Individual · {individual.filter(j=>j.status==='complete').length} of {individual.length} rendered · {individual.filter(j=>j.status==='failed').length} failed</p>}<p>{jobs.length?batch?.status+' · '+jobs.filter(j=>j.status==='complete').length+' of '+jobs.length+' completed · '+jobs.filter(j=>j.status==='failed').length+' failed':'No batch jobs yet'}</p>
 {!!jobs.length&&<progress max={jobs.length} value={jobs.filter(j=>j.status==='complete').length}/>}</div></section>
 <section><div className="br"><h2>Export defaults</h2><button onClick={()=>{configure(p.settings||preferences().output);ask('Export settings')}}>Edit settings</button></div>
 <p>{(p.settings||preferences().output).format} · {p.settings?.backgroundRatio&&p.settings.backgroundRatio!=='original'?p.settings.backgroundRatio+' background':p.settings?.size==='custom'?p.settings.width+' × '+p.settings.height:'Original resolution'} · {(p.settings||preferences().output).pattern}</p></section>
 <section><div className="br"><h2>Shopify</h2><button onClick={()=>ask('Link Shopify')}>Link product or collection</button></div><p>Local references only. Product links enable review for matching outputs.</p>
 {p.links?.map((l,i)=><div className="br" key={i}><span>{l.store} · {l.kind} {l.id}</span><button onClick={()=>run(()=>save({links:p.links?.filter(x=>x!==l)},'Unlinked '+l.id))}>Unlink</button></div>)}</section>
 <section className="br"><h2>Manage project</h2><button onClick={()=>ask('Rename')}>Rename</button><button onClick={()=>ask('Duplicate')}>Duplicate</button><button onClick={()=>run(()=>save({archived:!p.archived},p.archived?'Restored':'Archived'))}>{p.archived?'Restore':'Archive'}</button><button onClick={()=>ask('Delete')}>Delete</button></section></>}
 {(tab==='Artworks'||tab==='Templates')&&<section><div className="br"><h2>{tab}</h2>{manage(tab==='Artworks'?'artworks':'templates')}</div><div className="pc-grid">{(tab==='Artworks'?arts:scenes).map(x=><article key={x.id}><div className="pc-cover">{'hash' in x?<ArtworkImage artwork={x}/>:<TemplateThumbnail template={x}/>}</div><strong>{x.name}</strong><p>{x.width} × {x.height}</p>{'hash' in x?<button onClick={()=>launch('single:'+x.id)} disabled={p.archived}>Generate with artwork</button>:<a href={'#/templates/'+x.id}>Configure</a>}</article>)}</div></section>}
 {tab==='Generated Mockups'&&<section><div className="br"><h2>{selected.length} selected</h2><button onClick={()=>choose(selected.length===outputs.length?[]:outputs.map(o=>o.id))}>Toggle all</button><button disabled={!chosen.length||p.archived} onClick={()=>ask('Collection')}>Add to collection</button></div>
 {!outputs.length&&<p>Saved mockups will appear here after rendering.</p>}
 <div className="pc-grid">{outputs.map(o=><article key={o.id}><label><div className="pc-cover"><OutputImage output={o}/></div><input type="checkbox" checked={selected.includes(o.id)} onChange={e=>choose(e.target.checked?[...selected,o.id]:selected.filter(x=>x!==o.id))}/>{o.filename}</label><p>{data.groups.filter(g=>o.collectionIds?.includes(g.id)).map(g=>g.name).join(', ')}</p></article>)}</div>
 {!!chosen.length&&<><p>{linked.length} selected outputs match linked Shopify products. Sample products cannot be published.</p><Results key={linked.map(o=>o.id).join()} outputs={linked} disabled={!!p.archived}/></>}</section>}
 {tab==='Activity'&&<section>{individual.map(j=><p key={j.id}>{j.templateName} · {j.stage} {j.error}</p>)}{jobs.map(j=><p key={j.id}>{arts.find(a=>a.id===j.artworkId)?.name} · {scenes.find(t=>t.id===j.templateId)?.name} · {j.stage} {j.error}</p>)}{activity.map((e,i)=><div className="br pc-event" key={i}><strong>{e.text}</strong><small>{new Date(e.at).toLocaleString()}</small></div>)}</section>}
 {picker&&<BulkPicker kind={picker} artworks={data.artworks} templates={data.templates} selected={picker==='artworks'?workspace.artworkIds:workspace.templateIds} onClose={()=>pick(undefined)} onApply={ids=>{const kind=picker;pick(undefined);run(()=>save(kind==='artworks'?{artworkIds:ids}:{templateIds:ids},'Updated '+kind+' selection'))}}/>}
 </>}
 <dialog ref={dialog} className="pc-dialog" onCancel={()=>ask('')}><h2>{action}</h2>
 {action&&<form key={action} onSubmit={e=>{e.preventDefault();if(action!=='Export settings')return void form(new FormData(e.currentTarget));const errors=validateExport(settings);if(errors.length)return fail(errors.join(' '));run(()=>save({settings},'Updated export defaults'))}}>
 {action==='Delete'?<p>Delete {p.name}? Originals stay in their libraries and outputs move to Generated Mockups.</p>:action==='Link Shopify'?<>
 <label>Store domain<input required name="store" placeholder="shop.myshopify.com"/></label><select name="kind"><option>product</option><option>collection</option></select><label>Shopify ID<input required name="external"/></label></>:action==='Export settings'?<>
 <label>Format<select value={settings.format} onChange={e=>configure({...settings,format:e.target.value as ExportSettings['format']})}><option>JPEG</option><option>PNG</option><option>WebP</option></select></label>
 <label>Resolution<select value={settings.size} onChange={e=>configure({...settings,size:e.target.value==='source'?'source':'custom',backgroundRatio:'original'})}><option value="source">Original PSD</option><option value="custom">Custom pixels</option></select></label>
 <label>Background ratio<select value={settings.backgroundRatio||'original'} onChange={e=>configure({...settings,size:'source',backgroundRatio:e.target.value as NonNullable<ExportSettings['backgroundRatio']>})}><option value="original">Original</option><option value="portrait">Portrait · 4:5</option><option value="square">Square · 1:1</option><option value="landscape">Landscape · 4:3</option></select></label>
 {(['width','height','quality'] as const).filter(k=>k==='quality'?settings.format!=='PNG':settings.size==='custom').map(k=><label key={k}>{k}<input type="number" value={settings[k]} onChange={e=>configure({...settings,[k]:+e.target.value})}/></label>)}
 <label>Filename pattern<input required value={settings.pattern} onChange={e=>configure({...settings,pattern:e.target.value})}/></label><p>{'{artwork} · {template} · {index}'}</p></>:<label>{action==='Collection'?'Existing or new collection':'Project name'}<input name="name" list={action==='Collection'?'collections':undefined} required maxLength={80} defaultValue={action==='Rename'?p.name:action==='Duplicate'?p.name+' copy':''}/><datalist id="collections">{data.groups.filter(g=>g.kind==='collection').map(g=><option key={g.id}>{g.name}</option>)}</datalist></label>}
 {error&&<p role="alert">{error}</p>}<div className="br"><button type="button" onClick={()=>{ask('');fail('')}}>Cancel</button><button className="button primary" disabled={busy}>{action==='Delete'?'Delete project':'Save'}</button></div></form>}</dialog>
 </main>
}
