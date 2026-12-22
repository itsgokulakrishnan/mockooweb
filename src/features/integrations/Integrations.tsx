import {state as localStorage} from '../../persistence/state'
import {useEffect,useRef,useState} from 'react'
import {Plus,RefreshCw,Settings2,X,Search} from 'lucide-react'
import Logo from './Logo'
import {service,providers,normalizeStore,preferences,type Provider,type Service,type Settings,type State,type Request,type Account} from './service'
import './integrations.css'

export default function Integrations({shopOnly=false,api=service,search=''}:{shopOnly?:boolean;api?:Service;search?:string}){
 const [states,set]=useState<Record<string,State|null>>({}),[revision,reload]=useState(0)
 const [statusErrors,setStatusErrors]=useState<Record<string,string>>({})
 const [query,find]=useState(''),[filter,show]=useState('All')
 const [provider,select]=useState<Provider>(),[account,manage]=useState<Account>()
 const [savedDomains,listDomains]=useState<string[]>([])
 const [settings,configure]=useState<Settings>({}),[domain,store]=useState('')
 const [busy,wait]=useState(false),[error,fail]=useState(''),[message,note]=useState(''),[confirm,ask]=useState(false)
 const dialog=useRef<HTMLDialogElement>(null),operation=useRef<AbortController|null>(null)
 useEffect(()=>{
  const controller=new AbortController()
  set({});setStatusErrors({})
  for(const p of providers)api.inspect(p,controller.signal).then(value=>{
   if(!controller.signal.aborted){set(old=>({...old,[p.id]:value}));setStatusErrors(old=>{const next={...old};delete next[p.id];return next})}
  }).catch(e=>{if(!controller.signal.aborted){set(old=>({...old,[p.id]:null}));setStatusErrors(old=>({...old,[p.id]:e instanceof Error?e.message:'Connection service unavailable.'}))}})
  return ()=>controller.abort()
 },[api,revision])
 useEffect(()=>()=>operation.current?.abort(),[])
 useEffect(()=>{if(provider)dialog.current?.showModal();else dialog.current?.close()},[provider])
 const state=provider?states[provider.id]:undefined
 const shop=provider?.id==='shopify'
 function setup(p:Provider,a?:Account){
  select(p);manage(a);fail('');note('');ask(false);store('')
  try{
   if(p.id==='shopify')listDomains(Object.keys(localStorage).filter(k=>k.startsWith('integration:shopify:')).map(k=>k.slice('integration:shopify:'.length)))
   configure(a?.settings||preferences(p))
  }catch{configure({});fail('Unable to read workspace preferences.')}
 }
 function close(){if(!busy)select(undefined)}
 async function execute(action:Request['action']){
  if(!provider||busy)return
  const p=provider
  const controller=new AbortController()
  operation.current=controller;wait(true);fail('');note('')
  try{
   const name=shop&&!account?normalizeStore(domain):undefined
   if(name&&state?.accounts.some(a=>a.label.toLowerCase()===name))throw Error('This store is already listed. Manage its existing connection.')
   if(action==='configure'&&!account){
    localStorage.setItem('integration:'+p.id+':'+(name||''),JSON.stringify(settings))
    if(name)listDomains(old=>[...new Set([...old,name])])
    note('Preferences saved in this workspace. No account was connected.')
    return
   }
   if(!state?.enabled)throw Error('Connection service is unavailable.')
   const receipt=await api.execute(p,{action,accountId:account?.id,domain:name||(shop?account?.id:undefined),settings:['connect','configure'].includes(action)?settings:undefined},controller.signal)
   if(controller.signal.aborted)return
   if(receipt.authorizationPath){
    const target=new URL(receipt.authorizationPath,location.origin)
    if(target.origin!==location.origin||!target.pathname.startsWith('/api/integrations/'+p.id+'/'))throw Error('Invalid authorization destination.')
    location.assign(target.href);return
   }
   if(action==='test'){
    if(receipt.verified!==true)throw Error('Connection test failed. Check access or reconnect.')
    note('Connection verified.')
   }
   if(action!=='configure')set(old=>({...old,[p.id]:null}))
   const next=await api.inspect(p,controller.signal)
   set(old=>({...old,[p.id]:next}))
   const updated=next.accounts.find(a=>a.id===account?.id)
   if(action==='disconnect'){
    if(updated)throw Error('Disconnection has not been confirmed.')
    select(undefined);return
   }
   if(action==='connect'||action==='reconnect'){
    const found=account?updated:next.accounts.find(a=>name?a.label.toLowerCase()===name:!state.accounts.some(x=>x.id===a.id))
    if(found?.status!=='connected')throw Error('Connection has not been confirmed. Refresh after authorization.')
    setup(p,found);return
   }
   if(!updated)throw Error('Account no longer available. Refresh connections.')
   manage(updated)
   if(action==='configure'){configure(updated.settings);note('Settings updated.')}
  }catch(e){
   if(['test','reconnect','disconnect'].includes(action)){note('');set(old=>({...old,[p.id]:null}))}
   fail(e instanceof Error?e.message:'Unable to complete the request.')
  }finally{wait(false);ask(false)}
 }
 const planned=(p:Provider)=>p.id!=='drive'&&!['shopify','photopea'].includes(p.id)&&states[p.id]?.enabled===false&&!states[p.id]?.accounts.length
 const count=providers.filter(p=>states[p.id]?.accounts.some(a=>a.status==='connected')).length
 return <main className="integrations">
 <div className="in-row"><div><h1>Integrations</h1><p>Manage your stores, rendering engines and file sources.</p></div>
 <button className="button secondary" onClick={()=>reload(n=>n+1)}><RefreshCw size={14}/> Refresh status</button></div>
 <div className="in-row in-tools"><div>{['All','Connected','Planned'].map(f=><button key={f} aria-pressed={filter===f} onClick={()=>show(f)}>{f}{f==='Connected'?' · '+count:''}</button>)}</div>
 <label><Search size={15}/><input placeholder="Search integrations" value={query} onChange={e=>find(e.target.value)}/></label></div>
 {['Workspace integrations','Planned integrations'].map((section,index)=>{
 const items=providers.filter(p=>(!shopOnly||p.id==='shopify')&&Number(planned(p))===index&&[search,query].every(q=>(p.name+' '+p.category+' '+p.description).toLowerCase().includes(q.trim().toLowerCase()))&&(filter==='All'||(filter==='Connected'?states[p.id]?.accounts.some(a=>a.status==='connected'):planned(p))))
 if(!items.length)return null
 return <section key={section}><h2>{section}</h2><div className="in-grid">{items.map(p=>{
 const s=states[p.id],accounts=s?.accounts||[],connected=accounts.filter(a=>a.status==='connected')
 const status=p.id==='photopea'&&!s?.enabled?'On demand':s===undefined?'Checking…':s===null?'Status unavailable':connected.length?'Connected'+(connected.length>1?' · '+connected.length:''):accounts.length?'Reconnect required':planned(p)?'Planned':s.enabled?'Not connected':'Setup required'
 return <article key={p.id}><div className="in-row"><Logo id={p.id}/><span className={'in-status '+(connected.length?'online':!planned(p)&&s&&!s.enabled?'setup':'')}>{status}</span></div>
 <h3>{p.name}</h3><p>{p.description}</p>
 {p.id==='drive'&&s===null&&statusErrors[p.id]&&<p className="in-note" role="status">{statusErrors[p.id]}</p>}
 {accounts.map(a=><button key={a.id} className="in-account" onClick={()=>setup(p,a)}>{a.label}<span>{a.status==='expired'?'Reconnect':'Manage'}</span></button>)}
 <footer>{s===null?<button className="button secondary" onClick={()=>reload(n=>n+1)}>Retry</button>:<>
 {(p.id!=='photopea'||s?.enabled)&&(!accounts.length||p.id==='shopify')&&<button className="button secondary" disabled={!s||planned(p)} onClick={()=>setup(p)}><Plus size={14}/>{accounts.length?'Add store':'Connect'}</button>}
 <button hidden={p.id==='shopify'||p.id==='drive'&&!accounts.length} disabled={!s} onClick={()=>setup(p,accounts[0])}><Settings2 size={15}/> {accounts.length?'Settings':'Configure'}</button></>}</footer></article>
 })}</div></section>
 })}
 <div className="in-empty">No matching integrations. Try another search or filter.</div>
 <dialog ref={dialog} aria-labelledby="integration-title" onCancel={e=>busy?e.preventDefault():close()}>
 {provider&&<><div className="in-row"><Logo id={provider.id}/><h2 id="integration-title">{provider.name}</h2><button aria-label="Close" disabled={busy} onClick={close}><X size={18}/></button></div>
 <p>{account?.label||provider.description}</p>
 {!state?.enabled&&<p className="in-note">{provider.id==='drive'?'Google Drive is implemented, but this deployment needs its API database and Google OAuth settings before you can connect.':planned(provider)?'Planned integration. You can prepare preferences now.':shop?'Shopify authorization requires a configured connection service. Save preferences for each store below.':'Template Studio and Mockup Generator open Photopea on demand. No account connection is required.'}</p>}
 <fieldset disabled={busy}>
 {shop&&!account&&<label className="in-domain">Store domain<input list="saved-stores" placeholder="studio.myshopify.com" value={domain} onChange={e=>{const value=e.target.value.trim().toLowerCase();store(value);note('');fail('');try{configure(preferences(provider,value))}catch{configure({})}}}/><datalist id="saved-stores">{savedDomains.map(d=><option value={d} key={d}/>)}</datalist></label>}
 {provider.options.map(option=><label key={option}><input type="checkbox" checked={!!settings[option]} onChange={e=>{configure({...settings,[option]:e.target.checked});note('')}}/>{option}</label>)}
 {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
 {account&&<div className="in-row in-manage"><button onClick={()=>execute('test')}>Test connection</button><button onClick={()=>execute('reconnect')}>Reconnect</button><button onClick={()=>ask(true)}>Disconnect</button></div>}
 {confirm?<><p>Disconnect {account?.label}? Existing library files will stay in Mockoo.</p><footer><button onClick={()=>ask(false)}>Cancel</button><button className="button secondary" onClick={()=>execute('disconnect')}>Confirm disconnect</button></footer></>:<footer>
 {provider.id!=='drive'&&<button className={'button '+(account?'primary':'secondary')} onClick={()=>execute('configure')}>{account?'Save settings':'Save preferences'}</button>}
 {!account&&<button className="button primary" disabled={!state?.enabled} onClick={()=>execute('connect')}>{shop?'Connect store':'Connect'}</button>}</footer>}
 {busy&&<p role="status">Checking the service…</p>}</fieldset></>}
 </dialog></main>
}
