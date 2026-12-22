import {useEffect,useMemo,useState} from 'react'
import {ArrowLeft,Check,ExternalLink,LoaderCircle,Plus,ShoppingBag,Trash2,Upload} from 'lucide-react'
import {artworkRepository} from '../artworks/repository'
import type {Artwork} from '../artworks/types'
import ArtworkImage from '../artworks/ArtworkImage'
import {generatorRepository} from '../generator/repository'
import type {GeneratedMockup} from '../generator/model'
import {OutputImage} from '../generator/OutputPanel'
import {bytesOf} from '../../persistence/files'
import {providers,service} from '../integrations/service'
import {createShopifyDraft,shopifyCollections,shopifyMetaobjects,shopifyProductSchema,shopifyUploadTargets,uploadShopifyMockup,type ShopifyCollection,type ShopifyMetaDefinition,type ShopifyMetaobject,type ShopifyMetaobjectDefinition,type ShopifyMetafield} from '../integrations/shopify'
import './product-creator.css'

type Fields={
 title:string;descriptionHtml:string;seoTitle:string;seoDescription:string;price:string;compareAtPrice:string
 sku:string;vendor:string;productType:string;tags:string;collectionIds:string[];outputIds:string[]
 metaobjectValues:Record<string,string>;metafields:ShopifyMetafield[]
}
type CreationResult={artworkId:string;artworkName:string;productId?:string;adminUrl?:string;status:'created'|'failed';message:string}
const shopifyProvider=providers.find(provider=>provider.id==='shopify')!
const MAX_SHOPIFY_IMAGE_BYTES=20*1024*1024
const initialFields=(artwork:Artwork,outputs:GeneratedMockup[]):Fields=>({
 title:artwork.name,descriptionHtml:'',seoTitle:artwork.name,seoDescription:'',price:'',compareAtPrice:'',
 sku:artwork.product?.sku||'',vendor:'',productType:'',tags:'',collectionIds:[],
 outputIds:outputs.map(output=>output.id),metaobjectValues:{},metafields:[]
})
const formatName=(output:GeneratedMockup)=>output.filename

