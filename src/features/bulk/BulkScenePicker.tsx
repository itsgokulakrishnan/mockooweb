import {useEffect,useRef,useState} from 'react'
import {Check,Search,X} from 'lucide-react'
import type {Scene} from '../scenes/model'
import SceneThumbnail from '../scenes/SceneThumbnail'
import {imageSceneTemplateId,parseImageSceneTemplateId} from './imageSceneTemplate'

export default function BulkScenePicker({scenes,selected,onApply,onClose}:{scenes:Scene[];selected:string[];onApply:(ids:string[])=>void;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null)
 const [query,search]=useState('')
 const [zones,setZones]=useState<Map<string,string>>(()=>{
  const result=new Map<string,string>()
  for(const id of selected){
   const parsed=parseImageSceneTemplateId(id)
   if(parsed)result.set(parsed.sceneId,parsed.zoneId)
  }
  return result
 })
 useEffect(()=>{dialog.current?.showModal()},[])
 const filtered=scenes.filter(scene=>scene.name.toLowerCase().includes(query.trim().toLowerCase()))
 function toggle(scene:Scene){
  setZones(current=>{
   const next=new Map(current)
   if(next.has(scene.id))next.delete(scene.id)
   else if(scene.zones.length)next.set(scene.id,scene.zones[0].id)
   return next
  })
 }
 function selectedIds(){
  return [...zones].filter(([sceneId])=>scenes.some(scene=>scene.id===sceneId)).map(([sceneId,zoneId])=>imageSceneTemplateId(sceneId,zoneId))
 }
 function editScene(){
  onApply(selectedIds())
  onClose()
 }
 return <dialog ref={dialog} className="app-dialog bulk-picker" onCancel={onClose}>
  <div className="bulk-modal-heading"><div><span className="bulk-eyebrow">IMAGE-BASED MOCKUPS</span><h2>Choose image scenes</h2></div><button className="icon-button" aria-label="Close scene selection" onClick={onClose}><X size={20}/></button></div>
  <p>Each placement area uses its saved position and size. Configure or edit them in Scene Studio and save the scene to reuse the layout here. Other scene areas keep their saved artwork.</p>
  <label className="bulk-search"><Search size={16}/><input aria-label="Search image scenes" placeholder="Search scenes…" value={query} onChange={event=>search(event.target.value)}/></label>
  <div className="bulk-selection-tools"><span>{zones.size} selected · {filtered.length} scenes</span><button onClick={()=>setZones(new Map(filtered.filter(scene=>scene.zones.length).map(scene=>[scene.id,scene.zones[0].id])))}>Select all results</button><button onClick={()=>setZones(new Map())}>Clear selection</button></div>
  {filtered.length?<div className="bulk-picker-grid">{filtered.map(scene=>{
   const zoneId=zones.get(scene.id)
   return <article className={`bulk-scene-choice ${zoneId?'selected':''}`} key={scene.id}>
    <button className="bulk-scene-toggle" aria-pressed={!!zoneId} onClick={()=>toggle(scene)}><div><SceneThumbnail scene={scene}/><span className="bulk-check">{zoneId&&<Check size={13}/>}</span></div><strong>{scene.name}</strong><small>{scene.width} × {scene.height} · {scene.zones.length} placement {scene.zones.length===1?'area':'areas'}</small></button>
    {zoneId&&<div className="bulk-scene-placement"><label>Artwork placement<select aria-label={`Placement area for ${scene.name}`} value={zoneId} onChange={event=>setZones(current=>new Map(current).set(scene.id,event.target.value))}>{scene.zones.map((zone,index)=><option key={zone.id} value={zone.id}>Area {index+1}</option>)}</select></label>
    <a className="text-button" href={`#/scenes/${scene.id}`} onClick={editScene}>Configure position &amp; size</a></div>}
   </article>
  })}</div>:<div className="bulk-empty">{scenes.length?'No scenes match your search.':'No saved image scenes yet. Create one in Scene Library first.'}{!scenes.length&&<p><a href="#/scenes" onClick={onClose}>Open Scene Library</a></p>}</div>}
  <div className="bulk-picker-footer"><span>{zones.size} image scene{zones.size===1?'':'s'} selected</span><button className="button primary" onClick={()=>onApply([...zones].map(([sceneId,zoneId])=>imageSceneTemplateId(sceneId,zoneId)))}>Use {zones.size} scenes</button></div>
 </dialog>
}
