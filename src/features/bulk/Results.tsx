import {useState} from 'react'
import {buildZip,downloadBlob} from '../generator/zip'
import {shopifyMockupPublisher as shop,validatePublish} from '../generator/publishing'
import type {GeneratedMockup} from '../generator/model'
import {OutputImage} from '../generator/OutputPanel'
import {outputPath} from './model'
export default function Results({outputs,disabled}:{outputs:GeneratedMockup[],disabled:boolean}){
 const [product,group]=useState(false),[msg,note]=useState(''),[busy,set]=useState(false)
 const products=new Map<string,GeneratedMockup[]>()
 for(const o of outputs)if(o.product&&!o.sampleProduct){const id=JSON.stringify([o.product.storeDomain,o.product.productId]);products.set(id,[...products.get(id)||[],o])}
 async function zip(){set(true);try{downloadBlob(await buildZip(outputs.map(o=>({name:outputPath(o,product?'product':'artwork'),blob:o.blob})),true),'mockups.zip')}catch(e){note(String(e))}finally{set(false)}}
 async function publish(list:GeneratedMockup[]){
 if(validatePublish(list,true)||!shop.connected)return
 const product=list[0].product!,key='publish-'+JSON.stringify(list.map(o=>o.id).sort())
 set(true)
 try{if(localStorage.getItem(key))throw Error('Already submitted. Check Shopify before submitting again.')
 localStorage.setItem(key,'pending')
 const r=await shop.publish({product,placement:'append',images:list.map((o,i)=>({outputId:o.id,filename:o.filename,blob:o.blob,altText:o.artworkName,position:i+1}))},new AbortController().signal)
 if(r.productId!==product.productId||r.storeDomain!==product.storeDomain||r.mediaIds.length!==list.length||r.mediaIds.some(id=>!id))throw Error('Incomplete receipt. Check Shopify.')
 localStorage.setItem(key,JSON.stringify(r));note('Published to '+product.name)
 }catch(e){note(String(e))}finally{set(false)}
 }
 return <fieldset disabled={disabled||busy}><div className="br"><h2>Outputs</h2><select aria-label="ZIP folders" onChange={e=>group(e.target.value==='Product')}><option>Artwork</option><option>Product</option></select><button className="button secondary" disabled={!outputs.length} onClick={zip}>Download all as ZIP</button></div>
 <p role="status">{msg}</p>
 {outputs.map(o=><button key={o.id} onClick={()=>downloadBlob(o.blob,o.filename)}>{o.filename}</button>)}
 <p>Shopify · {shop.connected?'Review linked products before publishing':'Publishing disconnected'} · {products.size} linked products</p>
 {[...products].map(([id,list])=><details key={id}><summary>{list[0].product!.name} · {id}</summary>{list.map(o=><div key={o.id}><OutputImage output={o}/>{o.filename}</div>)}<form onSubmit={e=>{e.preventDefault();void publish(list)}}><label><input required type="checkbox"/> I reviewed these images in the displayed order</label><button disabled={!shop.connected}>Publish to Shopify</button></form></details>)}</fieldset>
}