export default function ProductCreator(){
 const [artworks,setArtworks]=useState<Artwork[]>([]),[outputs,setOutputs]=useState<GeneratedMockup[]>([])
 const [accounts,setAccounts]=useState<{id:string;label:string}[]>([]),[shop,setShop]=useState(''),[currency,setCurrency]=useState('')
 const [collections,setCollections]=useState<ShopifyCollection[]>([])
 const [definitions,setDefinitions]=useState<{metafields:ShopifyMetaDefinition[];metaobjects:ShopifyMetaobjectDefinition[]}>({metafields:[],metaobjects:[]})
 const [entries,setEntries]=useState<Record<string,ShopifyMetaobject[]>>({})
 const [fields,setFields]=useState<Record<string,Fields>>({}),[selected,select]=useState<string[]>([]),[query,setQuery]=useState('')
 const [results,setResults]=useState<CreationResult[]>([]),[error,fail]=useState(''),[busy,setBusy]=useState(false),[progress,setProgress]=useState('')
 const [loading,setLoading]=useState(true)
 useEffect(()=>{
  const controller=new AbortController()
  Promise.all([artworkRepository.list(),generatorRepository.load(),service.inspect(shopifyProvider,controller.signal)]).then(([assets,generated,status])=>{
   if(controller.signal.aborted)return
   const real=assets.artworks.filter(artwork=>!artwork.sample)
   setArtworks(real);setOutputs(generated.outputs)
   const connected=status.accounts.filter(account=>account.status==='connected').map(account=>({id:account.id,label:account.label}))
   setAccounts(connected);setShop(connected[0]?.id||'')
   const byArtwork=new Map<string,GeneratedMockup[]>()
   for(const output of generated.outputs){const list=byArtwork.get(output.artworkId)||[];list.push(output);byArtwork.set(output.artworkId,list)}
   setFields(Object.fromEntries(real.map(artwork=>[artwork.id,initialFields(artwork,byArtwork.get(artwork.id)||[])])))
  }).catch(reason=>{if(!controller.signal.aborted)fail(reason instanceof Error?reason.message:'Could not load product creation data.')})
   .finally(()=>{if(!controller.signal.aborted)setLoading(false)})
  return()=>controller.abort()
 },[])
 useEffect(()=>{
  if(!shop)return
  const controller=new AbortController()
  setCollections([]);setCurrency('');setDefinitions({metafields:[],metaobjects:[]});setEntries({})
  shopifyCollections(shop,controller.signal).then(result=>{setCollections(result.collections);setCurrency(result.currencyCode)}).catch(reason=>{if(!controller.signal.aborted)fail(reason instanceof Error?reason.message:'Could not load Shopify collections.')})
  shopifyProductSchema(shop,controller.signal).then(setDefinitions).catch(reason=>{if(!controller.signal.aborted)fail('Product metadata definitions could not be loaded. Products can still be created without custom metaobjects. '+(reason instanceof Error?reason.message:''))})
  return()=>controller.abort()
 },[shop])
 const visibleArtworks=useMemo(()=>artworks.filter(artwork=>artwork.product?.storeDomain!==shop&&[artwork.name,artwork.fileName].some(value=>value.toLowerCase().includes(query.trim().toLowerCase()))),[artworks,shop,query])
 const chosen=visibleArtworks.filter(artwork=>selected.includes(artwork.id))
 const outputFor=(id:string)=>outputs.filter(output=>output.artworkId===id)
 function edit(id:string,patch:Partial<Fields>){
  setFields(current=>({...current,[id]:{...current[id],...patch}}))
 }
 function toggleArtwork(id:string){
  select(current=>current.includes(id)?current.filter(value=>value!==id):[...current,id])
 }
 function toggleVisible(){
  const ids=visibleArtworks.map(artwork=>artwork.id)
  select(current=>ids.length>0&&ids.every(id=>current.includes(id))?current.filter(id=>!ids.includes(id)):[...new Set([...current,...ids])])
 }
 function metaobjectType(definition:ShopifyMetaDefinition){
  const id=definition.validations.find(item=>item.name==='metaobject_definition_id')?.value
  return definitions.metaobjects.find(item=>item.id===id)
 }
 async function loadEntries(type:string){
  if(entries[type])return
  try{setEntries(current=>({...current,[type]:[]}));const values=await shopifyMetaobjects(shop,type);setEntries(current=>({...current,[type]:values}))}
  catch(reason){setEntries(current=>{const next={...current};delete next[type];return next});fail(reason instanceof Error?reason.message:'Could not load Shopify metaobject entries.')}
 }
 function addMetafield(id:string){
  edit(id,{metafields:[...fields[id].metafields,{namespace:'custom',key:'',type:'single_line_text_field',value:''}]})
 }
 function updateMetafield(id:string,index:number,patch:Partial<ShopifyMetafield>){
  edit(id,{metafields:fields[id].metafields.map((field,i)=>i===index?{...field,...patch}:field)})
 }
 async function createProducts(){
  fail('');setResults([])
  if(!shop)return fail('Connect a Shopify store first.')
  if(!chosen.length)return fail('Select at least one artwork.')
  const invalid=chosen.find(artwork=>{
   const draft=fields[artwork.id],selectedOutputs=outputFor(artwork.id).filter(output=>draft.outputIds.includes(output.id))
   return !draft.title.trim()||!draft.price.trim()||!selectedOutputs.length||selectedOutputs.length>15
  })
  if(invalid)return fail(`Check ${invalid.name}: enter a title and price, and select 1–15 generated mockups.`)
  const oversized=chosen.find(artwork=>outputFor(artwork.id).some(output=>fields[artwork.id].outputIds.includes(output.id)&&output.blob.size>MAX_SHOPIFY_IMAGE_BYTES))
  if(oversized)return fail(`One or more selected mockups for ${oversized.name} exceed Shopify's 20 MB image limit.`)
  setBusy(true);setProgress(`Preparing 0 of ${chosen.length} draft products…`)
  const created:CreationResult[]=[]
  try{
   for(const [index,artwork] of chosen.entries()){
    const draft=fields[artwork.id],images=outputFor(artwork.id).filter(output=>draft.outputIds.includes(output.id))
    try{
     setProgress(`${artwork.name} · preparing ${images.length} mockups (${index+1}/${chosen.length})`)
     const targets=await shopifyUploadTargets(shop,images.map(output=>({filename:output.filename,mimeType:output.format==='JPEG'?'image/jpeg':output.format==='PNG'?'image/png':'image/webp',fileSize:output.blob.size})))
     const media:{resourceUrl:string;altText:string}[]=[]
     for(const [i,output] of images.entries()){
      const resourceUrl=await uploadShopifyMockup(targets[i],await bytesOf(output.blob),output.filename)
      media.push({resourceUrl,altText:`${artwork.name} mockup · ${output.templateName}`})
      setProgress(`${artwork.name} · uploaded ${i+1} of ${images.length} mockups`)
     }
     const metaobjects=definitions.metafields.filter(definition=>['metaobject_reference','list.metaobject_reference'].includes(definition.type.name)).flatMap(definition=>{
      const value=draft.metaobjectValues[definition.id]
      return value?[{namespace:definition.namespace,key:definition.key,type:definition.type.name,value}]:[]
     })
     const result=await createShopifyDraft({
      shopDomain:shop,artworkId:artwork.id,title:draft.title,descriptionHtml:draft.descriptionHtml,
      seoTitle:draft.seoTitle,seoDescription:draft.seoDescription,price:draft.price,compareAtPrice:draft.compareAtPrice,
      sku:draft.sku,vendor:draft.vendor,productType:draft.productType,tags:draft.tags.split(',').map(tag=>tag.trim()).filter(Boolean),
      collectionIds:draft.collectionIds,metafields:[...metaobjects,...draft.metafields],media
     })
     created.push({artworkId:artwork.id,artworkName:artwork.name,productId:result.productId,adminUrl:result.adminUrl,status:'created',message:result.warning|| (result.alreadyCreated?'Already created in Shopify':'Draft product created')})
    }catch(reason){
     created.push({artworkId:artwork.id,artworkName:artwork.name,status:'failed',message:reason instanceof Error?reason.message:'Product creation failed.'})
    }
    setResults([...created]);setProgress(`Finished ${index+1} of ${chosen.length} products`)
   }
  }finally{setBusy(false)}
 }
 if(loading)return <main className="product-creator"><p>Loading artworks and Shopify store…</p></main>
 return <main className="product-creator">
  <header className="br"><div><a href="#/products"><ArrowLeft size={15}/> Shopify Products</a><h1>Create products from mockups</h1><p>One Shopify draft product per artwork. Generated mockups are added to its media gallery.</p></div><span className="draft-badge">DRAFT</span></header>
  {error&&<p role="alert">{error}</p>}
  {!accounts.length?<section className="pc-empty"><ShoppingBag size={36}/><h2>Connect Shopify to continue</h2><p>Product creation uses a secure server-side Shopify connection. No Shopify credentials are stored in this browser.</p><a className="button primary" href="#/integrations">Open Integrations</a></section>:<>
   <section className="product-creator-store"><label>Shopify store<select value={shop} disabled={busy} onChange={event=>{setShop(event.target.value);select([]);setResults([])}}>{accounts.map(account=><option key={account.id} value={account.id}>{account.label}</option>)}</select></label><span>Products will be created as Drafts and will not be published to sales channels.</span></section>
   <section><div className="br"><h2>Choose artworks</h2><span>{selected.length} selected</span><input aria-label="Search artworks for products" placeholder="Search artworks" value={query} onChange={event=>setQuery(event.target.value)}/><button disabled={busy} onClick={toggleVisible}>{visibleArtworks.length&&visibleArtworks.every(artwork=>selected.includes(artwork.id))?'Clear visible':'Select visible'}</button></div>
    {!visibleArtworks.length?<p>No eligible artworks found. Imported Shopify originals for this store are excluded to avoid accidental duplicates.</p>:<div className="product-creator-artworks">{visibleArtworks.map(artwork=><label key={artwork.id} className={selected.includes(artwork.id)?'selected':''}><input type="checkbox" checked={selected.includes(artwork.id)} disabled={busy} onChange={()=>toggleArtwork(artwork.id)}/><ArtworkImage artwork={artwork}/><span><strong>{artwork.name}</strong><small>{artwork.width} × {artwork.height} · {outputFor(artwork.id).length} mockups</small></span></label>)}</div>}
   </section>
   {chosen.map((artwork,index)=>{
    const draft=fields[artwork.id],mockups=outputFor(artwork.id)
    if(!draft)return null
    return <section className="product-creator-form" key={artwork.id}>
     <div className="br"><div><h2>{index+1}. {artwork.name}</h2><small>Product details are independent for each artwork.</small></div><ArtworkImage artwork={artwork}/></div>
     <div className="product-creator-fields">
      <label>Product title<input maxLength={255} value={draft.title} onChange={event=>edit(artwork.id,{title:event.target.value})}/></label>
      <label>Description<textarea rows={5} value={draft.descriptionHtml} onChange={event=>edit(artwork.id,{descriptionHtml:event.target.value})}/></label>
      <label>Price{currency&&` · ${currency}`}<input type="number" min="0" step="0.01" value={draft.price} onChange={event=>edit(artwork.id,{price:event.target.value})} required/></label>
      <label>Compare-at price{currency&&` · ${currency}`}<input type="number" min="0" step="0.01" value={draft.compareAtPrice} onChange={event=>edit(artwork.id,{compareAtPrice:event.target.value})}/></label>
      <label>SKU<input maxLength={100} value={draft.sku} onChange={event=>edit(artwork.id,{sku:event.target.value})}/></label>
      <label>Vendor<input value={draft.vendor} onChange={event=>edit(artwork.id,{vendor:event.target.value})}/></label>
      <label>Product type<input value={draft.productType} onChange={event=>edit(artwork.id,{productType:event.target.value})}/></label>
      <label>Tags <small>Comma-separated</small><input value={draft.tags} onChange={event=>edit(artwork.id,{tags:event.target.value})}/></label>
      <label>SEO title<input maxLength={70} value={draft.seoTitle} onChange={event=>edit(artwork.id,{seoTitle:event.target.value})}/></label>
      <label>SEO description<textarea rows={3} maxLength={320} value={draft.seoDescription} onChange={event=>edit(artwork.id,{seoDescription:event.target.value})}/></label>
     </div>
     <div className="product-creator-options">
      <fieldset><legend>Shopify collections</legend>{collections.length?collections.map(collection=><label key={collection.id}><input type="checkbox" checked={draft.collectionIds.includes(collection.id)} disabled={busy} onChange={event=>edit(artwork.id,{collectionIds:event.target.checked?[...draft.collectionIds,collection.id]:draft.collectionIds.filter(id=>id!==collection.id)})}/>{collection.title}</label>):<small>No collections available.</small>}</fieldset>
      <fieldset><legend>Product metaobjects</legend>{definitions.metafields.filter(definition=>['metaobject_reference','list.metaobject_reference'].includes(definition.type.name)).map(definition=>{
       const objectType=metaobjectType(definition)
       if(!objectType)return null
       const options=entries[objectType.type]||[]
       const multiple=definition.type.name==='list.metaobject_reference'
       const raw=draft.metaobjectValues[definition.id]||''
       const value=multiple?(raw?JSON.parse(raw) as string[]:[]):raw
       return <label key={definition.id}>{definition.name}<select multiple={multiple} value={value} disabled={busy} onFocus={()=>void loadEntries(objectType.type)} onChange={event=>edit(artwork.id,{metaobjectValues:{...draft.metaobjectValues,[definition.id]:multiple?JSON.stringify(Array.from(event.currentTarget.selectedOptions,option=>option.value)):event.target.value}})}>{!multiple&&<option value="">None</option>}{options.map(entry=><option key={entry.id} value={entry.id}>{entry.displayName||entry.handle}</option>)}</select></label>
      })}{!definitions.metafields.some(definition=>['metaobject_reference','list.metaobject_reference'].includes(definition.type.name))&&<small>Shopify metaobject fields will appear here when the store has product reference definitions. You can also add ordinary metafields below.</small>}</fieldset>
     </div>
     <fieldset className="product-creator-custom"><legend>Additional metafields</legend>{draft.metafields.map((field,fieldIndex)=><div className="br" key={fieldIndex}>
      <input aria-label="Metafield namespace" placeholder="Namespace" value={field.namespace} onChange={event=>updateMetafield(artwork.id,fieldIndex,{namespace:event.target.value})}/>
      <input aria-label="Metafield key" placeholder="Key" value={field.key} onChange={event=>updateMetafield(artwork.id,fieldIndex,{key:event.target.value})}/>
      <select aria-label="Metafield type" value={field.type} onChange={event=>updateMetafield(artwork.id,fieldIndex,{type:event.target.value})}>{['single_line_text_field','multi_line_text_field','number_integer','number_decimal','boolean','url','date','date_time','json','color'].map(type=><option key={type}>{type}</option>)}</select>
      <input aria-label="Metafield value" placeholder="Value" value={field.value} onChange={event=>updateMetafield(artwork.id,fieldIndex,{value:event.target.value})}/>
      <button aria-label="Remove metafield" onClick={()=>edit(artwork.id,{metafields:draft.metafields.filter((_,i)=>i!==fieldIndex)})}><Trash2 size={15}/></button>
     </div>)}<button className="text-button" disabled={busy} onClick={()=>addMetafield(artwork.id)}><Plus size={14}/>Add metafield</button></fieldset>
     <fieldset className="product-creator-mockups"><legend>Mockups to add · {draft.outputIds.length} selected</legend>{mockups.length?mockups.map(output=><label key={output.id}><input type="checkbox" checked={draft.outputIds.includes(output.id)} disabled={busy} onChange={event=>edit(artwork.id,{outputIds:event.target.checked?[...draft.outputIds,output.id]:draft.outputIds.filter(id=>id!==output.id)})}/><OutputImage output={output}/><span>{formatName(output)}</span></label>):<p>Generate mockups for this artwork before creating a product.</p>}</fieldset>
    </section>
   })}
   {busy&&<p role="status">{progress}</p>}
   {!!results.length&&<section><h2>Creation results</h2>{results.map(result=><p key={result.artworkId} role={result.status==='failed'?'alert':'status'} className={result.status}>{result.status==='created'?<Check size={15}/>:null}{result.artworkName} · {result.message} {result.adminUrl&&<a href={result.adminUrl} target="_blank" rel="noreferrer">Open product <ExternalLink size={13}/></a>}</p>)}</section>}
   <footer className="product-creator-footer"><span>{chosen.length} products · Draft status · {selected.reduce((total,id)=>total+(fields[id]?.outputIds.length||0),0)} mockups</span><button className="button primary" disabled={busy||!chosen.length} onClick={()=>void createProducts()}>{busy?<LoaderCircle className="spin" size={16}/>:<Upload size={15}/>}Create {chosen.length} draft products</button></footer>
  </>}
 </main>
}
