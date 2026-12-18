import {workspace} from '../../persistence/client'
import {flushed,state as localStorage} from '../../persistence/state'
import {auth} from '../auth/service'
import {useEffect,useState} from 'react'
import {Building2,Download,Layers,HardDrive,ShoppingBag,Shield,RotateCcw} from 'lucide-react'
import {defaults,key,type Preferences} from './preferences'
import {generatorRepository} from '../generator/repository'
import {validateExport,outputFilename,type Project,type ExportSettings} from '../generator/model'
import {providers,service} from '../integrations/service'
import Storage from './Storage'
import {photopeaRenderer} from '../studio/renderer'

const sections=[
 ['General',Building2,['name','logo','timezone','project','view']],
 ['Export Preferences',Download,['output','zip','watermark','opacity']],
 ['Rendering Preferences',Layers,['engine','fit','alignment','limit','retries']],
 ['Storage Management',HardDrive,['retention']],
 ['Shopify Preferences',ShoppingBag,['store','placement','publish']],
 ['Account & Security',Shield,['profile','email','notify']]
] as const
const zones=[...new Set([defaults.timezone,'UTC',...Intl.supportedValuesOf('timeZone')])]
export default function Settings({saved,apply,dirty,account}:{saved:Preferences;apply:(value:Preferences)=>void;dirty:(v:boolean)=>void;account:boolean}){
 const [p,set]=useState(saved),[tab,show]=useState(account?5:0),[error,fail]=useState(''),[note,message]=useState(''),[loading,wait]=useState(false)
 const [projects,list]=useState<Project[]>([]),[stores,connect]=useState<string[]>([]),[status,report]=useState('Checking connections…')
 const changed=JSON.stringify(saved)!==JSON.stringify(p)
 useEffect(()=>{
 dirty(changed)
 const warn=(e:BeforeUnloadEvent)=>{if(changed){e.preventDefault();e.returnValue=''}}
 window.addEventListener('beforeunload',warn)
 return ()=>{dirty(false);window.removeEventListener('beforeunload',warn)}
 },[changed,dirty])
 useEffect(()=>{
 const controller=new AbortController()
 generatorRepository.load().then(r=>list(r.projects.filter(x=>!x.archived))).catch(e=>fail(String(e)))
 service.inspect(providers[0],controller.signal).then(r=>{
 const names=r.accounts.filter(a=>a.status==='connected').map(a=>a.label)
 connect(names);report(names.length?'':'No verified stores.')
 }).catch(()=>report('Connection status unavailable.'))
 return ()=>controller.abort()
 },[])
 const s=p.output
 function patch(values:Partial<Preferences>){set(old=>({...old,...values}));fail('');message('')}
 function output(values:Partial<ExportSettings>){patch({output:{...s,...values}})}
 function reset(){patch(Object.fromEntries(sections[tab][2].map(k=>[k,defaults[k]])))}
 async function save(){
 if(workspace&&workspace.role!=='owner'&&sections.slice(0,5).some(([, ,keys])=>keys.some(k=>JSON.stringify(p[k])!==JSON.stringify(saved[k]))))return fail('Only the owner can change workspace defaults.')
 const errors=validateExport(s)
 let reason='',section=0
 if(!p.name.trim())reason='Enter a workspace name.'
 else if(errors.length||/[{}]/.test(s.pattern.replace(/\{(artwork|template|index)\}/g,''))||/[\\/:*?"<>|]/.test(s.pattern)){section=1;reason=errors[0]||'Use the listed tokens and omit reserved filename characters.'}
 else if(p.watermark&&!p.watermark.trim()){section=1;reason='Enter watermark text or clear the field.'}
 else if(!p.profile.trim()||p.email!==''&&!/^\S+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())){section=5;reason='Enter a display name and a valid email address.'}
 if(reason){show(section);fail(reason);return}
 const next={...p,name:p.name.trim(),email:p.email.trim(),profile:p.profile.trim(),watermark:p.watermark.trim()}
 try{localStorage.setItem(key,JSON.stringify(next));await flushed();if(next.store!==saved.store)sessionStorage.removeItem('shop-domain');apply(next);set(next);fail('');message('Settings saved in this workspace.')}catch{fail('Could not save preferences. Check your connection and try again.')}
 }
 async function logo(file:File){
 wait(true);fail('')
 try{
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2*1024*1024)throw Error('Choose a PNG, JPEG or WebP under 2 MB.')
 const bitmap=await createImageBitmap(file)
 const canvas=document.createElement('canvas');canvas.width=canvas.height=128
 const ratio=128/Math.max(bitmap.width,bitmap.height),w=bitmap.width*ratio,h=bitmap.height*ratio
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Logo preview unavailable.')
 ctx.drawImage(bitmap,(128-w)/2,(128-h)/2,w,h);bitmap.close();patch({logo:canvas.toDataURL()})
 }catch(e){fail(String(e))}finally{wait(false)}
 }
 function select(k:keyof Preferences,label:string,values:Record<string,string>){
 return <label>{label}<select value={String(p[k])} onChange={e=>patch({[k]:typeof p[k]==='number'?Number(e.target.value):e.target.value})}>{Object.entries(values).map(([value,title])=><option key={value} value={value}>{title}</option>)}</select></label>
 }
 function text(k:'name'|'profile'|'email'|'watermark',label:string){
 return <label>{label}<input type={k==='email'?'email':'text'} maxLength={k==='email'?200:60} value={p[k]} onChange={e=>patch({[k]:e.target.value})}/></label>
 }
 return <main className="prefs"><h1>Settings</h1><p>Workspace defaults. Project settings and saved drafts take priority.</p>
 <div className="pref-layout"><nav aria-label="Settings sections">{sections.map(([title,Icon],i)=><button key={title} aria-current={tab===i?'page':undefined} onClick={()=>{show(i);message('')}}><Icon size={17}/>{title}{sections[i][2].some(k=>JSON.stringify(p[k])!==JSON.stringify(saved[k]))&&<i/>}</button>)}</nav>
 <form noValidate onSubmit={e=>{e.preventDefault();save()}}>
 <header><h2>{sections[tab][0]}</h2><button disabled={loading} type="button" onClick={reset}><RotateCcw size={14}/> Reset section</button></header>
 <div className="pref-body" key={tab}>
 {tab===0&&<>
 <div className="pref-logo">{p.logo?<img src={p.logo} alt="Workspace logo"/>:<Building2 size={28}/>}<label className="button secondary">Upload logo<input hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{if(e.target.files?.[0])void logo(e.target.files[0]);e.target.value=''}}/></label>{p.logo&&<button type="button" onClick={()=>patch({logo:''})}>Remove</button>}</div>
 {text('name','Workspace name')}
 {select('timezone','Timezone',Object.fromEntries(zones.map(z=>[z,z.replaceAll('_',' ')])))}
 <h3>Library defaults</h3>
 {select('project','Default project',{'':'Generated Mockups Library',...Object.fromEntries(projects.map(x=>[x.id,x.name]))})}
 {select('view','Library view',{grid:'Grid',list:'List'})}</>}
 {tab===1&&<>
 <div className="pref-pair"><label>Image format<select value={s.format} onChange={e=>output({format:e.target.value as ExportSettings['format']})}><option value="JPEG">JPG</option><option>PNG</option><option>WebP</option></select></label>
 <label>Resolution<select value={s.size} onChange={e=>output({size:e.target.value==='source'?'source':'custom'})}><option value="source">Original PSD</option><option value="custom">Custom pixels</option></select></label></div>
 {s.size==='custom'&&<div className="pref-pair">{(['width','height'] as const).map(k=><label key={k}>{k==='width'?'Width':'Height'} (px)<input type="number" value={s[k]||''} onChange={e=>output({[k]:Number(e.target.value)})}/></label>)}</div>}
 {s.format==='PNG'?<p>PNG uses lossless compression.</p>:<div className="pref-pair"><label>Compression<select value={[75,90,98].includes(s.quality)?s.quality:''} onChange={e=>output({quality:Number(e.target.value)})}><option disabled value="">Custom</option><option value="75">Smaller files</option><option value="90">Balanced</option><option value="98">High quality</option></select></label><label>Quality · {s.quality}%<input type="range" min="1" max="100" value={s.quality} onChange={e=>output({quality:+e.target.value})}/></label></div>}
 <label>Filename pattern<input value={s.pattern} maxLength={120} onChange={e=>output({pattern:e.target.value})}/></label><p>{'{artwork} · {template} · {index}'}<br/>{outputFilename(s,'Botanical','Oak frame',1)}</p>
 {select('zip','Group ZIP files by',{Artwork:'Artwork',Product:'Shopify product'})}
 {text('watermark','Watermark text (optional)')}<p>Applies to the lower right of new renders. Leave blank to disable.</p>
 {p.watermark&&<label>Opacity · {p.opacity}%<input type="range" min="5" max="100" value={p.opacity} onChange={e=>patch({opacity:+e.target.value})}/></label>}</>}
 {tab===2&&<>
 <label>Default rendering engine<select value={p.engine} onChange={e=>patch({engine:e.target.value})}><option value="Photopea">Photopea{photopeaRenderer.connected?'':' · Setup required'}</option><option disabled>Adobe Photoshop · Planned</option></select></label><a href="#/integrations">Manage rendering integrations →</a>
 <h3>New artwork placements</h3>
 {select('fit','Artwork fitting',{Cover:'Cover',Contain:'Contain',Stretch:'Stretch','Original Size':'Original size'})}
 {select('alignment','Alignment',{center:'Center',top:'Top',bottom:'Bottom',left:'Left',right:'Right'})}
 <h3>Processing</h3>
 {select('limit','Maximum simultaneous batch renders',{1:'1',2:'2',3:'3',4:'4'})}<p>Limited by the connected renderer’s capacity.</p>
 {select('retries','Automatic retries for timeouts and network errors',{0:'Off',1:'Once',2:'Twice',3:'Three times'})}</>}
 {tab===3&&<><Storage/><h3>Data retention</h3>{select('retention','Keep cached previews',{0:'Until manually cleared',7:'7 days',30:'30 days',90:'90 days'})}<p>Checked at startup using the artwork’s last modified date. Original files and mockups are retained until you delete them.</p></>}
 {tab===4&&<>
 {select('store','Default connected store',{'':'First available store',...Object.fromEntries(stores.map(d=>[d,d]))})}<p>{status} <a href="#/integrations">Manage stores →</a></p>
 {select('placement','New gallery images',{append:'After existing images',prepend:'Before existing images'})}
 <label><input type="checkbox" disabled checked readOnly/> Preserve original product images</label>
 <label><input type="checkbox" checked={p.publish} onChange={e=>patch({publish:e.target.checked})}/> Use product titles for default image alt text</label>
 <p>Every publication requires image and order review.</p></>}
 {tab===5&&<>{text('profile','Display name')}{text('email','Contact email')}<p>This profile does not change sign-in credentials.</p>
 <h3>Notifications</h3><label><input type="checkbox" checked={p.notify} onChange={e=>patch({notify:e.target.checked})}/> Show batch completion notifications in the app</label>
 <h3>Password and active sessions</h3><p>{auth.enabled?'Manage access to your account.':'Local workspace · No account service connected.'}</p><a href="#/sign-in">Sign in</a> · <a href="#/sign-up">Create account</a> · <a href="#/forgot-password">Reset password</a>
 {auth.enabled&&<button className="button secondary" type="button" onClick={async()=>{try{await auth.submit('sign-out',{},new AbortController().signal);location.replace('#/sign-in')}catch(e){fail(String(e))}}}>Sign out</button>}</>}
 </div>
 {error&&<p role="alert">{error}</p>}{note&&<p role="status">{note}</p>}
 <footer><span>{changed?'Unsaved changes':'No pending changes'}</span><button className="button secondary" type="button" disabled={!changed||loading} onClick={()=>{set(saved);fail('');message('')}}>Discard</button><button className="button primary" disabled={!changed||loading}>Save changes</button></footer>
 </form></div></main>
}
