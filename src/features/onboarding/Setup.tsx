import {state as localStorage} from '../../persistence/state'
import {useCallback,useEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,Check,Frame,Layers,Package,Shirt,ShoppingBag,Shapes} from 'lucide-react'
import ArtworkLibrary from '../artworks/ArtworkLibrary'
import TemplatesLibrary from '../templates/TemplatesLibrary'
import TemplateStudio from '../studio/TemplateStudio'
import MockupGenerator from '../generator/MockupGenerator'
import Integrations from '../integrations/Integrations'
import {key,read,type Preferences} from '../settings/preferences'
import {storageKey,type Progress} from './progress'
import Showcase from '../auth/Showcase'
import './setup.css'

const steps=[
 ['Name your workspace','Give your artwork, templates and mockups a home. You can rename it in Settings.'],
 ['What do you create?','Choose your main use for Mockoo. You can still work with every type of product.'],
 ['Choose your first template','Upload a PSD or select a sample to explore the editor. Samples support layout previews only.'],
 ['Choose a replacement layer','Check the smart object in Layers, then select Save Template. Real PSD detection requires a connected renderer.'],
 ['Choose your artwork','Upload an original image or try one of the sample prints.'],
 ['Preview your first mockup','Adjust the fit and check the layout. Generate and save an output if your PSD renderer is connected, or continue with the preview.'],
 ['Connect Shopify','Optional · Import products and review images before publishing. You can also connect later in Integrations.'],
 ['Your workspace awaits','You can revisit your files in the libraries and finish any remaining setup from the dashboard.']
]
const uses=[['Wall Art',Frame],['Apparel',Shirt],['Packaging',Package],['E-commerce',ShoppingBag],['Other',Shapes]] as const
export default function Setup({initial,user,apply,exit,dirty}:{initial:Progress;user:string;apply:(p:Preferences)=>void;exit:(v:Progress)=>void;dirty:(v:boolean)=>void}){
 const [p,set]=useState(initial),[error,fail]=useState(''),[message,note]=useState(''),[saved,confirmSave]=useState(false)
 const pending=useRef(false)
 const track=useCallback((v:boolean)=>{pending.current=v;dirty(v)},[dirty])
 const n=p.step
 function persist(value:Progress){
 try{localStorage.setItem(storageKey(user),JSON.stringify(value));confirmSave(true);return true}
 catch{confirmSave(false);fail('Unable to save progress. Check your connection.');return false}
 }
 useEffect(()=>{persist(p)},[p,user])
 useEffect(()=>{document.title=steps[n][0]+' · Mockoo';document.documentElement.scrollTop=0;return ()=>track(false)},[n,track])
 function patch(values:Partial<Progress>){fail('');set(prev=>({...prev,...values}))}
 function move(step:number,leave?:'later'|'complete'){
 if(pending.current&&!window.confirm('Leave the editor and discard unsaved edits or outputs? Your onboarding selections will be kept.'))return
 track(false);note('');fail('')
 if(leave){
 const next={...p,status:leave}
 if(!persist(next)&&leave==='complete')return
 exit(next);return
 }
 patch({step})
 }
 function next(){
 if(n===0){
 if(!p.name.trim())return fail('Enter a workspace name.')
 const value={...read(),name:p.name.trim()}
 try{localStorage.setItem(key,JSON.stringify(value));apply(value)}catch{return fail('Unable to save the workspace. Check your connection.')}
 }
 if(n===1&&!p.usage)return fail('Choose your primary use or skip this step.')
 if(n===2&&!p.template)return fail('Choose a template or skip this step.')
 if(n===3&&!p.configured)return fail('Save the template configuration or skip this step to continue.')
 if(n===4&&!p.art)return fail('Choose an artwork or skip this step.')
 if(n===7)return move(n,'complete')
 move(n+1)
 }
 const compact=n<2||n===7
 const blocked=n===3&&!p.template||n===5&&(!p.template||!p.art)
 const props={active:true,workspaceSearch:'',onClearWorkspaceSearch:()=>{},onNotice:note}
 return <div className="setup">
 <div className="setup-head"><div className="brand"><span className="brand-mark"><Layers size={23}/></span>mockoo<span className="brand-dot">.</span></div>
 <span>{saved?'Progress saved locally':'Saving progress…'}</span><button onClick={()=>move(n,'later')}>Skip onboarding</button></div>
 <div className="setup-track" role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={8} aria-valuenow={n+1}>{steps.map(([s],i)=><i key={s} className={i<=n?'filled':''}/>)}</div>
 <main className={'setup-body '+(compact?'compact':n===3||n===5?'wide':'')}>
 <div className="setup-copy"><small>STEP {n+1} OF 8</small><h1>{steps[n][0]}</h1><p>{steps[n][1]}</p>
 {n===0&&<form onSubmit={e=>{e.preventDefault();next()}}><label>Workspace name<input autoFocus autoComplete="organization" value={p.name} maxLength={60} placeholder="e.g. Olive Print Studio" onChange={e=>patch({name:e.target.value})}/></label></form>}
 {n===1&&<div className="setup-uses">{uses.map(([name,Icon])=><button key={name} onClick={()=>patch({usage:name})} aria-pressed={p.usage===name}><Icon size={19}/>{name}{p.usage===name&&<Check size={16}/>}</button>)}</div>}
 {n===7&&<div className="setup-summary"><strong>{read().name}</strong><p>{p.usage||'General workspace'}</p><p>{p.template?'Template selected':'Template skipped'} · {p.configured?'Layer saved':'Layer setup pending'} · {p.art?'Artwork selected':'Artwork skipped'}</p></div>}
 </div>
 {compact&&<Showcase/>}
 {n===2&&<TemplatesLibrary {...props} setup={{id:p.template,pick:id=>patch(id===p.template?{}:{template:id,targets:undefined,configured:false})}}/>}
 {blocked&&<button className="button secondary" onClick={()=>move(!p.template?2:4)}>Choose {!p.template?'a template':'artwork'}</button>}
 {n===3&&!blocked&&<TemplateStudio templateId={p.template} onBack={()=>move(2)} onDirtyChange={track} onNotice={note} setup={{targets:p.targets,change:targets=>patch({targets,configured:false}),saved:()=>patch({configured:true})}}/>}
 {n===4&&<ArtworkLibrary {...props} setup={{id:p.art,pick:art=>patch({art})}}/>}
 {n===5&&!blocked&&<MockupGenerator setup={{art:p.art,template:p.template}} onNotice={note} onDirtyChange={track}/>}
 {n===6&&<Integrations shopOnly/>}
 </main>
 <footer className="setup-foot">{n>0&&<button className="button secondary" onClick={()=>move(n-1)}><ArrowLeft size={15}/>Back</button>}
 <span role={error?'alert':'status'}>{error||message}</span>
 {n<7&&<button onClick={()=>move(n+1)}>Skip step</button>}
 <button className="button primary" onClick={next}>{n===7?'Enter dashboard':'Continue'}<ArrowRight size={15}/></button></footer>
 </div>
}
