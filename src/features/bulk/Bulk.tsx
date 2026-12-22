import {download,workspace} from '../../persistence/client'
import {state as localStorage} from '../../persistence/state'
import {read as preferences} from '../settings/preferences'
import {useState,useEffect,useMemo,useRef} from 'react'
import {Layers,Images,Play,Upload,Eye,ShoppingBag,X,CloudDownload,CloudUpload} from 'lucide-react'
import {artworkRepository as ar,DuplicateArtworkError} from '../artworks/repository'
import {prepareArtwork} from '../artworks/import'
import {shopifyArtworkConnector as store} from '../artworks/shopify'
import type {Artwork,AssetGroup} from '../artworks/types'
import ArtworkImage from '../artworks/ArtworkImage'
import {templateRepository} from '../templates/repository'
import type {LibraryTemplate} from '../templates/types'
import TemplateThumbnail from '../templates/TemplateThumbnail'
import {generatorRepository as repo} from '../generator/repository'
import {backgroundCanvasSize,defaultExport,generatorConfig,type GeneratedMockup,type Project,type ExportSettings} from '../generator/model'
import {renderImageSceneMockup,renderMockup,blobDataUrl} from '../generator/render'
import {photopeaRenderer,type PsdRenderer} from '../studio/renderer'
import StudioPreview from '../studio/StudioPreview'
import {getStudioDocument} from '../studio/model'
import {listScenes} from '../scenes/repository'
import type {Scene} from '../scenes/model'
import SceneThumbnail from '../scenes/SceneThumbnail'
import {runBatch,type BatchControl} from './runner'
import {bulkFilename,compatibility,driveArtworkSelection,driveBatchReady,pairId,planBatch,renderSettings,restoreDraft,validateBulkSettings,type BulkDraft,type BulkJob} from './model'
import {bytesOf} from '../../persistence/files'
import {downloadDriveArtwork,uploadDriveMockup,type DriveArtwork,type DriveFolder} from '../integrations/drive'
import DriveFolderDialog from '../integrations/DriveFolderDialog'
import {providers,service} from '../integrations/service'
import BulkPicker from './BulkPicker'
import BulkScenePicker from './BulkScenePicker'
import {imageSceneTemplate,parseImageSceneTemplateId} from './imageSceneTemplate'
import Results from './Results'
import './bulk.css'

