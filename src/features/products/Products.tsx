import {state as localStorage} from '../../persistence/state'
import {read as preferences} from '../settings/preferences'
import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,RefreshCw,Layers,Play,ShoppingBag,Search} from 'lucide-react'
import type {ShopifyArtworkSyncEvent} from '../artworks/shopify'
import {artworkRepository as ar} from '../artworks/repository'
import {templateRepository as tr} from '../templates/repository'
import {generatorRepository as repo} from '../generator/repository'
import ArtworkImage from '../artworks/ArtworkImage'
import TemplateThumbnail from '../templates/TemplateThumbnail'
import {OutputImage} from '../generator/OutputPanel'
import Results from '../bulk/Results'
import Bulk from '../bulk/Bulk'
import ProductCreator from './ProductCreator'
import {restoreDraft,compatibility} from '../bulk/model'
import {blank,disconnected,matches,productRows,type Catalog,type Rule,type Row,type StoreConnector} from './catalog'
import './products.css'

const storage='mockoo.catalog.v1'
const tabs=['Overview','Source Artwork','Assigned Templates','Generated Mockups','Activity']
const format=(date?:string)=>date?new Date(date).toLocaleString(undefined,{timeZone:preferences().timezone}):'Never'
async function fetchData(connector:StoreConnector){
 const [assets,templates,generated,stores]=await Promise.all([ar.list(),tr.list(),repo.load(),connector.stores()])
 return {...assets,templates,outputs:generated.outputs,stores}
}
const initial={search:'',status:'',collection:'',generation:'',mode:'',order:'Title'}
type Props={id:string;search:string;dirty:(v:boolean)=>void;connector?:StoreConnector}
export default function Products(props:Props){
 return props.id==='create'?<ProductCreator/>:<ShopifyCatalogue {...props}/>
}
function ShopifyCatalogue({id,search,dirty,connector=disconnected}:Props){
 const [data,setData]=useState<Awaited<ReturnType<typeof fetchData>>>(),[catalog,set]=useState<Catalog>({}),[domain,store]=useState('')
 const [filters,filter]=useState(initial),[page,turn]=useState(0),[tab,open]=useState(tabs[0]),[selected,choose]=useState<string[]>([]),[review,mark]=useState<string[]>([])
 const [error,fail]=useState(''),[busy,wait]=useState(false),[assigning,assign]=useState(false),[picks,pick]=useState<string[]>([])
 const [batch,launch]=useState<{key:string;assignments:Record<string,string[]>}>()
 const dialog=useRef<HTMLDialogElement>(null),controller=useRef<AbortController|null>(null)
 async function refresh(){try{setData(await fetchData(connector))}catch(e){fail(String(e))}}
 useEffect(()=>{try{set(JSON.parse(localStorage.getItem(storage)||'{}'));store(id?decodeURIComponent(id.split('~')[0]):sessionStorage.getItem('shop-domain')||preferences().store);void refresh()}catch(e){fail(String(e))}return()=>{controller.current?.abort();dirty(false)}},[])
 useEffect(()=>{if(assigning)dialog.current?.showModal();else dialog.current?.close()},[assigning])
 const active=domain||data?.stores[0]||''
 const pending=useRef(new Map<string,ShopifyArtworkSyncEvent>())
 useEffect(()=>{
 if(!data?.stores.includes(active)||!catalog[active]?.auto||!connector.subscribe)return
 return connector.subscribe(active,event=>{
 if(event.shopDomain!==active)return
 pending.current.set(event.productId,event)
 if(!controller.current)void sync(event)
 })
 },[active,data,catalog,connector])
 useEffect(()=>{
 if(!busy&&catalog[active]?.auto&&data?.stores.includes(active)){
 const next=Array.from(pending.current.values()).find(e=>e.shopDomain===active)
 if(next)void sync(next)
 }
 },[busy,active])
 if(!data)return <main>{error||'Loading Shopify products…'}{error&&<button onClick={refresh}>Retry</button>}</main>
 const domains=[...new Set([...data.stores,...Object.keys(catalog),...data.artworks.flatMap(a=>a.product?[a.product.storeDomain]:[])])]
 const shop=domains.includes(domain)?domain:domains[0]||'',connected=data.stores.includes(shop),prefs=catalog[shop]||blank
 const rows=productRows(shop,data.artworks,prefs),current=rows.find(r=>encodeURIComponent(shop)+'~'+encodeURIComponent(r.id)===id)
 const chosen=current?[current]:rows.filter(r=>selected.includes(r.id))
 const back=<a href="#/products"><ArrowLeft size={15}/> Shopify Products</a>
 const key='shop-batch-'+shop
 const jobs=rows.flatMap(r=>r.source?restoreDraft(localStorage.getItem(key+'/'+r.source.id))?.jobs||[]:[])
 const outputs=(r:Row)=>data.outputs.filter(o=>o.product?.storeDomain===shop&&o.product.productId===r.id)
 const templates=(r:Row)=>matches(r,data.templates)
 const assigned=(r:Row)=>templates(r).filter(t=>r.rule.templates?.includes(t.id))
 const progress=(r:Row)=>{
 const entries=jobs.filter(j=>j.artworkId===r.source?.id)
 if(entries.length)return entries.filter(j=>j.status==='complete').length+'/'+entries.length+' · '+(entries.some(j=>j.status==='failed')?'Failed':entries.some(j=>j.status==='cancelled')?'Cancelled':entries.every(j=>j.status==='complete')?'Complete':'Pending')
 return outputs(r).length?'Generated':!r.source?'Needs source':assigned(r).length?'Ready':'Needs templates'
 }
 function persist(values:Partial<typeof prefs>){
 const next={...catalog,[shop]:{...prefs,...values}}
 try{localStorage.setItem(storage,JSON.stringify(next));set(next);fail('');return true}catch(e){fail(String(e));return false}
 }
 function update(items:Row[],changes:(r:Row)=>Partial<Rule>,message:string){
 const rules={...prefs.rules}
 for(const r of items)rules[r.id]={...r.rule,...changes(r),activity:[new Date().toLocaleString()+' · '+message,...r.rule.activity||[]]}
 return persist({rules})
 }
 async function sync(event?:ShopifyArtworkSyncEvent){
 if(controller.current)return
 if(event)pending.current.delete(event.productId)
 const target=event?.productId||current?.id
 if(!connected)return fail('Shopify is disconnected. No products were synchronized.')
 const c=new AbortController();controller.current=c;wait(true)
 try{
 const result=await connector.sync(shop,{productId:target,event,auto:!!prefs.auto,rules:prefs.rules},c.signal)
 c.signal.throwIfAborted()
 if(!Date.parse(result.syncedAt)||result.products.some(p=>p.storeDomain!==shop)||target&&!result.products.some(p=>p.productId===target))throw Error('Incomplete product sync. Check the store and retry.')
 persist({error:undefined,syncedAt:target?prefs.syncedAt:result.syncedAt,products:target?[...prefs.products.filter(p=>p.productId!==target),...result.products.filter(p=>p.productId===target)]:result.products})
 await refresh()
 }catch(e){if(!c.signal.aborted)persist({error:String(e)})}finally{controller.current=null;wait(false)}
 }
 function generate(){
 if(!chosen.length||chosen.some(r=>!assigned(r).length))return fail('Choose a source and assign compatible templates for every selected product first.')
 const assignments=Object.fromEntries(chosen.map(r=>[r.source!.id,assigned(r).map(t=>t.id)]))
 fail('');launch({key,assignments})
 }
 const collections=(r:Row)=>r.p.collections||(!r.sample?[]:data.groups.filter(g=>r.source?.collectionIds.includes(g.id)).map(g=>g.name))
 const variants=(r:Row)=>r.p.variants||[...new Set(r.gallery.flatMap(a=>a.product?.variantId?[a.product.variantId]:[]))]
 function change(field:keyof typeof initial,value:string){filter({...filters,[field]:value});turn(0);choose([])}
 const visible=rows.filter(r=>[filters.search,search].every(q=>[r.p.name,r.p.sku,r.id,...variants(r),...collections(r)].join(' ').toLowerCase().includes(q.trim().toLowerCase()))&&(!filters.status||filters.status===(r.p.status||'Unknown'))&&(!filters.collection||collections(r).includes(filters.collection))&&(!filters.generation||progress(r).endsWith(filters.generation))&&(!filters.mode||filters.mode===(r.rule.automatic?'Automatic':'Manual'))).sort((a,b)=>filters.order==='SKU'?a.p.sku.localeCompare(b.p.sku):filters.order==='Last synced'?(b.p.syncedAt||'').localeCompare(a.p.syncedAt||''):a.p.name.localeCompare(b.p.name))
 const options={status:['Active','Draft','Archived','Unknown'],collection:[...new Set(rows.flatMap(collections))],generation:['Ready','Needs templates','Needs source','Generated','Complete','Pending','Cancelled','Failed'],mode:['Manual','Automatic'],order:['Title','SKU','Last synced']}
 const sceneChoices=data.templates.filter(t=>chosen.some(r=>r.source&&compatibility(r.source,t).allowed))
 const start=<><button className="button secondary" disabled={!chosen.length} onClick={()=>{pick(chosen.length===1?assigned(chosen[0]).map(t=>t.id):[]);assign(true)}}><Layers size={15}/> Assign templates</button>
 <button className="button primary" disabled={!chosen.length} onClick={generate}><Play size={14}/>{chosen.length>1?'Bulk generate':'Generate mockups'}</button></>
 const syncButton=<button className="button secondary" onClick={()=>sync()} disabled={busy||!shop}><RefreshCw size={15}/>{busy?'Syncing…':prefs.error||current?.p.error?'Retry sync':'Sync now'}</button>
 function auto(r:Row){return <label><input type="checkbox" aria-label={'Automatic generation for '+r.p.name} checked={!!r.rule.automatic} onChange={e=>update([r],()=>({automatic:e.target.checked}),e.target.checked?'Automatic generation requested':'Automatic generation disabled')}/> Auto</label>}
 const card=(r:Row)=><div className="sp-img">{r.source?<ArtworkImage artwork={r.source}/>:<ShoppingBag/>}</div>
 if(batch)return <><div className="project-return"><button onClick={()=>{if(JSON.parse(localStorage.getItem(key)||'{}').status==='running'&&!confirm('Stop the current generation and return to products?'))return;launch(undefined);void refresh()}}>← Back to products</button> · {chosen.length} products</div><Bulk catalog={batch}/></>
 if(id&&!current)return <main>{back}<p>Product unavailable in this catalogue.</p></main>
 const r=current,files=r?outputs(r):[],approved=files.filter(o=>review.includes(o.id)&&o.review==='Approved'&&!o.sampleProduct&&o.sync!=='Published')
 const source=r?.source
 return <main className="bulk pc sp">
 {r&&back}
 <div className="br"><div><h1>{r?r.p.name:'Shopify Products'}</h1><p>{r?r.p.sku+' · '+r.id+' · '+shop:'Manage source artwork, template assignments and product galleries.'}</p></div>
 {!r&&<><select aria-label="Shopify store" disabled={busy} value={shop} onChange={e=>{store(e.target.value);sessionStorage.setItem('shop-domain',e.target.value);filter(initial);choose([]);turn(0);fail('')}}>{!shop&&<option>No stores</option>}{domains.map(d=><option key={d}>{d}</option>)}</select><a className="button secondary" href="#/products/create">Create draft products</a></>}{syncButton}</div>
 <section className="br"><strong>{connected?'Connected':rows.length&&rows.every(x=>x.sample)?'Sample catalogue · Disconnected':'Store disconnected'}</strong>
 <span>Last synced · {format(r?r.p.syncedAt:prefs.syncedAt)}</span>
 {r?auto(r):<label><input type="checkbox" disabled={!shop||busy} checked={!!prefs.auto} onChange={e=>persist({auto:e.target.checked})}/> Automatic sync</label>}
 <small>{connected?'Sync to apply local automation settings.':'Automation preferences are local until connected.'}</small></section>
 {(error||prefs.error||r?.p.error)&&<p role="alert">{error||prefs.error||r?.p.error}</p>}
 <fieldset disabled={busy}>
 {!r?<><div className="br pc-tools"><label><Search size={17}/><input placeholder="Search title, SKU or product ID" value={filters.search} onChange={e=>change('search',e.target.value)}/></label>
 {(Object.keys(options) as (keyof typeof options)[]).map(k=><select key={k} aria-label={k} value={filters[k]} onChange={e=>change(k,e.target.value)}>{k!=='order'&&<option value="">All {k==='status'?'statuses':k==='generation'?'generation states':k+'s'}</option>}{options[k].map(v=><option key={v}>{v}</option>)}</select>)}</div>
 <div className="br"><strong>{visible.length} products · {chosen.length} selected</strong>{start}</div>
 {visible.length?<div className="bscroll"><table><thead><tr><th><input aria-label="Select all matching products" type="checkbox" checked={chosen.length===visible.length} onChange={e=>choose(e.target.checked?visible.map(r=>r.id):[])}/> Product</th>{['Collection','Variants','Status','Templates','Generation','Automation','Last synced'].map(v=><th key={v}>{v}</th>)}</tr></thead>
 <tbody>{visible.slice(page*30,page*30+30).map(row=><tr key={row.id}><th><div className="sp-product"><input aria-label={'Select '+row.p.name} type="checkbox" checked={selected.includes(row.id)} onChange={e=>choose(e.target.checked?[...selected,row.id]:selected.filter(x=>x!==row.id))}/><a href={'#/products/'+encodeURIComponent(shop)+'~'+encodeURIComponent(row.id)}>{card(row)}<b>{row.p.name}<small>{row.p.sku}</small></b></a></div></th>
 <td>{collections(row).join(', ')||'—'}</td><td title={variants(row).join(', ')}>{variants(row).length||'—'}</td><td>{row.p.status||'Unknown'}</td><td>{assigned(row).length}</td><td>{progress(row)}</td><td>{auto(row)}</td><td>{row.p.error?'Sync error':format(row.p.syncedAt)}</td></tr>)}</tbody></table></div>:<section className="pc-empty">{rows.length?'No matching products. Adjust the filters.':'No imported products. Connect a Shopify store to synchronize its catalogue.'}</section>}
 {visible.length>30&&<div className="br"><button disabled={!page} onClick={()=>turn(page-1)}>Previous</button>{page+1} / {Math.ceil(visible.length/30)}<button disabled={(page+1)*30>=visible.length} onClick={()=>turn(page+1)}>Next</button></div>}</>:<>
 <div className="pc-tabs">{tabs.map(t=><button key={t} aria-pressed={tab===t} onClick={()=>open(t)}>{t}</button>)}</div>
 {tab==='Overview'&&<section className="pc-info">{card(r)}<div><h2>{source?.name||'Choose source artwork'}</h2><p>{source&&source.width+' × '+source.height+' px · '}{r.p.status||'Status unknown'} · {collections(r).join(', ')||'No known collections'}</p><p>Variants · {variants(r).join(', ')||'Unavailable'}</p><p>{assigned(r).length} assigned templates · {files.length} mockups · {progress(r)}</p><div className="br">{start}</div></div></section>}
 {tab==='Source Artwork'&&<section><h2>Original product images</h2><p>Automatic selection uses the largest unmodified original. Choosing an image changes future renders only.</p>
 <button className="button secondary" onClick={()=>update([r],()=>({source:undefined}),'Restored automatic source selection')}>Use automatic selection</button>
 <div className="pc-grid">{r.candidates.map(a=><article key={a.id}><label><div className="pc-cover"><ArtworkImage artwork={a}/></div><input type="radio" name="source" checked={source?.id===a.id} onChange={()=>update([r],()=>({source:a.id}),'Selected '+a.name)}/>{a.name}</label><p>{a.width} × {a.height} · {a.localOverride?'Local replacement':'Original'}</p></article>)}</div></section>}
 {(tab==='Assigned Templates'||tab==='Overview')&&<section><div className="br"><h2>{tab==='Overview'?'Recommended templates':'Assigned templates · '+assigned(r).length}</h2>{tab!=='Overview'&&start}</div>
 <p>Matched to all configured replacement areas by orientation and aspect ratio. Sample scenes use canvas estimates.</p>
 {!templates(r).length&&<p>No compatible templates. Check the source image or configure another PSD.</p>}
 <div className="pc-grid">{templates(r).map(t=><article key={t.id}><div className="pc-cover"><TemplateThumbnail template={t}/></div><strong>{t.name}</strong><p>{source&&compatibility(source,t).reason}</p>
 <button className="button secondary" onClick={()=>{const exists=r.rule.templates?.includes(t.id);update([r],()=>({templates:exists?r.rule.templates?.filter(x=>x!==t.id):[...r.rule.templates||[],t.id]}),(exists?'Removed ':'Assigned ')+t.name)}}>{r.rule.templates?.includes(t.id)?'Remove assignment':'Assign template'}</button></article>)}</div></section>}
 {tab==='Generated Mockups'&&<section><div className="br"><h2>Gallery review</h2>{start}</div>
 <div className="bsources"><div><h3>Imported Shopify images</h3>{r.gallery.map(a=><div className="pc-cover" key={a.id}><ArtworkImage artwork={a} original/></div>)}</div>
 <div><h3>Generated mockups</h3>{!files.length&&<p>No saved renders for this product yet.</p>}
 {files.map(o=><article key={o.id}><div className="pc-cover"><OutputImage output={o}/></div><label><input type="checkbox" checked={review.includes(o.id)} onChange={e=>mark(e.target.checked?[...review,o.id]:review.filter(x=>x!==o.id))}/>{o.filename}</label><p>{o.review||'In review'} · {o.sync||'Not Published'}</p></article>)}</div></div>
 <button className="button secondary" disabled={!review.length} onClick={async()=>{try{await repo.editOutputs(review,o=>({...o,review:'Approved'}));await refresh()}catch(e){fail(String(e))}}}>Approve selected</button>
 <p>Only approved, unpublished images are eligible. Original gallery images are preserved.</p>
 <Results key={approved.map(o=>o.id).join()} outputs={approved} disabled={!connected||r.sample} onSync={refresh}/></section>}
 {tab==='Activity'&&<section><h2>Product activity</h2><p>Last synced · {format(r.p.syncedAt)}</p>{r.rule.activity?.map((v,i)=><p className="pc-event" key={i}>{v}</p>)}{jobs.filter(j=>j.artworkId===source?.id).map(j=><p key={j.id}>{data.templates.find(t=>t.id===j.templateId)?.name} · {j.stage} {j.error}</p>)}{files.map(o=><p key={o.id}>{format(o.createdAt)} · {o.filename} · {o.sync||'Not Published'}</p>)}</section>}
 </>}
 </fieldset>
 <dialog ref={dialog} onCancel={()=>assign(false)}><div className="br"><h2>Assign templates · {chosen.length} products</h2><button onClick={()=>assign(false)}>Cancel</button></div>
 <p>{chosen.length===1?'Choose templates for this product.':'Add templates to compatible products only. Existing assignments are retained.'}</p>
 {!sceneChoices.length&&<p>No compatible templates for these sources.</p>}
 <div className="pc-grid">{sceneChoices.map(t=><article key={t.id}><label><div className="pc-cover"><TemplateThumbnail template={t}/></div><input type="checkbox" checked={picks.includes(t.id)} onChange={e=>pick(e.target.checked?[...picks,t.id]:picks.filter(v=>v!==t.id))}/>{t.name}</label><p>{chosen.filter(r=>r.source&&compatibility(r.source,t).allowed).length} compatible products</p></article>)}</div>
 <button className="button primary" disabled={chosen.length>1&&!picks.length} onClick={()=>{if(update(chosen,r=>({templates:[...new Set([...(chosen.length===1?[]:r.rule.templates||[]),...templates(r).filter(t=>picks.includes(t.id)).map(t=>t.id)])]}),'Updated template assignments'))assign(false)}}>Save assignments</button></dialog>
 </main>
}
