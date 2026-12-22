import {bytesOf} from '../../persistence/files'
import {state as localStorage} from '../../persistence/state'
import {read as preferences} from '../settings/preferences'
import {uploadKeys} from '../products/catalog'
import {generatorRepository as repo} from '../generator/repository'
import {useState} from 'react'
import {buildZip,downloadBlob} from '../generator/zip'
import {shopifyMockupPublisher as shop,validatePublish} from '../generator/publishing'
import type {GeneratedMockup} from '../generator/model'
import {OutputImage} from '../generator/OutputPanel'
import {outputPath} from './model'
export default function Results({outputs,disabled,onSync,fixedGroupBy}:{onSync?:()=>void;outputs:GeneratedMockup[],disabled:boolean;fixedGroupBy?:'artwork'|'product'}){
 const [product,group]=useState(fixedGroupBy?fixedGroupBy==='product':preferences().zip==='Product'),[msg,note]=useState(''),[busy,set]=useState(false)
 const [order,reorder]=useState(outputs.map(o=>o.id)),[placement,place]=useState<'append'|'prepend'>(preferences().placement)
 function shift(id:string,n:number){const next=[...order],i=next.indexOf(id);next.splice(i,1);next.splice(n,0,id);reorder(next)}
 const products=new Map<string,GeneratedMockup[]>()
 for(const o of [...outputs].sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id)))if(o.product&&!o.sampleProduct){const id=JSON.stringify([o.product.storeDomain,o.product.productId]);products.set(id,[...products.get(id)||[],o])}
 async function zip(){set(true);try{downloadBlob(await buildZip(outputs.map(o=>({name:outputPath(o,product?'product':'artwork'),blob:o.blob})),true),'mockups.zip')}catch(e){note(String(e))}finally{set(false)}}
 async function publish(list:GeneratedMockup[]){
 if(validatePublish(list,true)||!shop.connected)return
 const product=list[0].product!,key='publish-'+JSON.stringify(list.map(o=>o.id).sort())
 let attempted=false
 const ids=list.map(o=>o.id)
 set(true)
 try{if(localStorage.getItem(key))throw Error('Already submitted. Check Shopify before submitting again.')
 const keys=await uploadKeys(list.map(o=>o.blob),product.storeDomain,product.productId)
 const saved=(await repo.load()).outputs.filter(o=>o.product?.storeDomain===product.storeDomain&&o.product?.productId===product.productId&&o.sync==='Published')
 for(const o of saved)if(keys.includes((await uploadKeys([o.blob],product.storeDomain,product.productId))[0]))throw Error('An identical image has already been published to this product.')
 if(keys.some(k=>localStorage.getItem('upload-'+k)))throw Error('Image already submitted. Check Shopify before retrying.')
 keys.forEach(k=>localStorage.setItem('upload-'+k,'pending'))
 localStorage.setItem(key,'pending')
 attempted=true
 const r=await shop.publish({product,placement,images:await Promise.all(list.map(async (o,i)=>({outputId:o.id,filename:o.filename,blob:await bytesOf(o.blob),altText:preferences().publish?product.name:o.artworkName,position:i+1})))},new AbortController().signal)
 if(r.productId!==product.productId||r.storeDomain!==product.storeDomain||r.mediaIds.length!==list.length||r.mediaIds.some(id=>!id)||new Set(r.mediaIds).size!==ids.length)throw Error('Incomplete receipt. Check Shopify.')
 await repo.editOutputs(ids,o=>({...o,sync:'Published',mediaId:r.mediaIds[ids.indexOf(o.id)]}))
 attempted=false
 keys.forEach((k,i)=>localStorage.setItem('upload-'+k,r.mediaIds[i]))
 localStorage.setItem(key,JSON.stringify(r));note('Published to '+product.name)
 }catch(e){if(attempted)await repo.editOutputs(ids,o=>({...o,sync:'Sync Failed'})).catch(()=>{});note(String(e))}finally{set(false);onSync?.()}
 }
 return <fieldset disabled={disabled||busy}>{!onSync&&<><div className="br"><h2>Outputs</h2>{!fixedGroupBy&&<select value={product?'Product':'Artwork'} aria-label="ZIP folders" onChange={e=>group(e.target.value==='Product')}><option>Artwork</option><option>Product</option></select>}<button className="button secondary" disabled={!outputs.length} onClick={zip}>Download all as ZIP</button></div>

 {outputs.map(o=><button key={o.id} onClick={()=>downloadBlob(o.blob,o.filename)}>{o.filename}</button>)}
 </>}<p role="status">{msg}</p><select aria-label="Gallery placement" value={placement} onChange={e=>place(e.target.value==='append'?'append':'prepend')}><option value="append">After existing images</option><option value="prepend">Before existing images</option></select><p>Shopify · {shop.connected?'Review linked products before publishing':'Publishing disconnected'} · {products.size} linked products</p>
 {[...products].map(([id,list])=><details key={id} open={!!onSync}><summary>{list[0].product!.name} · {id}</summary>{list.map((o,i)=><div className="br" key={o.id}><OutputImage output={o}/>{i+1}. {o.filename}<button disabled={!i} onClick={()=>shift(o.id,order.indexOf(list[i-1].id))}>Move up</button><button disabled={i===list.length-1} onClick={()=>shift(o.id,order.indexOf(list[i+1].id))}>Move down</button></div>)}<form key={placement+order.join() } onSubmit={e=>{e.preventDefault();void publish(list)}}><label><input required type="checkbox"/> I reviewed these images in the displayed order</label><button disabled={!shop.connected}>Publish to Shopify</button></form></details>)}</fieldset>
}
