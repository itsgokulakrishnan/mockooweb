import {createHash,createHmac,randomBytes,createCipheriv,createDecipheriv,timingSafeEqual} from 'node:crypto'

const API_VERSION='2026-10'
const PRODUCT_SCOPES=['read_products','write_products','read_metaobjects']
const MAX_IMAGE_BYTES=20*1024*1024
const sha256=value=>createHash('sha256').update(value).digest('hex')
const encode=value=>Buffer.from(value).toString('base64url')

function config(env){
 const {SHOPIFY_API_KEY:id,SHOPIFY_API_SECRET:secret,SHOPIFY_REDIRECT_URI:redirect}=env
 const encryption=env.SHOPIFY_TOKEN_ENCRYPTION_KEY
 if(!id||!secret||!redirect||!encryption||!/^[a-f\d]{64}$/i.test(encryption))return null
 const callback=new URL(redirect)
 if(!['https:','http:'].includes(callback.protocol)||callback.protocol==='http:'&&!/^(127\.0\.0\.1|localhost|\[::1\])$/i.test(callback.hostname)||callback.pathname!=='/api/integrations/shopify/callback'||callback.search||callback.hash)throw Error('Shopify redirect URI must point to /api/integrations/shopify/callback.')
 const version=env.SHOPIFY_API_VERSION||API_VERSION
 if(!/^\d{4}-\d{2}$/.test(version))throw Error('Set SHOPIFY_API_VERSION to a Shopify Admin API version such as 2026-10.')
 return {id,secret,redirect,key:Buffer.from(encryption,'hex'),version,scopes:PRODUCT_SCOPES}
}
function seal(value,key,workspace){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv)
 cipher.setAAD(Buffer.from(workspace))
 const encrypted=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()])
 return [iv,cipher.getAuthTag(),encrypted].map(encode).join('.')
}
function unseal(value,key,workspace){
 const [iv,tag,data]=value.split('.')
 if(!iv||!tag||!data)throw Error('Stored Shopify credentials are invalid.')
 const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(iv,'base64url'))
 decipher.setAAD(Buffer.from(workspace));decipher.setAuthTag(Buffer.from(tag,'base64url'))
 return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data,'base64url')),decipher.final()]).toString())
}
function cookie(req,name){
 for(const item of (req.headers.cookie||'').split(';')){
  const [key,...value]=item.trim().split('=')
  if(key===name)return decodeURIComponent(value.join('='))
 }
 return ''
}
function appendCookie(res,value){
 const current=res.getHeader?.('Set-Cookie')
 res.setHeader('Set-Cookie',current?[...(Array.isArray(current)?current:[current]),value]:value)
}
function setCookie(res,value,host){
 const local=/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(host)
 appendCookie(res,`mockoo_shopify_oauth=${encodeURIComponent(value)}; Path=/api/integrations/shopify/; HttpOnly; SameSite=Lax; Max-Age=600${local?'':'; Secure'}`)
}
function setSessionCookie(res,value,host){
 const local=/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(host)
 appendCookie(res,`mockoo_shopify_session=${encodeURIComponent(value)}; Path=/api/integrations/shopify; HttpOnly; SameSite=Lax; Max-Age=2592000${local?'':'; Secure'}`)
}
function clearCookie(res,host){
 appendCookie(res,'mockoo_shopify_oauth=; Path=/api/integrations/shopify/; HttpOnly; SameSite=Lax; Max-Age=0'+(/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(host)?'':'; Secure'))
}
function sessionActor(req,res,host){
 let value=cookie(req,'mockoo_shopify_session')
 if(!/^[A-Za-z0-9_-]{43}$/.test(value)){value=randomBytes(32).toString('base64url');setSessionCookie(res,value,host)}
 const hex=sha256(value).slice(0,32)
 return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`
}
function equal(left,right){
 const a=Buffer.from(left),b=Buffer.from(right)
 return a.length===b.length&&timingSafeEqual(a,b)
}
function shopDomain(value){
 const shop=String(value||'').trim().toLowerCase()
 if(!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.myshopify\.com$/.test(shop))throw Error('Use your Shopify store domain, such as studio.myshopify.com.')
 return shop
}
function validHmac(params,secret){
 const supplied=params.get('hmac')||''
 if(!/^[a-f\d]{64}$/i.test(supplied))return false
 const message=[...params.entries()].filter(([key])=>key!=='hmac'&&key!=='signature').sort(([a],[b])=>a.localeCompare(b)).map(([key,value])=>`${key}=${value}`).join('&')
 return equal(createHmac('sha256',secret).update(message).digest('hex'),supplied)
}
async function connections(db,user,workspace,cfg){
 return db.run(user,workspace,async(q,w)=>{
  const rows=await q('select shop_domain,encrypted_tokens,scopes from shopify_connections where workspace_id=$1 order by modified desc',[w])
  return rows.map(row=>({workspace:w,shop:row.shop_domain,token:unseal(row.encrypted_tokens,cfg.key,w),scopes:row.scopes}))
 })
}
async function connection(db,user,workspace,cfg,domain){
 const shop=shopDomain(domain)
 return (await connections(db,user,workspace,cfg)).find(item=>item.shop===shop)||null
}
async function saveConnection(db,user,workspace,shop,tokens,scopes,cfg){
 return db.run(user,workspace,(q,w)=>q(
  `insert into shopify_connections(workspace_id,shop_domain,encrypted_tokens,scopes) values($1,$2,$3,$4)
   on conflict(workspace_id,shop_domain) do update set encrypted_tokens=excluded.encrypted_tokens,scopes=excluded.scopes,modified=clock_timestamp()`,
  [w,shop,seal(tokens,cfg.key,w),scopes]
 ))
}
async function readJson(req,limit=1024*1024){
 const chunks=[];let size=0
 for await(const chunk of req){size+=chunk.length;if(size>limit)throw Error('Shopify request is too large.');chunks.push(chunk)}
 try{return JSON.parse(Buffer.concat(chunks).toString()||'{}')}catch{throw Error('Invalid Shopify request data.')}
}
async function graph(connection,cfg,query,variables={}){
 const response=await fetch(`https://${connection.shop}/admin/api/${cfg.version}/graphql.json`,{
  method:'POST',headers:{'Content-Type':'application/json','X-Shopify-Access-Token':connection.token.access_token},
  body:JSON.stringify({query,variables})
 })
 if(!response.ok)throw Error(`Shopify Admin API request failed (HTTP ${response.status}).`)
 const payload=await response.json()
 if(payload.errors?.length)throw Error(payload.errors.map(error=>String(error.message||'Shopify GraphQL request failed.')).join(' '))
 return payload.data
}
function userErrors(payload){
 return (payload?.userErrors||[]).map(error=>String(error.message||'Shopify rejected the request.')).filter(Boolean)
}
async function storeLink(db,user,workspace,shop,artworkId,product,status,error){
 return db.run(user,workspace,(q,w)=>q(
  `insert into shopify_product_links(workspace_id,shop_domain,artwork_id,product_gid,handle,status,error)
   values($1,$2,$3,$4,$5,$6,$7)
   on conflict(workspace_id,shop_domain,artwork_id) do update set product_gid=excluded.product_gid,handle=excluded.handle,status=excluded.status,error=excluded.error`,
  [w,shop,artworkId,product.id,product.handle,status,error||null]
 ))
}
async function productLink(db,user,workspace,shop,artworkId){
 return db.run(user,workspace,async(q,w)=>{
  const [row]=await q('select product_gid,handle,status,error from shopify_product_links where workspace_id=$1 and shop_domain=$2 and artwork_id=$3',[w,shop,artworkId])
  return row||null
 })
}
function validateMedia(media){
 if(!Array.isArray(media)||!media.length||media.length>15)throw Error('Choose between 1 and 15 mockup images for this product.')
 return media.map(item=>{
  const source=new URL(String(item.resourceUrl||''))
  if(source.protocol!=='https:'||source.hostname!=='shopify-staged-uploads.storage.googleapis.com')throw Error('A mockup upload is invalid or has expired. Upload the images again.')
  const alt=String(item.altText||'').trim().slice(0,512)
  return {originalSource:source.href,mediaContentType:'IMAGE',alt}
 })
}
function validateUploadImages(images){
 if(!Array.isArray(images)||!images.length||images.length>15)throw Error('Choose between 1 and 15 mockup images.')
 return images.map(image=>{
  const filename=String(image.filename||'')
  const mimeType=String(image.mimeType||'')
  const fileSize=Number(image.fileSize||0)
  if(!/^[^/\\\x00-\x1f]{1,200}$/.test(filename)||!['image/jpeg','image/png','image/webp'].includes(mimeType)||!Number.isSafeInteger(fileSize)||fileSize<1||fileSize>MAX_IMAGE_BYTES)throw Error("A mockup file is invalid or exceeds Shopify's 20 MB image limit.")
  return {filename,mimeType,fileSize:String(fileSize),httpMethod:'POST',resource:'IMAGE'}
 })
}
function validateDraft(body){
 const title=String(body.title||'').trim(),descriptionHtml=String(body.descriptionHtml||'')
 if(!title||title.length>255)throw Error('Enter a product title up to 255 characters.')
 if(descriptionHtml.length>50000)throw Error('Keep each product description under 50,000 characters.')
 if(body.seoTitle&&String(body.seoTitle).length>70)throw Error('Keep the SEO title within 70 characters.')
 if(body.seoDescription&&String(body.seoDescription).length>320)throw Error('Keep the SEO description within 320 characters.')
 const price=String(body.price??'')
 if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(price))throw Error('Enter a valid product price with up to two decimal places.')
 const compareAtPrice=String(body.compareAtPrice??'').trim()
 if(compareAtPrice&&!/^\d{1,8}(?:\.\d{1,2})?$/.test(compareAtPrice))throw Error('Enter a valid compare-at price with up to two decimal places.')
 const tags=[...new Set((Array.isArray(body.tags)?body.tags:[]).map(value=>String(value).trim()).filter(Boolean))]
 if(tags.some(tag=>tag.length>255)||tags.length>250)throw Error('Shopify allows up to 250 product tags, each up to 255 characters.')
 const collectionIds=[...new Set((Array.isArray(body.collectionIds)?body.collectionIds:[]).map(String))]
 if(collectionIds.some(id=>!/^gid:\/\/shopify\/Collection\/\d+$/.test(id)))throw Error('One or more selected Shopify collections are invalid.')
 const metafields=(Array.isArray(body.metafields)?body.metafields:[]).filter(field=>field&&String(field.value??'').trim()).map(field=>{
  const namespace=String(field.namespace||'').trim(),key=String(field.key||'').trim(),type=String(field.type||'').trim(),value=String(field.value)
  if(!/^[a-zA-Z0-9_-]{1,30}$/.test(namespace)||! /^[a-zA-Z0-9_-]{1,64}$/.test(key)||value.length>5000)throw Error('Check the custom metafield namespace, key and value.')
  if(namespace==='custom'&&key==='mockoo_artwork_id')throw Error('The Mockoo artwork marker is reserved for duplicate prevention.')
  const allowed=new Set(['single_line_text_field','multi_line_text_field','number_integer','number_decimal','boolean','url','date','date_time','json','color','metaobject_reference','list.single_line_text_field','list.metaobject_reference'])
  if(!allowed.has(type))throw Error('Unsupported Shopify metafield type.')
  if(type==='metaobject_reference'&&!/^gid:\/\/shopify\/Metaobject\/\d+$/.test(value))throw Error('Select a valid Shopify metaobject.')
  if(type==='list.metaobject_reference'){
   let refs
   try{refs=JSON.parse(value)}catch{throw Error('Select valid Shopify metaobjects.')}
   if(!Array.isArray(refs)||refs.some(id=>typeof id!=='string'||!/^gid:\/\/shopify\/Metaobject\/\d+$/.test(id)))throw Error('Select valid Shopify metaobjects.')
  }
  return {namespace,key,type,value}
 })
 if(metafields.length>20)throw Error('Add no more than 20 custom metafields per product.')
 const sku=String(body.sku||'').trim()
 if(sku.length>100)throw Error('Keep the SKU within 100 characters.')
 const seo={title:String(body.seoTitle||'').slice(0,70),description:String(body.seoDescription||'').slice(0,320)}
 return {title,descriptionHtml,price,compareAtPrice,sku,tags,collectionIds,metafields,vendor:String(body.vendor||'').trim().slice(0,255),productType:String(body.productType||'').trim().slice(0,255),seo}
}
async function readProductDefinitions(connection,cfg){
 const data=await graph(connection,cfg,`query {
  metafieldDefinitions(ownerType: PRODUCT, first: 100) {
   nodes { id name namespace key type { name } validations { name value } }
  }
  metaobjectDefinitions(first: 100) {
   nodes { id type name fieldDefinitions { key name type { name } } }
  }
 }`)
 return {metafields:data.metafieldDefinitions?.nodes||[],metaobjects:data.metaobjectDefinitions?.nodes||[]}
}
export async function handleShopify(req,res,{env,db,cloud,actor,hosted,browserSessions=false}){
 const cfg=config(env),url=new URL(req.url,'http://mockoo.local')
 const route=url.pathname.slice('/api/integrations/shopify'.length)||'/'
 const callback=route==='/callback'&&req.method==='GET'
 const authorized=route==='/authorize'&&req.method==='GET'
 const isCallback=callback||authorized,host=req.headers.host||''
 if(!hosted&&!browserSessions&&(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||!/^((127\.0\.0\.1|localhost)(:\d+)?)$/.test(host)))throw Error('Local access only')
 if(!isCallback&&(!['POST','GET'].includes(req.method)||req.headers['x-mockoo-request']!=='shopify'||(req.method==='POST'&&!req.headers.origin)||(req.headers.origin&&new URL(req.headers.origin).host!==host)))throw Error('Invalid Shopify request origin')
 let user=browserSessions&&!hosted?sessionActor(req,res,host):actor
 if(hosted&&!isCallback){
  const bearer=req.headers.authorization?.replace(/^Bearer /,'')
  if(!bearer)throw Error('Sign in required')
  const {data,error}=await cloud.auth.getUser(bearer)
  if(error||!data.user?.email_confirmed_at)throw Error('Sign in required')
  user=data.user.id
 }
 if(isCallback&&!cfg)throw Error('Shopify integration is not configured on this server.')
 if(!cfg&&route==='/'&&req.method==='GET'){
  res.end(JSON.stringify({enabled:false,accounts:[]}));return
 }
 if(!cfg&&!(route==='/'&&req.method==='GET'))throw Error('Shopify integration is not configured on this server.')
 if(!isCallback){
  const {role}=await db.run(user,req.headers['x-workspace'],async(q,w,role)=>({role}))
  if(!['owner','editor'].includes(role))throw Error('Only workspace owners and editors can manage Shopify products.')
 }
 const run=fn=>db.run(user,req.headers['x-workspace'],fn)
 if(callback){
  const state=url.searchParams.get('state')||'',cookieState=cookie(req,'mockoo_shopify_oauth')
  clearCookie(res,host)
  if(!state||!cookieState||!equal(state,cookieState)||!validHmac(url.searchParams,cfg.secret))throw Error('Shopify authorization expired or failed. Start Connect again.')
  const [pending]=await db.transaction(q=>q('select * from mockoo.consume_shopify_oauth_state($1)',[sha256(state)]))
  if(!pending)throw Error('Shopify authorization expired or was already used. Start Connect again.')
  if(shopDomain(url.searchParams.get('shop'))!==pending.shop_domain)throw Error('Shopify returned a different store than the one you selected.')
  const code=url.searchParams.get('code')
  if(!code)throw Error('Shopify did not return an authorization code.')
  const tokenResponse=await fetch(`https://${pending.shop_domain}/admin/oauth/access_token`,{
   method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({client_id:cfg.id,client_secret:cfg.secret,code})
  })
  if(!tokenResponse.ok)throw Error('Shopify authorization could not be completed. Check the app configuration and try again.')
  const tokens=await tokenResponse.json()
  if(typeof tokens.access_token!=='string'||!tokens.access_token)throw Error('Shopify did not return an access token.')
  const scopes=String(tokens.scope||'').split(',').map(scope=>scope.trim()).filter(Boolean)
  if(PRODUCT_SCOPES.some(scope=>!scopes.includes(scope)))throw Error('The Shopify app is missing required product or metaobject access scopes.')
  await saveConnection(db,pending.user_id,pending.workspace_id,pending.shop_domain,tokens,scopes,cfg)
  res.statusCode=303;res.setHeader('Location',pending.origin+'/#/integrations');res.end();return
 }
 if(authorized){
  const state=url.searchParams.get('state')||'',value=cookie(req,'mockoo_shopify_oauth')
  if(!state||!value||!equal(state,value))throw Error('Shopify authorization expired. Start Connect again.')
  const [row]=await db.transaction(q=>q('select shop_domain from mockoo.shopify_oauth_states where state_hash=$1 and created_at>clock_timestamp()-interval \'10 minutes\'',[sha256(state)]))
  if(!row)throw Error('Shopify authorization expired. Start Connect again.')
  const authorize=new URL(`https://${row.shop_domain}/admin/oauth/authorize`)
  authorize.searchParams.set('client_id',cfg.id);authorize.searchParams.set('scope',cfg.scopes.join(','))
  authorize.searchParams.set('redirect_uri',cfg.redirect);authorize.searchParams.set('state',state)
  res.statusCode=302;res.setHeader('Location',authorize.href);res.end();return
 }
 if(route==='/'&&req.method==='GET'){
  if(!cfg){res.end(JSON.stringify({enabled:false,accounts:[]}));return}
  const rows=await connections(db,user,req.headers['x-workspace'],cfg)
  res.end(JSON.stringify({enabled:true,accounts:rows.map(row=>({id:row.shop,label:row.shop,status:'connected',settings:{}}))}));return
 }
 if(req.method!=='POST')throw Error('Unsupported Shopify request.')
 const body=await readJson(req)
 if(route==='/'){
  if(body.action==='connect'){
   if(!cfg)throw Error('Shopify integration is not configured on this server.')
   const shop=shopDomain(body.domain),state=randomBytes(32).toString('base64url'),origin=new URL(req.headers.origin).origin
   if(new URL(cfg.redirect).origin!==origin)throw Error('Shopify redirect URI must use this Mockoo origin.')
   await run(async(q,w,role)=>{
    if(role!=='owner')throw Error('Only workspace owners can connect Shopify stores.')
    await q('insert into shopify_oauth_states(state_hash,workspace_id,user_id,origin,shop_domain) values($1,$2,(select actor()),$3,$4)',[sha256(state),w,origin,shop])
   })
   setCookie(res,state,host)
   res.end(JSON.stringify({ok:true,authorizationPath:'/api/integrations/shopify/authorize?state='+encodeURIComponent(state)}));return
  }
  if(body.action==='disconnect'){
   const domain=shopDomain(body.domain||body.accountId)
   await run((q,w)=>q('delete from shopify_connections where workspace_id=$1 and shop_domain=$2',[w,domain]))
   res.end(JSON.stringify({ok:true}));return
  }
  if(body.action==='test'){
   const linked=await connection(db,user,req.headers['x-workspace'],cfg,body.domain||body.accountId)
   if(!linked)throw Error('Connect a Shopify store before testing.')
   const data=await graph(linked,cfg,'query { shop { name myshopifyDomain } }')
   res.end(JSON.stringify({ok:true,verified:shopDomain(data.shop.myshopifyDomain)===linked.shop}));return
  }
  throw Error('Unsupported Shopify action.')
 }
 const bodyDomain=body.shopDomain
 const linked=await connection(db,user,req.headers['x-workspace'],cfg,bodyDomain)
 if(!linked)throw Error('Connect a Shopify store before continuing.')
 if(route==='/collections'){
  const data=await graph(linked,cfg,'query { collections(first: 250) { nodes { id title } } shop { currencyCode } }')
  res.end(JSON.stringify({collections:data.collections?.nodes||[],currencyCode:data.shop?.currencyCode||''}));return
 }
 if(route==='/schema'){
  res.end(JSON.stringify(await readProductDefinitions(linked,cfg)));return
 }
 if(route==='/metaobjects'){
  const type=String(body.type||'')
  if(!/^[a-zA-Z0-9_-]{1,64}$/.test(type))throw Error('Choose a valid Shopify metaobject type.')
  const data=await graph(linked,cfg,'query($type:String!){metaobjects(type:$type,first:250){nodes{id type handle displayName}}}',{type})
  res.end(JSON.stringify({entries:data.metaobjects?.nodes||[]}));return
 }
 if(route==='/staged-uploads'){
  const input=validateUploadImages(body.images)
  const data=await graph(linked,cfg,'mutation($input:[StagedUploadInput!]!){stagedUploadsCreate(input:$input){stagedTargets{url resourceUrl parameters{name value}} userErrors{field message}}}',{input})
  const payload=data.stagedUploadsCreate,errors=userErrors(payload)
  if(errors.length)throw Error(errors.join(' '))
  if(!Array.isArray(payload.stagedTargets)||payload.stagedTargets.length!==input.length)throw Error('Shopify did not prepare every mockup upload.')
  res.end(JSON.stringify({targets:payload.stagedTargets}));return
 }
 if(route==='/products'){
  const draft=validateDraft(body),media=validateMedia(body.media),artworkId=String(body.artworkId||'')
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(artworkId))throw Error('Choose a valid artwork before creating its product.')
  const prior=await productLink(db,user,req.headers['x-workspace'],linked.shop,artworkId)
  if(prior){
   res.end(JSON.stringify({ok:true,alreadyCreated:true,productId:prior.product_gid,handle:prior.handle,status:prior.status,warning:prior.error,adminUrl:`https://${linked.shop}/admin/products/${prior.product_gid.split('/').pop()}`}));return
  }
  const handle='mockoo-art-'+sha256(`${linked.workspace}:${linked.shop}:${artworkId}`).slice(0,24)
  const existing=await graph(linked,cfg,'query($query:String!){products(first:1,query:$query){nodes{id title handle metafield(namespace:"custom",key:"mockoo_artwork_id"){value}}}}',{query:`handle:${handle}`})
  const match=existing.products?.nodes?.[0]
  if(match){
   if(match.metafield?.value!==artworkId)throw Error('The generated Shopify handle is already used by another product. No product was changed.')
   await storeLink(db,user,req.headers['x-workspace'],linked.shop,artworkId,match,'created',null)
   res.end(JSON.stringify({ok:true,alreadyCreated:true,productId:match.id,title:match.title,handle:match.handle,status:'DRAFT',adminUrl:`https://${linked.shop}/admin/products/${match.id.split('/').pop()}`}));return
  }
  const marker={namespace:'custom',key:'mockoo_artwork_id',type:'single_line_text_field',value:artworkId}
  const metafields=[marker,...draft.metafields]
  const product={
   title:draft.title,handle,descriptionHtml:draft.descriptionHtml,status:'DRAFT',
   collectionsToJoin:draft.collectionIds,tags:draft.tags,
   ...(draft.vendor?{vendor:draft.vendor}:{}),...(draft.productType?{productType:draft.productType}:{}),
   ...(draft.seo.title||draft.seo.description?{seo:draft.seo}:{}),metafields
  }
  const created=await graph(linked,cfg,'mutation($product:ProductCreateInput!,$media:[CreateMediaInput!]){productCreate(product:$product,media:$media){product{id title handle variants(first:1){nodes{id}}} userErrors{field message}}}',{product,media})
  const payload=created.productCreate,errors=userErrors(payload)
  if(errors.length||!payload.product)throw Error(errors.join(' ')||'Shopify did not create the draft product.')
  const row={...payload.product}
  try{
   await storeLink(db,user,req.headers['x-workspace'],linked.shop,artworkId,row,'partial','Updating the price failed or was interrupted.')
  }catch(error){
   throw Error(`Shopify created a draft product, but Mockoo could not save its duplicate-prevention record (${row.id}). Do not retry until you check Shopify.`)
  }
  const variantId=row.variants?.nodes?.[0]?.id
  if(!variantId){
   const warning='Draft product created, but Shopify did not return its initial variant. Set its price in Shopify.'
   await storeLink(db,user,req.headers['x-workspace'],linked.shop,artworkId,row,'partial',warning)
   res.end(JSON.stringify({ok:true,productId:row.id,title:row.title,handle:row.handle,adminUrl:`https://${linked.shop}/admin/products/${row.id.split('/').pop()}`,status:'DRAFT',warning}));return
  }
  const variant={id:variantId,price:draft.price,...(draft.compareAtPrice?{compareAtPrice:draft.compareAtPrice}:{}),...(draft.sku?{sku:draft.sku}:{})}
  const updated=await graph(linked,cfg,'mutation($productId:ID!,$variants:[ProductVariantsBulkInput!]!){productVariantsBulkUpdate(productId:$productId,variants:$variants){userErrors{field message}}}',{productId:row.id,variants:[variant]})
  const variantErrors=userErrors(updated.productVariantsBulkUpdate)
  if(variantErrors.length){
   const warning=`Draft product created, but its price needs attention in Shopify: ${variantErrors.join(' ')}`
   await storeLink(db,user,req.headers['x-workspace'],linked.shop,artworkId,row,'partial',warning)
   res.end(JSON.stringify({ok:true,productId:row.id,title:row.title,handle:row.handle,adminUrl:`https://${linked.shop}/admin/products/${row.id.split('/').pop()}`,status:'DRAFT',warning}));return
  }
  await storeLink(db,user,req.headers['x-workspace'],linked.shop,artworkId,row,'created',null)
  res.end(JSON.stringify({ok:true,productId:row.id,title:row.title,handle:row.handle,adminUrl:`https://${linked.shop}/admin/products/${row.id.split('/').pop()}`,status:'DRAFT'}));return
 }
 throw Error('Unknown Shopify request.')
}

export const shopifyInternals={config,seal,unseal,sessionActor,shopDomain,validHmac,validateDraft,validateMedia,validateUploadImages}