import type {Project as Workspace} from '../generator/model'
const initial:BulkDraft={version:1,artworkIds:[],templateIds:[],excluded:[],settings:defaultExport,destination:'',collectionId:'',groupBy:'artwork',jobs:[],batchId:'',status:'draft'}
const driveProvider=providers.find(provider=>provider.id==='drive')!
export default function Bulk({project,catalog,renderer=photopeaRenderer}:{project?:Workspace;catalog?:{key:string;assignments:Record<string,string[]>};renderer?:PsdRenderer}={}){
 const empty={...initial,settings:preferences().output,destination:preferences().project}
 const key=catalog?.key||(project?'batch-'+project.id:'mockoo.bulk.v1')
 const [all,setAll]=useState<Artwork[]>([]),[library,setLibrary]=useState<LibraryTemplate[]>([]),[projects,setProjects]=useState<Project[]>([]),[groups,setGroups]=useState<AssetGroup[]>([]),[outputs,setOutputs]=useState<GeneratedMockup[]>([])
 const [d,set]=useState(empty),[ready,init]=useState(false),[error,report]=useState(''),[busy,working]=useState(''),[page,turn]=useState(0)
 const [driveDialog,setDriveDialog]=useState<'import'|'output'|null>(null),[driveExporting,setDriveExporting]=useState(false),[driveExportStatus,setDriveExportStatus]=useState(''),[driveExportFailures,setDriveExportFailures]=useState<string[]>([])
 const [driveEnabled,setDriveEnabled]=useState(false),[driveConnected,setDriveConnected]=useState(false)
 const [imageScenes,setImageScenes]=useState<Scene[]>([]),[sceneError,setSceneError]=useState('')
 const [picker,pick]=useState<'templates'|'artworks'|'shopify'|'scenes'|null>(null),[preview,show]=useState(-1),[url,image]=useState(''),[scenePreviewUrl,setScenePreviewUrl]=useState(''),[previewError,setPreviewError]=useState('')
 const control=useRef<BatchControl|null>(null),dialog=useRef<HTMLDialogElement>(null)
 useEffect(()=>{let live=true
 Promise.all([ar.list(),templateRepository.list(),repo.load()]).then(([a,t,g])=>{
 if(!live)return
 setAll(a.artworks);setGroups(a.groups);setLibrary(t);setProjects(g.projects.filter(p=>!p.archived));setOutputs(g.outputs);if(!g.projects.some(p=>p.id===empty.destination&&!p.archived))empty.destination=''
 const saved=restoreDraft(localStorage.getItem(key))
 if(catalog){
 const artworkIds=Object.keys(catalog.assignments),templateIds=[...new Set(Object.values(catalog.assignments).flat())]
 const excluded=artworkIds.flatMap(id=>templateIds.filter(t=>!catalog.assignments[id].includes(t)).map(t=>pairId(id,t)))
 set({...empty,artworkIds,templateIds,excluded})
 }else if(project&&!saved)set({...empty,artworkIds:project.artworkIds||[],templateIds:project.templateIds||[],settings:project.settings||preferences().output,destination:project.id});else set(saved||{...empty,artworkIds:a.artworks.filter(x=>x.sample).slice(0,5).map(x=>x.id),templateIds:t.filter(x=>x.sample&&x.status==='Ready').map(x=>x.id)})
 init(true)
 }).catch(e=>report(String(e)))
 return ()=>{live=false;if(control.current)control.current.controller.abort()}
 },[])
 useEffect(()=>{const controller=new AbortController();service.inspect(driveProvider,controller.signal).then(status=>{if(!controller.signal.aborted){setDriveEnabled(status.enabled);setDriveConnected(status.accounts.some(account=>account.status==='connected'))}}).catch(()=>{if(!controller.signal.aborted){setDriveEnabled(false);setDriveConnected(false)}});return()=>controller.abort()},[])
 useEffect(()=>{let live=true;listScenes().then(setImageScenes).catch(error=>{if(live)setSceneError(error instanceof Error?error.message:'Could not load image scenes.')});return()=>{live=false}},[])
 useEffect(()=>{if(ready&&workspace?.role!=='viewer')try{localStorage.setItem(key,JSON.stringify(d))
 if(catalog&&d.jobs.length){
 const bySource=new Map<string,BulkJob[]>()
 for(const j of d.jobs){const list=bySource.get(j.artworkId)||[];list.push(j);bySource.set(j.artworkId,list)}
 for(const [source,jobs] of bySource)localStorage.setItem(key+'/'+source,JSON.stringify({...d,artworkIds:[source],excluded:[],jobs}))
 }}catch{report('This batch could not be saved. Check your workspace access.')}},[ready,d])
 const arts=useMemo(()=>all.filter(a=>d.artworkIds.includes(a.id)),[all,d.artworkIds])
 const ts=useMemo(()=>[
  ...library.filter(t=>d.templateIds.includes(t.id)),
  ...d.templateIds.flatMap(id=>{
   const reference=parseImageSceneTemplateId(id)
   if(!reference)return []
   const scene=imageScenes.find(item=>item.id===reference.sceneId)
   const template=scene&&imageSceneTemplate(scene,reference.zoneId)
   return template?[template]:[]
  })
 ],[library,d.templateIds,imageScenes])
 const driveBatch=d.driveMode||!!d.driveOutputFolder||arts.some(artwork=>artwork.source==='google-drive')
 const s=d.settings
 const plan=useMemo(()=>planBatch(arts,ts,d.excluded,s,d.destination?outputs.filter(o=>o.projectId===d.destination):outputs),[arts,ts,d.excluded,s,outputs,d.destination])
 const prior=new Map(d.jobs.map(j=>[j.key,j]))
 const jobs:BulkJob[]=plan.map(j=>j.outputId?j:prior.get(j.key)?.status==='complete'?j:prior.get(j.key)||j)
 const ids=new Set(jobs.map(j=>j.outputId)),results=outputs.filter(o=>ids.has(o.id))
 const failures=jobs.filter(j=>j.status==='failed'),pending=jobs.filter(j=>j.status==='pending'),active=jobs.find(j=>j.status==='processing')
 const running=d.status==='running',locked=running||!!busy||driveExporting
 function edit(values:Partial<BulkDraft>){report('');turn(0);set(old=>({...old,status:'draft',jobs:[],batchId:'',...values}))}
 function settings(values:Partial<ExportSettings>){edit({settings:{...s,...values}})}
 const sample=jobs[preview],art=arts.find(a=>a.id===sample?.artworkId),scene=ts.find(t=>t.id===sample?.templateId)
 const imageSceneTemplates=ts.filter(template=>template.imageScene)
 function templatePreview(template:LibraryTemplate){
  if(!template.imageScene)return <TemplateThumbnail template={template}/>
  const imageScene=imageScenes.find(item=>item.id===template.imageScene!.sceneId)
  return imageScene?<SceneThumbnail scene={imageScene}/>:<span>Scene unavailable</span>
 }
 useEffect(()=>{
  let live=true,previewUrl=''
  const controller=new AbortController()
   image('');setScenePreviewUrl('');setPreviewError('')
  if(art&&scene){
   dialog.current?.showModal()
   if(scene.imageScene){
    const imageScene=imageScenes.find(item=>item.id===scene.imageScene!.sceneId)
     if(!imageScene){const message='This image scene is unavailable. Choose it again from the Scene Library.';setPreviewError(message);report(message);return()=>{live=false}}
    renderImageSceneMockup({artwork:art,scene:imageScene,zoneId:scene.imageScene.zoneId,template:scene,config:generatorConfig(scene),settings:s,batchId:'preview',index:preview},()=>{},controller.signal)
     .then(async output=>{const blob=await bytesOf(output.blob);if(live){previewUrl=URL.createObjectURL(blob);setScenePreviewUrl(previewUrl)}})
      .catch(error=>{if(live){const message=error instanceof Error?error.message:'Could not preview this image scene.';setPreviewError(message);report(message)}})
    }else if(scene.sample){
    ar.preview(art.id).then(blobDataUrl).then(value=>{if(live)image(value)}).catch(error=>{if(live)report(error instanceof Error?error.message:'Could not load artwork preview.')})
    }else{
     renderMockup({artwork:art,template:scene,config:generatorConfig(scene),settings:renderSettings(s),batchId:'bulk-preview',index:preview,optimizeOutput:false},renderer,()=>{},controller.signal)
      .then(async output=>{const blob=await bytesOf(output.blob);if(live){previewUrl=URL.createObjectURL(blob);setScenePreviewUrl(previewUrl)}})
      .catch(error=>{if(live){const message=error instanceof Error?error.message:'Could not render this PSD preview.';setPreviewError(message);report(message)}})
   }
  }
  return()=>{live=false;controller.abort();if(previewUrl)URL.revokeObjectURL(previewUrl)}
  },[art,scene,imageScenes,s,preview,renderer])
 async function ingest(files?:File[]){
 const selected=new Set(d.artworkIds),errors:string[]=[]
 working('Importing…')
 try{
 if(files)for(const file of files)try{selected.add((await ar.put(await prepareArtwork(file,p=>working(file.name+' · '+p+'%')))).id)}catch(e){if(e instanceof DuplicateArtworkError)selected.add(e.artwork.id);errors.push(String(e))}
 else{const productIds=window.prompt('Shopify product IDs, separated by commas')?.split(',').map(x=>x.trim()).filter(Boolean);if(!productIds?.length)return
 const response=await store.importOriginals({productIds,includeExisting:true,syncNewProducts:false},new AbortController().signal);response.artworkIds.forEach(id=>selected.add(id))}
 setAll((await ar.list()).artworks);edit({artworkIds:[...selected]});report(errors.join(' '))
 }catch(e){report(String(e))}finally{working('')}
 }
 async function ingestDrive(files:DriveArtwork[]){
 const imported=new Set<string>(),errors:string[]=[]
 working('Importing from Google Drive…')
 try{
  for(const item of files)try{
   const blob=await downloadDriveArtwork(item.id)
   const file=new File([blob],item.name,{type:blob.type||item.mimeType})
   const prepared=await prepareArtwork(file,(percent,stage)=>working(item.name+' · '+stage+' · '+percent+'%'))
   prepared.artwork.source='google-drive'
   const saved=await ar.put(prepared);imported.add(saved.id)
  }catch(e){if(e instanceof DuplicateArtworkError)imported.add(e.artwork.id);else errors.push(item.name+': '+String(e))}
  setAll((await ar.list()).artworks)
  edit({artworkIds:driveArtworkSelection(d.artworkIds,[...imported]),driveMode:true})
  report(errors.join('\n'))
 }catch(e){report(String(e))}finally{working('')}
 }
 async function exportToDrive(){
 if(!d.driveOutputFolder||driveExporting)return
 setDriveExporting(true);setDriveExportFailures([]);setDriveExportStatus(`Exporting 0 of ${results.length} mockups…`)
 const failed:string[]=[];let completed=0
 try{
  for(const output of results){
   try{
    const blob=await bytesOf(output.blob)
    const originalName=(output.artworkFileName||output.artworkName).replace(/\.[^.]+$/,'')
    await uploadDriveMockup(d.driveOutputFolder.id,originalName||output.artworkName,output.id,output.filename,blob)
   }catch(e){failed.push(output.artworkName+' / '+output.filename+': '+(e instanceof Error?e.message:'Export failed.'))}
   completed++
   setDriveExportStatus(`Exporting ${completed} of ${results.length} mockups…`)
  }
  setDriveExportFailures(failed)
  setDriveExportStatus(`${results.length-failed.length} exported · ${failed.length} failed. Failed uploads can be retried safely.`)
 }finally{setDriveExporting(false)}
 }
 async function start(retry=false){
 if(control.current)return
 if(s.backgroundRatio&&s.backgroundRatio!=='original'&&ts.some(template=>template.imageScene))return report('Portrait, Square, and Landscape background ratios apply only to PSD templates. Choose Original for batches with image scenes.')
 if(s.backgroundRatio&&s.backgroundRatio!=='original'){
  const missing=ts.filter(template=>!template.imageScene&&!generatorConfig(template).backgroundLayerId)
  if(missing.length)return report('Select a PSD background image layer in Template Studio for: '+missing.map(template=>template.name).join(', ')+'.')
  const oversized=ts.filter(template=>!template.imageScene).find(template=>{const output=backgroundCanvasSize(template.width,template.height,s.backgroundRatio!);return output.width>12000||output.height>12000||output.width*output.height>60000000})
  if(oversized)return report(`The ${s.backgroundRatio} canvas for “${oversized.name}” exceeds export size limits. Choose Original or a smaller source PSD.`)
 }
 if(driveBatch&&!driveBatchReady(arts,ts,jobs))return report('Google Drive batches require exactly five different compatible templates or image scenes for every selected artwork.')
 const errors=validateBulkSettings(s)
 if(errors.length)return report(errors.join(' '))
 const jobsToRun=jobs.filter(job=>job.status==='pending'||retry&&['failed','cancelled'].includes(job.status))
 const requiresPsdRenderer=jobsToRun.some(job=>!ts.find(template=>template.id===job.templateId)?.imageScene)
 if(requiresPsdRenderer&&!renderer.connected)return report('Photopea is disconnected. Your plan is saved to your workspace. No PSD rendering jobs started.')
 if(requiresPsdRenderer){
  let latestArtworks:Artwork[]
  try{latestArtworks=(await ar.list()).artworks}catch(error){return report('Could not verify the selected artwork originals: '+(error instanceof Error?error.message:String(error)))}
  const latestById=new Map(latestArtworks.map(artwork=>[artwork.id,artwork]))
  const changedArtwork=arts.find(artwork=>jobsToRun.some(job=>job.artworkId===artwork.id)&&latestById.get(artwork.id)?.hash!==artwork.hash)
  if(changedArtwork)return report(`The original artwork “${changedArtwork.name}” changed or was deleted. Refresh your artwork selection before rendering.`)
 }
 try{
  for(const template of ts.filter(item=>item.imageScene)){
   if(!imageScenes.some(scene=>scene.id===template.imageScene!.sceneId))throw Error(`Image scene “${template.name}” is unavailable. Select it again from the Scene Library.`)
   const existing=await templateRepository.get(template.id)
   if(existing){if(existing.template.updatedAt!==template.updatedAt)await templateRepository.update([template])}
   else await templateRepository.add(template)
  }
 }catch(error){return report('Could not prepare the selected image scenes: '+(error instanceof Error?error.message:String(error)))}
 if(d.collectionId&&!groups.some(g=>g.id===d.collectionId))return report('Choose an existing collection.')
 const batchId=d.batchId||crypto.randomUUID()
 const templatesById=new Map(ts.map(template=>[template.id,template]))
 const artworksById=new Map(arts.map(artwork=>[artwork.id,artwork]))
 const configsByTemplate=new Map(ts.map(template=>[template.id,generatorConfig(template)]))
 const sourcePromises=new Map<string,Promise<{template:LibraryTemplate;file:Blob}>>()
 let cachedArtwork:{id:string;dataUrl:string;hash:string}|undefined
 function sourceFor(template:LibraryTemplate){
  let pending=sourcePromises.get(template.id)
  if(!pending){
   const loading:Promise<{template:LibraryTemplate;file:Blob}>=template.revisionFile
    ?download(template.revisionFile).then(file=>({template,file}))
    :templateRepository.get(template.id).then(source=>{if(!source?.file)throw Error('The original PSD is missing. Upload or restore this template.');return {template:source.template,file:source.file}})
   sourcePromises.set(template.id,loading)
   pending=loading
  }
  return pending
 }
 const c={pause:false,controller:new AbortController()};control.current=c
 report('');set({...d,batchId,status:'running'})
 const result=await runBatch(jobs.map(j=>retry&&['failed','cancelled'].includes(j.status)?{...j,status:'pending'}:j),c,async(j,progress,signal)=>{
 const artwork=artworksById.get(j.artworkId)!,template=templatesById.get(j.templateId)!,index=jobs.findIndex(x=>x.id===j.id)
 const request={artwork,template,config:configsByTemplate.get(template.id)!,settings:renderSettings(s),batchId,index}
 let o:GeneratedMockup
 if(template.imageScene){
  const imageScene=imageScenes.find(scene=>scene.id===template.imageScene!.sceneId)
  if(!imageScene)throw Error(`Image scene “${template.name}” is unavailable. Select it again from the Scene Library.`)
  o=await renderImageSceneMockup({...request,scene:imageScene,zoneId:template.imageScene.zoneId},progress,signal)
 }else{
  if(cachedArtwork?.id!==artwork.id)cachedArtwork={id:artwork.id,hash:artwork.hash,dataUrl:await blobDataUrl(artwork.revisionFile?await download(artwork.revisionFile):await ar.original(artwork.id))}
  const preloadedArtwork={hash:cachedArtwork.hash,dataUrl:cachedArtwork.dataUrl}
  const preloadedSource=await sourceFor(template)
  o=await renderMockup({...request,preloadedArtwork,preloadedSource},renderer,progress,signal)
 }
 return {...o,filename:bulkFilename(s,artwork,template,index),bulkKey:j.key,collectionIds:d.collectionId?[d.collectionId]:[]}
 },async(_,o,signal)=>{const saved=await repo.saveOutputs([o],d.destination||null,undefined,signal);setOutputs(old=>[...old,...saved.outputs])},jobs=>set(old=>({...old,jobs})),Math.min(preferences().limit,renderer.capacity||1))
 control.current=null
 set(old=>({...old,...result}))
 if(result.status==='finished'&&preferences().notify)window.dispatchEvent(new CustomEvent('mockoo-batch',{detail:result.jobs.filter(j=>j.status==='complete').length+' completed · '+result.jobs.filter(j=>j.status==='failed').length+' failed'}))
 }
 if(!ready)return <main>{error||'Loading batch…'}</main>
 const action=<button className="button primary" disabled={locked||!pending.length} onClick={()=>start()}><Play size={15}/>{d.status==='paused'?'Resume':'Start Bulk Generation'}</button>
 return <main className="bulk">
 <div className="br"><div><h1>Bulk Generator</h1><p>Pair artworks with PSD templates or image scenes and export them in one batch.</p></div><button disabled={locked} hidden={!!catalog} onClick={()=>edit({...empty,driveMode:false,driveOutputFolder:undefined})}>Clear batch</button>{action}</div>
 {error&&<p role="alert">{error}</p>}
 <fieldset disabled={locked}>
 <div hidden={!!catalog}><div className="bsources">
 {([false,true]).map(isT=>{const items=isT?ts:arts;return <section key={String(isT)}><div className="br">{isT?<Layers/>:<Images/>}<h2>{isT?'Templates':'Artworks'} · {items.length}</h2><button className="button secondary" onClick={()=>pick(isT?'templates':'artworks')}>{isT?'Choose templates':'Artwork Library'}</button></div>
 <div className="bstrip">{items.slice(0,5).map(x=><button key={x.id} title={x.name} onClick={()=>pick(isT?'templates':'artworks')}>{'hash' in x?<ArtworkImage artwork={x}/>:templatePreview(x)}</button>)}<button onClick={()=>pick(isT?'templates':'artworks')}>+{items.length>5?items.length-5:''}</button></div>
 {isT?<p>Choose PSD templates and image scenes below. Saved scene zones include their frame, light and shadow settings.</p>:<div className="br"><label><Upload size={14}/> Upload files<input hidden multiple type="file" accept=".png,.jpg,.jpeg,.webp" onChange={e=>{void ingest(Array.from(e.target.files||[]));e.target.value=''}}/></label><button disabled={!driveEnabled} onClick={()=>driveConnected?setDriveDialog('import'):location.hash='/integrations'}><CloudDownload size={14}/>{driveConnected?'Import from Google Drive':'Connect Google Drive'}</button><button onClick={()=>store.connected?ingest():pick('shopify')}><ShoppingBag size={14}/> Import from Shopify</button></div>}</section>})}
 <section><div className="br"><Images size={15}/><h2>Image scenes · {imageSceneTemplates.length}</h2><button className="button secondary" onClick={()=>pick('scenes')}>Choose image scenes</button></div>
 <div className="bstrip">{imageSceneTemplates.slice(0,5).map(template=>{const imageScene=imageScenes.find(item=>item.id===template.imageScene!.sceneId);return imageScene?<button key={template.id} title={template.name} onClick={()=>pick('scenes')}><SceneThumbnail scene={imageScene}/></button>:null})}<button onClick={()=>pick('scenes')}>+{imageSceneTemplates.length>5?imageSceneTemplates.length-5:''}</button></div>
 <p>Use saved room photos without PSDs. Select one placement area per scene; other areas stay unchanged.</p>{sceneError&&<p role="alert">{sceneError}</p>}</section>
 </div>
 </div>{busy}
 <section><div className="br"><h2>Generation matrix</h2><b>{jobs.length} expected mockups</b><button hidden={!!catalog} onClick={()=>edit({excluded:[]})}>Auto-match</button><button className="button secondary" disabled={!jobs.length} onClick={()=>show(0)}><Eye size={15}/> Preview samples</button></div>
 <p>Toggle assignments below. Dashes indicate incompatible pairs. Matching checks orientation and allows up to 18% crop. Image scenes use their selected placement area.</p>
 {arts.length&&ts.length?<div className="bscroll"><table><thead><tr><th>Artwork</th>{ts.map(t=><th key={t.id}><div>{templatePreview(t)}</div>{t.name}</th>)}</tr></thead><tbody>{arts.slice(page*20,page*20+20).map(a=><tr key={a.id}><th><span><ArtworkImage artwork={a}/>{a.name}</span></th>{ts.map(t=>{const id=pairId(a.id,t.id),m=compatibility(a,t),off=d.excluded.includes(id);return <td key={id} title={m.reason}>{m.allowed&&(!catalog||catalog.assignments[a.id]?.includes(t.id))?<input type="checkbox" aria-label={a.name+' × '+t.name} checked={!off} onChange={()=>edit({excluded:off?d.excluded.filter(x=>x!==id):[...d.excluded,id]})}/>:'—'}</td>})}</tr>)}</tbody></table></div>:<p>Choose artworks and templates to see compatible assignments.</p>}
 {arts.length>20&&<div className="br"><button disabled={!page} onClick={()=>turn(page-1)}>Previous</button>{page+1} / {Math.ceil(arts.length/20)}<button disabled={(page+1)*20>=arts.length} onClick={()=>turn(page+1)}>Next</button></div>}
 </section>
 <section><h2>Export settings</h2><div className="bfields">
 <label>Format<select value={s.format} onChange={e=>settings({format:e.target.value as ExportSettings['format']})}><option value="JPEG">JPG</option><option>PNG</option><option>WebP</option></select></label>
 <label>Resolution<select value={s.size} onChange={e=>settings({size:e.target.value==='source'?'source':'custom',backgroundRatio:'original'})}><option value="source">Original template or scene</option><option value="custom">Custom pixels</option></select></label>
 <label>PSD background ratio<select aria-label="PSD background ratio" value={s.backgroundRatio||'original'} onChange={e=>settings({size:'source',backgroundRatio:e.target.value as NonNullable<ExportSettings['backgroundRatio']>})}><option value="original">Original</option><option value="portrait">Portrait · 4:5</option><option value="square">Square · 1:1</option><option value="landscape">Landscape · 4:3</option></select></label>
 <p>Only the selected PSD background image is adapted. The original frame and artwork placement stay unchanged; the background scales proportionally and crops to fill.</p>
 {s.size==='custom'&&(['width','height'] as const).map(k=><label key={k}>{k}<input type="number" value={s[k]} onChange={e=>settings({[k]:Number(e.target.value)})}/></label>)}
 {s.format==='PNG'?<p>Lossless compression</p>:<><label>Compression<select value={[75,90,98].includes(s.quality)?s.quality:''} onChange={e=>settings({quality:Number(e.target.value)})}><option disabled value="">Custom</option><option value="75">Smaller files</option><option value="90">Balanced</option><option value="98">Highest quality</option></select></label><label>Quality · {s.quality}%<input type="range" min="1" max="100" value={s.quality} onChange={e=>settings({quality:+e.target.value})}/></label></>}
 <label>Project<select value={d.destination} onChange={async e=>{const id=e.target.value;if(id!=='new')return edit({destination:id});const name=prompt('New project name')?.trim();if(name)try{const {project}=await repo.saveOutputs([],null,name);if(project){setProjects([...projects,project]);edit({destination:project.id})}}catch(e){report(String(e))}}}><option value="">Generated Mockups</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}<option value="new">+ New project</option></select></label>
 <label>Collection<select value={d.collectionId} onChange={e=>edit({collectionId:e.target.value})}><option value="">None</option>{groups.filter(g=>g.kind==='collection').map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
 </div><button className="button secondary" disabled={!driveEnabled} onClick={()=>driveConnected?setDriveDialog('output'):location.hash='/integrations'}><CloudUpload size={15}/>{d.driveOutputFolder?'Change Google Drive output folder':'Choose Google Drive output folder'}</button>{d.driveOutputFolder&&<p>Drive destination · {d.driveOutputFolder.name}</p>}{!driveEnabled&&<p>Configure the Google Drive integration and Picker API on the server to enable Drive import/export.</p>}<label>Filename pattern<input value={s.pattern} onChange={e=>settings({pattern:e.target.value})}/></label>
 <p>{'{product} · {sku} · {artwork} · {template} · {index}'} — A sequence number keeps filenames distinct.</p></section>
 </fieldset>
 <section><div className="br"><h2>Batch progress · {d.status}</h2>{running?<button onClick={()=>{control.current!.pause=true;report('Pausing after this image')}}>Pause</button>:action}
 {(running||d.status==='paused')&&<button onClick={()=>running?control.current?.controller.abort():set({...d,status:'cancelled',jobs:jobs.map(j=>j.status==='pending'?{...j,status:'cancelled'}:j)})}>Cancel</button>}
 {jobs.some(j=>['failed','cancelled'].includes(j.status))&&<button disabled={locked} onClick={()=>start(true)}>Retry unfinished</button>}</div>
 <progress max={jobs.length||1} value={results.length}/><p>{results.length} completed · {pending.length} pending · {failures.length} failed · {jobs.filter(j=>j.status==='cancelled').length} cancelled {active&&active.stage+' '+(active.percent??'')}</p>
 {driveBatch&&<p role="status">Google Drive batches always generate five compatible mockups per artwork.</p>}
 {failures.map(j=><p key={j.id}>{arts.find(a=>a.id===j.artworkId)?.name} × {ts.find(t=>t.id===j.templateId)?.name} — {j.error}</p>)}
 <p>{ts.some(template=>!template.imageScene)&&!renderer.connected&&'Photopea disconnected · PSD rendering is unavailable. '}Image scenes render locally without Photopea. Keep this tab open during processing. Saved matches are reused in their original destinations.</p>
 {!catalog&&<Results key={results.length} outputs={results} disabled={locked} fixedGroupBy="artwork"/>}
 {results.length>0&&<div className="drive-export"><button className="button secondary" disabled={locked||!driveConnected||!d.driveOutputFolder||!results.length} onClick={()=>void exportToDrive()}><CloudUpload size={15}/>Export results to Google Drive</button>{driveExportStatus&&<p role="status">{driveExportStatus}</p>}{driveExportFailures.map(item=><p role="alert" key={item}>{item}</p>)}</div>}</section>
 {picker==='scenes'&&<BulkScenePicker scenes={imageScenes} selected={d.templateIds.filter(id=>!!parseImageSceneTemplateId(id))} onApply={ids=>{const psdIds=d.templateIds.filter(id=>!parseImageSceneTemplateId(id));edit({templateIds:[...psdIds,...ids]});pick(null)}} onClose={()=>pick(null)}/>}
 {picker&&picker!=='scenes'&&<BulkPicker kind={picker} artworks={all} templates={library} selected={picker==='templates'?d.templateIds.filter(id=>!parseImageSceneTemplateId(id)):d.artworkIds} onApply={ids=>{edit(picker==='templates'?{templateIds:[...d.templateIds.filter(id=>!!parseImageSceneTemplateId(id)),...ids]}:{artworkIds:ids});pick(null)}} onClose={()=>pick(null)}/>}
 {driveDialog&&<DriveFolderDialog purpose={driveDialog} onClose={()=>setDriveDialog(null)} onChoose={(folder:DriveFolder,files?:DriveArtwork[])=>{setDriveDialog(null);if(driveDialog==='output')edit({driveOutputFolder:{id:folder.id,name:folder.name}});else if(files)void ingestDrive(files)}}/>}
 {art&&scene&&<dialog className="bpreview" ref={dialog} onCancel={()=>show(-1)}><div className="br"><h2>{art.name} × {scene.name}</h2><button disabled={!preview} onClick={()=>show(preview-1)}>Previous</button>{preview+1}/{jobs.length}<button disabled={preview===jobs.length-1} onClick={()=>show(preview+1)}>Next</button><button aria-label="Close preview" onClick={()=>show(-1)}><X/></button></div>{scene.sample&&!scene.imageScene?<StudioPreview template={scene} document={getStudioDocument(scene)} config={{...generatorConfig(scene),artwork:url?{...art,dataUrl:url}:undefined}} resultUrl={null} onSelect={()=>{}} onError={report}/>:scenePreviewUrl?<img className="bulk-scene-preview-image" src={scenePreviewUrl} alt={`Preview of ${art.name} in ${scene.name}`}/>:previewError?<p role="alert">{previewError}</p>:<p role="status">{scene.imageScene?'Rendering image-scene preview…':'Rendering PSD preview…'}</p>}</dialog>}
 </main>
}
