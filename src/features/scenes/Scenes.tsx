import {analyse,automatic,recommend,type Option} from './analysis'
import {useEffect,useMemo,useRef,useState,type DragEvent,type PointerEvent} from 'react'
import {ArrowLeft,Check,Copy,ChevronDown,ChevronUp,Download,Eye,Frame,ImagePlus,Images,Layers,Move,Plus,Save,Search,Trash2,Upload} from 'lucide-react'
import {artworkRepository} from '../artworks/repository'
import ArtworkImage from '../artworks/ArtworkImage'
import {prepareArtwork} from '../artworks/import'
import type {Artwork} from '../artworks/types'
import {downloadBlob} from '../generator/zip'
import {safePart} from '../generator/model'
import {getScene,listScenes,importScene,deleteScene,saveScene,sceneFile} from './repository'
import {bounds,clamp,newZone,resize,translate,valid,type Scene,type Zone,type Point} from './model'
import {render} from './render'
import './scenes.css'

const accepts='image/png,image/jpeg,image/webp'
const message=(e:unknown)=>e instanceof Error?e.message:String(e)
type Props={id:string;generator:boolean;search:string;notice:(s:string)=>void;dirty:(flag:boolean)=>void}

export function MethodSwitch({image=false}:{image?:boolean}){
 return <nav className="scene-method" aria-label="Rendering method">
 <a href="#/generator" aria-current={!image?'page':undefined}><Layers size={15}/> PSD templates</a>
 <a href="#/image-generator" aria-current={image?'page':undefined}><Images size={15}/> Image-based Mockups</a>
 </nav>
}
function Thumbnail({scene}:{scene:Scene}){
 const [url,set]=useState('')
 useEffect(()=>{
 let live=true,src=''
 sceneFile(scene.thumbnail).then(blob=>{if(live){src=URL.createObjectURL(blob);set(src)}}).catch(()=>{if(live)set('missing')})
 return ()=>{live=false;if(src)URL.revokeObjectURL(src)}
 },[scene.thumbnail])
 return url==='missing'?<span>Image unavailable</span>:url?<img src={url} alt={scene.name}/>:null
}
export default function Scenes(props:Props){
 const {id,generator,search}=props
 const [items,set]=useState<Scene[]>(),[scene,open]=useState<Scene>(),[error,fail]=useState(''),[busy,wait]=useState(''),[q,query]=useState('')
 const input=useRef<HTMLInputElement>(null)
 const link=generator?'#/image-generator/':'#/scenes/'
 useEffect(()=>{
 let live=true
 if(id)getScene(id).then(s=>{if(live){if(s)open(s);else fail('This scene is unavailable.')}}).catch(e=>fail(message(e)))
 else listScenes().then(rows=>{if(live)set(rows)}).catch(e=>fail(message(e)))
 return ()=>{live=false}
 },[id])
 async function upload(file?:File){
 if(!file||busy)return
 fail('')
 try{const record=await importScene(file,(n,s)=>wait(s+' · '+n+'%'));location.hash=link+record.id}
 catch(e){fail(message(e))}finally{wait('');if(input.current)input.current.value=''}
 }
 async function discard(s:Scene){
 if(!confirm('Delete “'+s.name+'” and its placement zones? Your artworks will remain.'))return
 try{await deleteScene(s);set(items=>items?.filter(item=>item.id!==s.id))}catch(e){fail(message(e))}
 }
 const filtered=items?.filter(s=>[search,q].every(term=>s.name.toLowerCase().includes(term.trim().toLowerCase())))
 return <main className="scene-page">
 {id?scene?<Studio {...props} initial={scene}/>:<><a href={link.slice(0,-1)}>← Back to scenes</a><p role="status">{error||'Opening scene…'}</p></>:<>
 <header className="scene-heading"><div><div className="eyebrow">IMAGE-BASED MOCKUPS</div>
 <h1>{generator?'Choose a scene':'Scene Library'}</h1>
 <p>{generator?'Choose a room, then place artwork from your library.':'Upload room photographs and save reusable artwork placements.'}</p></div>
 <button className="button primary" disabled={!!busy} onClick={()=>input.current?.click()}><Plus size={16}/>Upload room</button></header>
 <input hidden type="file" ref={input} accept={accepts} aria-label="Upload room image" onChange={e=>upload(e.target.files?.[0])}/>
 <button className="scene-drop" disabled={!!busy} onDragOver={e=>e.preventDefault()} onDrop={(e:DragEvent)=>{e.preventDefault();void upload(e.dataTransfer.files[0])}} onClick={()=>input.current?.click()}>
 <ImagePlus size={24}/><span><strong>{busy||'Drop a room image here or browse files'}</strong><small>JPEG, PNG or WebP · Up to 50 MB</small></span></button>
 {error&&<p role="alert">{error}</p>}
 <div className="scene-listbar"><h2>Scenes {items&&'('+filtered?.length+')'}</h2><label><Search size={15}/><input type="search" placeholder="Search scenes" value={q} onChange={e=>query(e.target.value)}/></label></div>
 <div className="scene-cards">{filtered?.map(s=><article key={s.id}>
 <a href={link+s.id}><div><Thumbnail scene={s}/></div><strong>{s.name}</strong><small>{s.width} × {s.height} px · {s.zones.length} {s.zones.length===1?'zone':'zones'}</small></a>
 <footer><a className="button secondary" href={link+s.id}>{generator?'Use scene':'Open Studio'}</a>
 {!generator&&<><a className="text-button" href={'#/image-generator/'+s.id}>Generate</a><button className="icon-button" aria-label={'Delete '+s.name} onClick={()=>discard(s)}><Trash2 size={15}/></button></>}</footer></article>)}</div>
 {!items&&!error&&<p>Loading scenes…</p>}{filtered?.length===0&&<div className="scene-empty"><Frame size={32}/><h2>{items?.length?'No matching scenes':'Your first scene starts with a room'}</h2><p>{items?.length?'Try another search.':'Upload a photograph to define the print area and adjust perspective.'}</p></div>}
 </>}
 </main>
}

