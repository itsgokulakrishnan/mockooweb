import test from 'node:test'
import assert from 'node:assert/strict'
import {createHmac} from 'node:crypto'
import {shopifyInternals} from '../server/shopify.mjs'

test('encrypts Shopify access tokens with workspace-bound authenticated encryption',()=>{
 const key=Buffer.alloc(32,23),tokens={access_token:'private-shop-token',scope:'read_products,write_products'}
 const encrypted=shopifyInternals.seal(tokens,key,'workspace-1')
 assert.equal(encrypted.includes(tokens.access_token),false)
 assert.deepEqual(shopifyInternals.unseal(encrypted,key,'workspace-1'),tokens)
 assert.throws(()=>shopifyInternals.unseal(encrypted,key,'workspace-2'))
})

test('validates Shopify domains and callback configuration',()=>{
 assert.equal(shopifyInternals.shopDomain('Store-1.myshopify.com'),'store-1.myshopify.com')
 assert.throws(()=>shopifyInternals.shopDomain('https://store.myshopify.com/admin'))
 assert.equal(shopifyInternals.config({}),null)
 assert.throws(()=>shopifyInternals.config({
  SHOPIFY_API_KEY:'key',SHOPIFY_API_SECRET:'secret',
  SHOPIFY_REDIRECT_URI:'https://mockoo.example/callback',SHOPIFY_TOKEN_ENCRYPTION_KEY:'a'.repeat(64)
 }))
 const config=shopifyInternals.config({
  SHOPIFY_API_KEY:'key',SHOPIFY_API_SECRET:'secret',
  SHOPIFY_REDIRECT_URI:'https://mockoo.example/api/integrations/shopify/callback',
  SHOPIFY_TOKEN_ENCRYPTION_KEY:'a'.repeat(64)
 })
 assert.deepEqual(config.scopes,['read_products','write_products','read_metaobjects'])
})

test('verifies Shopify callback HMAC and detects altered query data',()=>{
 const secret='shopify-secret',params=new URLSearchParams({code:'temporary-code',shop:'studio.myshopify.com',state:'random-state',timestamp:'123'})
 const message=[...params.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([key,value])=>`${key}=${value}`).join('&')
 params.set('hmac',createHmac('sha256',secret).update(message).digest('hex'))
 assert.equal(shopifyInternals.validHmac(params,secret),true)
 params.set('shop','attacker.myshopify.com')
 assert.equal(shopifyInternals.validHmac(params,secret),false)
})

test('validates draft pricing, metaobject references and staged media origins',()=>{
 const draft=shopifyInternals.validateDraft({
  title:'Coastal print',descriptionHtml:'<p>Ready to hang</p>',price:'48.00',compareAtPrice:'60',
  seoTitle:'Coastal wall print',seoDescription:'A quiet coastline in blue.',
  metafields:[{namespace:'custom',key:'artist',type:'metaobject_reference',value:'gid://shopify/Metaobject/1'}]
 })
 assert.equal(draft.price,'48.00')
 assert.equal(draft.metafields[0].type,'metaobject_reference')
 assert.throws(()=>shopifyInternals.validateDraft({title:'Invalid price',price:'ten'}))
 assert.throws(()=>shopifyInternals.validateMedia([{resourceUrl:'https://example.com/image.jpg'}]))
 assert.deepEqual(shopifyInternals.validateMedia([{resourceUrl:'https://shopify-staged-uploads.storage.googleapis.com/staged/image.jpg',altText:'Coastal print'}]),[
  {originalSource:'https://shopify-staged-uploads.storage.googleapis.com/staged/image.jpg',mediaContentType:'IMAGE',alt:'Coastal print'}
 ])
})

test('rejects mockup uploads over Shopify image limits before staging',()=>{
 assert.equal(shopifyInternals.validateUploadImages([{
  filename:'living-room.webp',mimeType:'image/webp',fileSize:20*1024*1024
 }])[0].resource,'IMAGE')
 assert.throws(()=>shopifyInternals.validateUploadImages([{
  filename:'oversized.webp',mimeType:'image/webp',fileSize:20*1024*1024+1
 }]),/20 MB image limit/)
})
