import {workspace} from '../../persistence/client'
import {token} from '../../persistence/supabase'

export type ShopifyCollection={id:string;title:string}
export type ShopifyMetaDefinition={id:string;name:string;namespace:string;key:string;type:{name:string};validations:{name:string;value:string}[]}
export type ShopifyMetaobjectDefinition={id:string;type:string;name:string;fieldDefinitions:{key:string;name:string;type:{name:string}}[]}
export type ShopifyMetaobject={id:string;type:string;handle:string;displayName:string}
export type ShopifyUploadTarget={url:string;resourceUrl:string;parameters:{name:string;value:string}[]}
export type ShopifyMetafield={namespace:string;key:string;type:string;value:string}
export type ShopifyProductDraft={
 shopDomain:string;artworkId:string;title:string;descriptionHtml:string;seoTitle:string;seoDescription:string
 price:string;compareAtPrice:string;sku:string;vendor:string;productType:string;tags:string[];collectionIds:string[]
 metafields:ShopifyMetafield[];media:{resourceUrl:string;altText:string}[]
}

type JsonRecord=Record<string,unknown>
async function request<T extends JsonRecord>(path:string,shopDomain:string,body:object={},signal?:AbortSignal):Promise<T>{
 const access=await token()
 const headers:Record<string,string>={'X-Mockoo-Request':'shopify','Content-Type':'application/json'}
 if(workspace)headers['X-Workspace']=workspace.id
 if(access)headers.Authorization='Bearer '+access
 const response=await fetch('/api/integrations/shopify'+path,{
  method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers,
  body:JSON.stringify(Object.assign({},body,{shopDomain}))
 })
 if(!response.ok||!response.headers.get('content-type')?.includes('application/json')){
  let message='Shopify request failed.'
  try{const result=await response.json() as {error?:string};if(result.error)message=result.error}catch{/* Keep the explicit generic service error. */}
  throw Error(message)
 }
 return response.json() as Promise<T>
}
export async function shopifyCollections(shop:string,signal?:AbortSignal){
 const result=await request<{collections?:ShopifyCollection[];currencyCode?:string}>('/collections',shop,{},signal)
 if(!Array.isArray(result.collections))throw Error('Shopify returned an invalid collection list.')
 return {collections:result.collections,currencyCode:result.currencyCode||''}
}
export async function shopifyProductSchema(shop:string,signal?:AbortSignal){
 const result=await request<{metafields:ShopifyMetaDefinition[];metaobjects:ShopifyMetaobjectDefinition[]}>('/schema',shop,{},signal)
 if(!Array.isArray(result.metafields)||!Array.isArray(result.metaobjects))throw Error('Shopify returned an invalid product metadata schema.')
 return result
}
export async function shopifyMetaobjects(shop:string,type:string,signal?:AbortSignal){
 const result=await request<{entries?:ShopifyMetaobject[]}>('/metaobjects',shop,{type},signal)
 if(!Array.isArray(result.entries))throw Error('Shopify returned an invalid metaobject list.')
 return result.entries
}
export async function shopifyUploadTargets(shop:string,files:{filename:string;mimeType:string;fileSize:number}[],signal?:AbortSignal){
 const result=await request<{targets?:ShopifyUploadTarget[]}>('/staged-uploads',shop,{images:files},signal)
 if(!Array.isArray(result.targets)||result.targets.length!==files.length)throw Error('Shopify did not prepare every mockup upload.')
 return result.targets
}
export async function uploadShopifyMockup(target:ShopifyUploadTarget,blob:Blob,filename:string,signal?:AbortSignal){
 const url=new URL(target.url),resource=new URL(target.resourceUrl)
 if(url.protocol!=='https:'||url.hostname!=='shopify-staged-uploads.storage.googleapis.com'||resource.protocol!=='https:'||resource.hostname!=='shopify-staged-uploads.storage.googleapis.com')throw Error('Shopify returned an invalid mockup upload destination.')
 const form=new FormData()
 for(const parameter of target.parameters)form.append(parameter.name,parameter.value)
 form.append('file',blob,filename)
 const response=await fetch(url.href,{method:'POST',body:form,cache:'no-store',credentials:'omit',redirect:'error',signal})
 if(!response.ok)throw Error(`Shopify mockup upload failed (HTTP ${response.status}).`)
 return resource.href
}
export async function createShopifyDraft(product:ShopifyProductDraft,signal?:AbortSignal){
 const result=await request<{ok?:boolean;alreadyCreated?:boolean;warning?:string;productId?:string;title?:string;handle?:string;adminUrl?:string;status?:string}>('/products',product.shopDomain,product,signal)
 if(result.ok!==true||!result.productId||!result.adminUrl)throw Error('Shopify did not confirm the draft product.')
 return result
}