type Loaded={room:ImageBitmap;art:Map<string,ImageBitmap>}
function Studio({initial,generator,notice,dirty,search}:Props&{initial:Scene}){
 const [s,set]=useState(initial),[selected,select]=useState(initial.zones[0].id),[assets,library]=useState<Artwork[]>([])
 const [loaded,ready]=useState<Loaded>(),[error,fail]=useState(''),[busy,wait]=useState(''),[guides,show]=useState(true)
 const [saved,mark]=useState(initial),[format,encode]=useState('PNG'),[scale,resolution]=useState(1),[quality,compress]=useState(94)
 const file=useRef<HTMLInputElement>(null),canvas=useRef<HTMLCanvasElement>(null),board=useRef<HTMLDivElement>(null)
 const drag=useRef<{id:string;index:number;p:Point[];x:number;y:number}|null>(null)
 const z=s.zones.find(a=>a.id===selected)!,b=bounds(z.corners)
 const [artQuery,filter]=useState('')
 const ids=JSON.stringify([...new Set(s.zones.map(a=>a.artworkId).filter(Boolean))].sort())
 const unsaved=s!==saved
 const current=assets.find(a=>a.id===z.artworkId)
 const analysis=s.analysis
 const [mask,setMask]=useState<HTMLImageElement>()
 useEffect(()=>{
 setMask(undefined)
 if(!analysis?.mask)return
 let live=true
 const img=new Image()
 img.src=analysis.mask
 img.decode().then(()=>{if(live)setMask(img)}).catch(()=>{if(live)fail('Foreground mask unavailable. Analyse the room again.')})
 return ()=>{live=false}
 },[analysis?.mask])
 const ratio=current?current.width/current.height:.75
 const otherZones=useMemo(()=>s.zones.filter(a=>a.id!==selected),[s.zones,selected])
 const occupied=JSON.stringify(otherZones.map(a=>a.corners))
 const options=useMemo(()=>analysis?recommend(analysis,s.width/s.height,ratio,otherZones):[],[analysis,ratio,occupied,s.width,s.height])
 async function inspect(){
 if(!room||busy)return
 wait('Analysing walls, depth and light…');fail('')
 try{
 const next=await analyse(room)
 const suggestion=recommend(next,s.width/s.height,ratio,otherZones)[0]
 set(prev=>({...prev,analysis:next,zones:prev.zones.map(a=>a.id===selected&&a.auto&&suggestion?{...a,...automatic(next,suggestion)}:a)}))
 }catch(e){fail(message(e))}finally{wait('')}
 }
 function apply(option:Option){
 if(!analysis)return
 update(automatic(analysis,option))
 show(true)
 }
 useEffect(()=>{
 dirty(unsaved||!!busy)
 function warn(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=''}
 if(unsaved||busy)window.addEventListener('beforeunload',warn)
 return ()=>{dirty(false);window.removeEventListener('beforeunload',warn)}
 },[dirty,unsaved,busy])
 useEffect(()=>{
 let live=true,room:ImageBitmap|undefined
 const art=new Map<string,ImageBitmap>()
 Promise.all([sceneFile(initial.file).then(blob=>createImageBitmap(blob)),artworkRepository.list().catch(e=>{if(live)fail(message(e));return {artworks:[]}})])
 .then(([image,data])=>{if(!live){image.close();return}room=image;library(data.artworks);ready({room,art})})
 .catch(e=>{if(live)fail(message(e))})
 return ()=>{live=false;room?.close();art.forEach(a=>a.close())}
 },[initial.file])
 const room=loaded?.room,images=loaded?.art
 const [pending,loading]=useState(false)
 useEffect(()=>{
 if(!room||!images)return
 let live=true
 const required:string[]=JSON.parse(ids)
 for(const [key,img] of images)if(!required.includes(key)){img.close();images.delete(key)}
 loading(true)
 async function fill(){
 for(const id of required){
 if(images!.has(id))continue
 try{
 const blob=await artworkRepository.original(id)
 const image=await createImageBitmap(blob)
 if(!live){image.close();return}
 images!.set(id,image)
 }catch{if(live)fail('An artwork is unavailable. Select a replacement in its zone.')}
 }
 if(live){ready({room:room!,art:images!});loading(false)}
 }
 void fill()
 return ()=>{live=false}
 },[room,images,ids])
 useEffect(()=>{
 if(!loaded||!canvas.current)return
 const frame=requestAnimationFrame(()=>{
 try{render(canvas.current!,loaded.room,s.zones,loaded.art,Math.min(1,1440/Math.max(s.width,s.height)),mask)}
 catch(e){fail(message(e))}
 })
 return ()=>cancelAnimationFrame(frame)
 },[s,loaded,mask])
 function update(patch:Partial<Zone>,id=selected){
 if(patch.corners&&!valid(patch.corners))return
 if(patch.corners&&patch.auto===undefined){
 patch.auto=false
 if(analysis?.illumination)patch.field=automatic(analysis,{name:'Manual',corners:patch.corners}).field
 }
 if(patch.artworkId!==undefined)fail('')
 set(prev=>({...prev,zones:prev.zones.map(zone=>zone.id===id?{...zone,...patch}:zone)}))
 }
 function assign(art:Artwork){
 const choice=analysis&&z.auto?recommend(analysis,s.width/s.height,art.width/art.height,otherZones)[0]:undefined
 update({artworkId:art.id,...(choice&&analysis?automatic(analysis,choice):{})})
 }
 function add(){
 const zone=newZone(s.width,s.height,s.zones.length)
 if(analysis){
 const choice=recommend(analysis,s.width/s.height,.75,s.zones)[0]
 if(choice)Object.assign(zone,automatic(analysis,choice))
 }
 set({...s,zones:[...s.zones,zone]});select(zone.id);show(true)
 }
 function duplicate(){
 const shift=b.x+b.w+.035+b.w<=1?b.w+.035:b.x>=b.w+.035?-b.w-.035:b.x+b.w<.95?.04:-.04
 const zone={...z,auto:false,id:crypto.randomUUID(),corners:translate(z.corners,shift,0)}
 set({...s,zones:[...s.zones,zone]});select(zone.id);show(true)
 }
 function remove(){
 const zones=s.zones.filter(a=>a.id!==selected)
 set({...s,zones});select(zones[0].id)
 }
 function reorder(step:number){
 const zones=[...s.zones],i=zones.indexOf(z)
 zones.splice(i,1);zones.splice(i+step,0,z);set({...s,zones})
 }
 function start(e:PointerEvent,zone:Zone,index=-1){
 if(busy)return
 e.preventDefault();e.stopPropagation()
 board.current!.setPointerCapture(e.pointerId)
 select(zone.id);drag.current={id:zone.id,index,p:zone.corners,x:e.clientX,y:e.clientY}
 }
 function move(e:PointerEvent){
 const d=drag.current
 if(!d)return
 const rect=board.current!.getBoundingClientRect()
 const dx=(e.clientX-d.x)/rect.width,dy=(e.clientY-d.y)/rect.height
 const corners=d.index<0?translate(d.p,dx,dy):d.p.map((p,i)=>i===d.index?{x:clamp(p.x+dx),y:clamp(p.y+dy)}:p)
 update({corners},d.id)
 }
 async function importArt(f?:File){
 if(!f||busy)return
 fail('')
 try{
 const prepared=await prepareArtwork(f,(n,label)=>wait(label+' · '+n+'%'))
 const art=await artworkRepository.findDuplicate(prepared.artwork.hash)||await artworkRepository.put(prepared)
 library(prev=>[art,...prev.filter(a=>a.id!==art.id)])
 assign(art)
 }catch(e){fail(message(e))}finally{wait('');if(file.current)file.current.value=''}
 }
 async function save(){
 if(!s.name.trim())return fail('Enter a scene name.')
 fail('');wait('Saving scene…')
 const next={...s,name:s.name.trim(),updatedAt:new Date().toISOString()}
 try{await saveScene(next);set(next);mark(next);notice('Scene saved.')}catch(e){fail(message(e))}finally{wait('')}
 }
 const missing=s.zones.filter(a=>a.artworkId&&!images?.has(a.artworkId))
 async function generate(){
 if(!loaded||busy||pending)return
 if(!images?.size||missing.length)return fail('Assign an available artwork to each used zone before exporting.')
 fail('');wait('Rendering mockup…')
 const output=document.createElement('canvas')
 try{
 await new Promise(resolve=>setTimeout(resolve,40))
 render(output,loaded.room,s.zones,loaded.art,scale,mask)
 const blob=await new Promise<Blob>((ok,no)=>output.toBlob(b=>b?.size?ok(b):no(Error('Image encoding failed. Try a smaller size.')),'image/'+format.toLowerCase(),quality/100))
 downloadBlob(blob,safePart(s.name)+'.'+(format==='JPEG'?'jpg':'png'))
 notice('Mockup exported · '+output.width+' × '+output.height+' px')
 }catch(e){fail(message(e))}finally{output.width=0;wait('')}
 }
 function slider(label:string,key:'angle'|'glass'|'thickness'|'warmth'|'border'|'shadow'|'offset'|'blur'|'light'|'ambient'|'mat',max:number,min=0){
 return <label className="scene-range">{label}<output>{z[key]??0}{key==='angle'?'°':'%'}</output><input type="range" aria-label={label} min={min} max={max} value={z[key]??0} onChange={e=>update({[key]:+e.target.value})}/></label>
 }
 const count=s.zones.filter(a=>a.artworkId).length
 return <>
 <header className="scene-heading"><div><a href={generator?'#/image-generator':'#/scenes'}><ArrowLeft size={14}/>All scenes</a><h1>{generator?'Image-based Mockups':'Scene Studio'}</h1></div>
 <div className="scene-actions">{unsaved&&<small>Unsaved changes</small>}<button className="button secondary" disabled={!!busy} onClick={save}><Save size={15}/>Save scene</button>
 <button className="button primary" disabled={!!busy||!loaded||pending||!!(analysis?.mask&&!mask&&s.zones.some(a=>a.occlusion))} onClick={generate}><Download size={15}/>Generate &amp; download</button></div></header>
 {error&&<p role="alert">{error}</p>}{busy&&<p role="status">{busy}</p>}
 <div className="scene-work" inert={!!busy}>
 <aside className="scene-panel scene-assets">
 <section><h2>Artwork</h2><button className="button secondary" onClick={()=>file.current?.click()}><Upload size={14}/> Upload artwork</button>
 <input type="file" ref={file} hidden accept={accepts} aria-label="Upload scene artwork" onChange={e=>importArt(e.target.files?.[0])}/>
 <input type="search" aria-label="Search artworks" placeholder="Search library" value={artQuery} onChange={e=>filter(e.target.value)}/>
 <div className="scene-art">{assets.filter(a=>[search,artQuery].every(q=>a.name.toLowerCase().includes(q.toLowerCase()))).map(a=><button key={a.id} aria-label={'Place '+a.name} title={a.name} aria-pressed={a.id===z.artworkId} onClick={()=>assign(a)}><ArtworkImage artwork={a}/>{z.artworkId===a.id&&<Check size={16}/>}</button>)}</div>
 {!assets.length&&<small>Upload a print or choose one from your Artwork Library.</small>}</section>
 <section><h2>Placement zones</h2>{s.zones.map((a,i)=><button key={a.id} className="scene-zone" aria-pressed={selected===a.id} onClick={()=>{select(a.id);show(true)}}><Frame size={14}/>Zone {i+1}<small>{assets.find(item=>item.id===a.artworkId)?.name||'Empty'}</small></button>)}
 <button className="text-button" onClick={add}><Plus size={14}/>Add zone</button>
 <button className="text-button" onClick={duplicate}><Copy size={14}/>Duplicate zone</button></section>
 </aside>
 <div className="scene-center">
 <div className="scene-listbar"><strong>{s.width} × {s.height} px</strong><button className="text-button" aria-pressed={!guides} onClick={()=>show(!guides)}><Eye size={14}/>{guides?'Hide guides':'Show guides'}</button></div>
 {analysis&&<div className="scene-suggestions">
 <span>{options.length?'Placement':'No clear wall found. Drag the corners to place manually.'}</span>
 {options.map(option=><button key={option.name} aria-pressed={!!z.auto&&option.corners.every((p,i)=>p.x===z.corners[i].x&&p.y===z.corners[i].y)} onClick={()=>apply(option)}>{option.name}</button>)}
 <button aria-pressed={!z.auto} onClick={()=>{update({auto:false});show(true)}}>Manual</button>
 </div>}
 <div className="scene-stage">
 <div ref={board} className="scene-board" style={{aspectRatio:s.width+'/'+s.height,width:'min(100%, '+(s.width/s.height*65)+'vh)'}} onPointerMove={move} onLostPointerCapture={()=>drag.current=null} onPointerUp={()=>drag.current=null} onPointerCancel={()=>drag.current=null}>
 <canvas ref={canvas} aria-label="Room mockup preview"/>
 {!loaded&&<span>Loading original…</span>}
 {guides&&<>
 <svg viewBox="0 0 1 1" preserveAspectRatio="none">{s.zones.map(a=><polygon key={a.id} aria-label={'Move zone '+(s.zones.indexOf(a)+1)} points={a.corners.map(p=>p.x+','+p.y).join(' ')} onPointerDown={e=>start(e,a)} fill={a.artworkId?'transparent':'#775bcc12'} stroke={a===z?'#7954dc':'#fff'} strokeDasharray={a===z?'':'4 3'} strokeWidth={1.7} vectorEffect="non-scaling-stroke"/>)}</svg>
 {z.corners.map(({x,y},i)=><button key={i} className="scene-handle" style={{left:x*100+'%',top:y*100+'%'}} aria-label={'Corner '+(i+1)} onPointerDown={e=>start(e,z,i)} onKeyDown={e=>{
 if(!e.key.startsWith('Arrow'))return
 e.preventDefault()
 const step=e.shiftKey?10:1
 update({corners:z.corners.map((p,k)=>k!==i?p:{x:x+step*(Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft'))/s.width,y:y+step*(Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp'))/s.height})})
 }}/>)}</>}
 </div></div>
 <p><Move size={15}/>Drag a zone to move it. Drag its corners to match the wall perspective.</p>
 <section className="scene-export"><label>Format<select aria-label="Format" value={format} onChange={e=>encode(e.target.value)}><option>PNG</option><option>JPEG</option></select></label>
 <label>Resolution<select aria-label="Resolution" value={scale} onChange={e=>resolution(+e.target.value)}>{[1,.75,.5,.25].map(n=><option key={n} value={n}>{Math.round(s.width*n)} × {Math.round(s.height*n)} {n===1?'· Original':''}</option>)}</select></label>
 {format==='JPEG'&&<label>Quality {quality}%<input type="range" min="10" max="100" value={quality} onChange={e=>compress(+e.target.value)}/></label>}
 <small>{count} of {s.zones.length} filled · Empty zones are skipped</small></section>
 </div>
 <aside className="scene-panel scene-settings">
 <section className="scene-analysis">
 <h2>Room analysis</h2>
 {analysis&&<small>{analysis.depth?'Depth & light':'Edges and light only'} · {Math.round(analysis.light.intensity*100)}% brightness<br/>{analysis.light.warmth>.04?'Warm':analysis.light.warmth<-.04?'Cool':'Neutral'} light · {analysis.light.angle<75?'from left':analysis.light.angle>105?'from right':'overhead'}</small>}
 {analysis?.objects.length?<small>{[...new Set(analysis.objects.map(o=>o.label))].join(' · ')}</small>:null}
 {analysis?.depth&&<label className="scene-checkbox"><input type="checkbox" checked={!!z.occlusion} onChange={e=>update({occlusion:e.target.checked})}/>Preserve foreground</label>}
 {analysis&&!analysis.depth&&<small>Depth model unavailable. Foreground masking is off.</small>}
 <button disabled={!room} className="text-button" onClick={inspect}>{analysis?'Analyse again':'Analyse room'}</button>
 </section>
 <section><label>Scene name<input maxLength={80} value={s.name} onChange={e=>set({...s,name:e.target.value})}/></label></section>
 <section><div className="scene-listbar"><h2>Zone {s.zones.indexOf(z)+1}</h2><div>
 <button className="icon-button" title="Send backward" disabled={z===s.zones[0]} onClick={()=>reorder(-1)}><ChevronDown size={16}/></button>
 <button className="icon-button" title="Bring forward" disabled={z===s.zones.at(-1)} onClick={()=>reorder(1)}><ChevronUp size={16}/></button>
 <button className="icon-button" aria-label="Delete zone" disabled={s.zones.length===1} onClick={remove}><Trash2 size={15}/></button></div></div>
 <small>{current?current.name+' · '+current.width+' × '+current.height:'Select artwork for this zone'}</small>
 {z.artworkId&&<button className="text-button" onClick={()=>update({artworkId:''})}>Clear artwork</button>}
 <div className="scene-pair">{(['w','h'] as const).map(axis=>{
 const dim=axis==='w'?s.width:s.height
 return <label key={axis}>{axis==='w'?'Width':'Height'} (px)<input type="number" min={1} max={dim} value={Math.round(b[axis]*dim)} onChange={e=>{const v=clamp(+e.target.value/dim,1/dim,1);update({corners:resize(z.corners,axis==='w'?v:b.w,axis==='h'?v:b.h)})}}/></label>
 })}</div>
 {current&&<button className="text-button" onClick={()=>{
 const ratio=current.width/current.height*s.height/s.width
 const w=Math.min(b.w,ratio)
 update({corners:resize(z.corners,w,w/ratio)})
 }}>Match artwork ratio</button>}
 <label>Artwork fit<select value={z.fit} onChange={e=>update({fit:e.target.value as Zone['fit']})}><option>Cover</option><option>Contain</option><option>Stretch</option></select></label>
 <button className="text-button" onClick={()=>update({corners:[{x:b.x,y:b.y},{x:b.x+b.w,y:b.y},{x:b.x+b.w,y:b.y+b.h},{x:b.x,y:b.y+b.h}]})}>Reset perspective</button></section>
 <section><h2>Frame &amp; mat</h2><label>Frame style<select value={z.frame} onChange={e=>update({frame:e.target.value as Zone['frame'],border:z.border||3,...(e.target.value==='None'?{mat:0,glass:0}:{})})}>{['None','Oak','Walnut','Black','White'].map(name=><option value={name} key={name}>{name==='Oak'?'Natural wood':name==='None'?'Frameless':name}</option>)}</select></label>
 {z.frame!=='None'&&slider('Frame width','border',12)}{slider('Mat width','mat',25)}
 {slider(z.frame==='None'?'Canvas thickness':'Frame depth','thickness',8)}
 {slider('Glass reflection','glass',50)}</section>
 <section><h2>Light &amp; shadow</h2>{slider('Brightness','light',150,40)}{slider('Room lighting','ambient',100)}{slider('Warmth','warmth',30,-30)}{slider('Shadow direction','angle',360)}{slider('Shadow opacity','shadow',100)}{slider('Softness','blur',20)}{slider('Shadow offset','offset',15,-15)}</section>
 </aside></div></>
}
