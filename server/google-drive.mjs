import {createHash,randomBytes,createCipheriv,createDecipheriv,timingSafeEqual} from 'node:crypto'

const DRIVE_API='https://www.googleapis.com/drive/v3'
const TOKEN_API='https://oauth2.googleapis.com/token'
const FOLDER_MIME='application/vnd.google-apps.folder'
const IMAGE_TYPES=new Map([['image/jpeg','JPEG'],['image/png','PNG'],['image/webp','WebP']])
const imageExtension=/\.(jpe?g|png|webp)$/i
const idPattern=/^[\w-]{1,256}$/
const sha256=value=>createHash('sha256').update(value).digest('hex')
const encode=value=>Buffer.from(value).toString('base64url')

function config(env){
 const {GOOGLE_DRIVE_CLIENT_ID:id,GOOGLE_DRIVE_CLIENT_SECRET:secret,GOOGLE_DRIVE_REDIRECT_URI:redirect,GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY:key,GOOGLE_PICKER_API_KEY:pickerKey,GOOGLE_CLOUD_PROJECT_NUMBER:projectNumber}=env
 if(!id||!secret||!redirect||!key||!/^[a-f\d]{64}$/i.test(key)||!pickerKey||!/^\d+$/.test(projectNumber||''))return null
 const callback=new URL(redirect)
 if(!['https:','http:'].includes(callback.protocol)||callback.protocol==='http:'&&!/^(127\.0\.0\.1|localhost|\[::1\])$/i.test(callback.hostname)||callback.pathname!=='/api/integrations/drive/callback'||callback.search||callback.hash)throw Error('Google Drive redirect URI must be HTTPS and point to /api/integrations/drive/callback (HTTP is allowed for localhost development).')
 return {id,secret,redirect,key:Buffer.from(key,'hex'),pickerKey}
}
function seal(value,key,workspace){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv)
 cipher.setAAD(Buffer.from(workspace))
 const encrypted=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()])
 return [iv,cipher.getAuthTag(),encrypted].map(encode).join('.')
}
function unseal(value,key,workspace){
 const [iv,tag,data]=value.split('.')
 if(!iv||!tag||!data)throw Error('Stored Google Drive credentials are invalid.')
 const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(iv,'base64url'))
 decipher.setAAD(Buffer.from(workspace))
 decipher.setAuthTag(Buffer.from(tag,'base64url'))
 return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data,'base64url')),decipher.final()]).toString())
}
function cookie(req,name){
 const raw=req.headers.cookie||''
 for(const item of raw.split(';')){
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
 appendCookie(res,`mockoo_drive_oauth=${encodeURIComponent(value)}; Path=/api/integrations/drive/; HttpOnly; SameSite=Lax; Max-Age=600${local?'':'; Secure'}`)
}
function setSessionCookie(res,value,host){
 const local=/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(host)
 appendCookie(res,`mockoo_drive_session=${encodeURIComponent(value)}; Path=/api/integrations/drive; HttpOnly; SameSite=Lax; Max-Age=2592000${local?'':'; Secure'}`)
}
function clearCookie(res,host){appendCookie(res,'mockoo_drive_oauth=; Path=/api/integrations/drive/; HttpOnly; SameSite=Lax; Max-Age=0'+(/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(host)?'':'; Secure'))}
function sessionActor(req,res,host){
 let value=cookie(req,'mockoo_drive_session')
 if(!/^[A-Za-z0-9_-]{43}$/.test(value)){
  value=randomBytes(32).toString('base64url')
  setSessionCookie(res,value,host)
 }
 const hex=sha256(value).slice(0,32)
 return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`
}
function equal(left,right){
 const a=Buffer.from(left),b=Buffer.from(right)
 return a.length===b.length&&timingSafeEqual(a,b)
}
function outputMime(bytes){
 if(bytes.length>=8&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png'
 if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg'
 if(bytes.length>=12&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')return 'image/webp'
 return ''
}
async function json(response,message='Google Drive request failed.'){
 if(!response.ok)throw Error(message)
 return response.json()
}
async function oauthTokenResponse(response){
 const payload=await response.json()
 if(!response.ok){
  const code=typeof payload?.error==='string'&&/^[a-z\d_-]+$/i.test(payload.error)?payload.error:`HTTP_${response.status}`
  throw Error(`Google Drive authorization could not be completed (${code}).`)
 }
 return payload
}
async function dbRun(db,user,workspace,fn){return db.run(user,workspace,fn)}
async function connection(db,user,workspace,cfg){
 return dbRun(db,user,workspace,async(q,w)=>{
  const [row]=await q('select encrypted_tokens,email from drive_connections where workspace_id=$1',[w])
  return row?{workspace:w,email:row.email,tokens:unseal(row.encrypted_tokens,cfg.key,w)}:null
 })
}
async function storeConnection(db,user,workspace,email,tokens,cfg){
 return dbRun(db,user,workspace,async(q,w)=>q(
  `insert into drive_connections(workspace_id,encrypted_tokens,email) values($1,$2,$3)
   on conflict(workspace_id) do update set encrypted_tokens=excluded.encrypted_tokens,email=excluded.email,modified=clock_timestamp()`,
  [w,seal(tokens,cfg.key,w),email]
 ))
}
async function accessToken(db,user,workspace,cfg){
 const row=await connection(db,user,workspace,cfg)
 if(!row)throw Error('Connect Google Drive before continuing.')
 if(row.tokens.expires_at>Date.now()+60_000)return {token:row.tokens.access_token,email:row.email}
 if(!row.tokens.refresh_token)throw Error('Google Drive authorization expired. Reconnect the account.')
 const response=await fetch(TOKEN_API,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({
  client_id:cfg.id,client_secret:cfg.secret,refresh_token:row.tokens.refresh_token,grant_type:'refresh_token'
 })})
 const fresh=await json(response,'Google Drive authorization expired. Reconnect the account.')
 const tokens={...row.tokens,...fresh,expires_at:Date.now()+Number(fresh.expires_in||3600)*1000}
 await storeConnection(db,user,workspace,row.email,tokens,cfg)
 return {token:tokens.access_token,email:row.email}
}
async function driveRequest(token,path,init={}){
 const response=await fetch(DRIVE_API+path,{...init,headers:{Authorization:'Bearer '+token,...init.headers}})
 if(!response.ok){
  if(response.status===401||response.status===403)throw Error('Google Drive could not access this item. Select a folder in Google Picker, then try again.')
  throw Error('Google Drive request failed (HTTP '+response.status+').')
 }
 return response
}
async function listFiles(token,query){
 const all=[]
 let pageToken=''
 do{
  const params=new URLSearchParams({q:query,pageSize:'1000',orderBy:'name',fields:'nextPageToken,files(id,name,mimeType,size,modifiedTime,webViewLink)',supportsAllDrives:'true',includeItemsFromAllDrives:'true'})
  if(pageToken)params.set('pageToken',pageToken)
  const page=await (await driveRequest(token,'/files?'+params)).json()
  all.push(...page.files||[])
  if(all.length>5000)throw Error('This folder contains more than 5,000 files. Import a smaller folder or disable subfolders.')
  pageToken=page.nextPageToken||''
 }while(pageToken)
 return all
}
async function responseBytes(response,limit){
 const length=Number(response.headers.get('content-length')||0)
 if(length>limit)throw Error('This image exceeds the 50 MB artwork limit.')
 if(!response.body)throw Error('Google Drive returned an empty image.')
 const reader=response.body.getReader(),chunks=[];let total=0
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   total+=value.byteLength
   if(total>limit){await reader.cancel();throw Error('This image exceeds the 50 MB artwork limit.')}
   chunks.push(Buffer.from(value))
  }
 }finally{reader.releaseLock()}
 return Buffer.concat(chunks,total)
}
function safeFolderId(id){if(id!=='root'&&!idPattern.test(id))throw Error('Choose a valid Google Drive folder.');return id}
function quote(value){return value.replaceAll('\\','\\\\').replaceAll("'","\\'")}
async function folders(token,parent){
 const id=safeFolderId(parent||'root')
 const query=`'${id}' in parents and mimeType='${FOLDER_MIME}' and trashed=false`
 return (await listFiles(token,query)).map(({id,name})=>({id,name}))
}
async function artworks(token,root,recursive){
 const folder=safeFolderId(root)
 const found=[],queue=[{id:folder,path:''}],seen=new Set()
 while(queue.length){
  const current=queue.shift()
  if(seen.has(current.id))continue
  seen.add(current.id)
  if(seen.size>1000)throw Error('This folder contains more than 1,000 subfolders. Choose a smaller source folder.')
  const rows=await listFiles(token,`'${current.id}' in parents and trashed=false`)
  for(const item of rows){
   if(item.mimeType===FOLDER_MIME){
    if(recursive)queue.push({id:item.id,path:current.path?current.path+'/'+item.name:item.name})
    continue
   }
   const extension=imageExtension.exec(item.name)?.[1]?.toLowerCase()
   const format=IMAGE_TYPES.get(item.mimeType)||({jpg:'JPEG',jpeg:'JPEG',png:'PNG',webp:'WebP'}[extension])
   if(!format)continue
   found.push({id:item.id,name:item.name,mimeType:item.mimeType,size:Number(item.size||0),modifiedTime:item.modifiedTime||'',path:current.path,format})
   if(found.length>5000)throw Error('This folder contains more than 5,000 supported artworks. Import a smaller folder.')
  }
 }
 return found
}
async function createFolder(token,parent,name){
 const safeName=name.replace(/[\\/]/g,'-').slice(0,120)||'Artwork'
 const query=`'${parent}' in parents and mimeType='${FOLDER_MIME}' and name='${quote(safeName)}' and trashed=false`
 const existing=await listFiles(token,query)
 if(existing.length)return existing[0].id
 const response=await driveRequest(token,'/files?fields=id,name,mimeType',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:safeName,mimeType:FOLDER_MIME,parents:[parent],appProperties:{mockoo:'generated'}})})
 return (await response.json()).id
}
async function findOutput(token,folder,outputId){
 const query=`'${folder}' in parents and appProperties has { key='mockooOutputId' and value='${quote(outputId)}' } and trashed=false`
 return (await listFiles(token,query))[0]
}
async function uploadOutput(token,folder,name,outputId,bytes,mimeType){
 const existing=await findOutput(token,folder,outputId)
 if(existing)return {id:existing.id,duplicate:true}
 const boundary='mockoo_'+randomBytes(18).toString('hex')
 const metadata=JSON.stringify({name:name.slice(0,240),mimeType,parents:[folder],appProperties:{mockooOutputId:outputId}})
 const head=Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`)
 const tail=Buffer.from(`\r\n--${boundary}--`)
 const body=Buffer.concat([head,bytes,tail])
 const response=await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType',{
  method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':`multipart/related; boundary=${boundary}`},body
 })
 if(!response.ok)throw Error('Google Drive could not save this mockup (HTTP '+response.status+').')
 return {...await response.json(),duplicate:false}
}
function html(message){
 const escaped=message.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))
 return '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Mockoo Google Drive</title><p>'+escaped+'</p><p><a href="/#/integrations">Return to Mockoo Integrations</a></p>'
}

export async function handleGoogleDrive(req,res,{env,db,cloud,actor,hosted,browserSessions=false}){
 const cfg=config(env)
 const url=new URL(req.url,'http://mockoo.local')
 const route=url.pathname.slice('/api/integrations/drive'.length)||'/'
 const callback=route==='/callback'&&req.method==='GET'
 const authorized=route==='/authorize'&&req.method==='GET'
 const isCallback=callback||authorized
 const host=req.headers.host||''
 if(!hosted&&!browserSessions&&(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||!/^((127\.0\.0\.1|localhost)(:\d+)?)$/.test(host)))throw Error('Local access only')
 if(!isCallback){
  if(!['POST','GET'].includes(req.method)||req.headers['x-mockoo-request']!=='drive'||(req.method==='POST'&&!req.headers.origin)||(req.headers.origin&&new URL(req.headers.origin).host!==host))throw Error('Invalid request origin')
 }else if(authorized&&req.headers.referer&&new URL(req.headers.referer).host!==host)throw Error('Invalid authorization request')
 if(!cfg&&!(route==='/'&&req.method==='GET')){
  if(route==='/')return res.end(JSON.stringify({enabled:false,accounts:[]}))
  throw Error('Google Drive integration is not configured on this server.')
 }
 let user=browserSessions&&!hosted?sessionActor(req,res,host):actor
 if(hosted&&!isCallback&&!authorized){
  const bearer=req.headers.authorization?.replace(/^Bearer /,'')
  if(!bearer)throw Error('Sign in required')
  const {data,error}=await cloud.auth.getUser(bearer)
  if(error||!data.user?.email_confirmed_at)throw Error('Sign in required')
  user=data.user.id
 }
 const workspace=req.headers['x-workspace']||undefined
 if(!isCallback&&!authorized){
  const {role}=await db.run(user,workspace,async(q,w,role)=>({role}))
  if(role!=='owner')throw Error('Only a workspace owner can use its Google Drive connection.')
 }
 if(route==='/callback'&&req.method==='GET'){
  const state=url.searchParams.get('state')||'',cookieState=cookie(req,'mockoo_drive_oauth')
  clearCookie(res,host)
  if(!state||!cookieState||!equal(state,cookieState))throw Error('Google Drive authorization expired or failed. Start Connect again.')
  const hash=sha256(state)
  const [pending]=await db.transaction(q=>q('select * from mockoo.consume_drive_oauth_state($1)',[hash]))
  if(!pending)throw Error('Google Drive authorization expired or was already used. Start Connect again.')
  const finish=async()=>{
   if(url.searchParams.get('error'))throw Error('Google Drive authorization was declined.')
   const code=url.searchParams.get('code')
   if(!code)throw Error('Google Drive did not return an authorization code.')
   const tokenResponse=await fetch(TOKEN_API,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({
    code,client_id:cfg.id,client_secret:cfg.secret,redirect_uri:cfg.redirect,grant_type:'authorization_code'
   })})
   const tokens=await oauthTokenResponse(tokenResponse)
   const profileResponse=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+tokens.access_token}})
   const profile=await json(profileResponse,'Could not verify the Google account.')
   if(!profile.email||profile.email_verified!==true)throw Error('Choose a verified Google account.')
   const previous=await connection(db,pending.user_id,pending.workspace_id,cfg)
   await storeConnection(db,pending.user_id,pending.workspace_id,profile.email,{...previous?.tokens,...tokens,expires_at:Date.now()+Number(tokens.expires_in||3600)*1000},cfg)
   res.statusCode=303;res.setHeader('Location',pending.origin+'/#/integrations');res.end()
  }
  try{await finish()}catch(error){res.statusCode=400;res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html(String(error.message||'Google Drive authorization failed.')))}
  return
 }
 if(route==='/authorize'&&req.method==='GET'){
  const state=url.searchParams.get('state')||'',value=cookie(req,'mockoo_drive_oauth')
  if(!state||!value||!equal(state,value))throw Error('Google Drive authorization expired. Start Connect again.')
  const [row]=await db.transaction(q=>q('select state_hash from mockoo.drive_oauth_states where state_hash=$1 and created_at>clock_timestamp()-interval \'10 minutes\'',[sha256(state)]))
  if(!row)throw Error('Google Drive authorization expired. Start Connect again.')
  const authorize=new URL('https://accounts.google.com/o/oauth2/v2/auth')
  for(const [key,val] of Object.entries({client_id:cfg.id,redirect_uri:cfg.redirect,response_type:'code',scope:'openid email https://www.googleapis.com/auth/drive.file',access_type:'offline',prompt:'consent',state}))authorize.searchParams.set(key,val)
  res.statusCode=302;res.setHeader('Location',authorize.href);res.end();return
 }
 const run=fn=>dbRun(db,user,workspace,fn)
 if(route==='/'&&req.method==='GET'){
  const row=await connection(db,user,workspace,cfg)
  res.end(JSON.stringify({enabled:true,accounts:row?[{id:'google-drive',label:row.email,status:'connected',settings:{}}]:[]}))
  return
 }
 if(route==='/'&&req.method==='POST'){
  const body=await readJson(req)
  if(body.action==='connect'||body.action==='reconnect'){
   const current=await run((q,w)=>q('select workspace_id from drive_connections where workspace_id=$1',[w]))
   const state=randomBytes(32).toString('base64url')
   const origin=new URL(req.headers.origin).origin
   if(new URL(cfg.redirect).origin!==origin)throw Error('Google Drive redirect URI must use this Mockoo origin.')
   await run(async(q,w)=>q('insert into drive_oauth_states(state_hash,workspace_id,user_id,origin) values($1,$2,(select actor()),$3)',[sha256(state),w,origin]))
   setCookie(res,state,host)
   const path='/api/integrations/drive/authorize?state='+encodeURIComponent(state)
   res.end(JSON.stringify({ok:true,authorizationPath:path,hasConnection:!!current.length}))
   return
  }
  if(body.action==='disconnect'){
   const row=await connection(db,user,workspace,cfg)
   if(row){
    const {token}=await accessToken(db,user,workspace,cfg)
    const revoked=await fetch('https://oauth2.googleapis.com/revoke?token='+encodeURIComponent(token),{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'}})
    if(!revoked.ok)throw Error('Google could not revoke the Drive connection. The account remains connected.')
   }
   await run((q,w)=>q('delete from drive_connections where workspace_id=$1',[w]))
   res.end(JSON.stringify({ok:true}));return
  }
  if(body.action==='test'){
   const {token,email:connectedEmail}=await accessToken(db,user,workspace,cfg)
   const response=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+token}})
   const profile=await json(response,'Google Drive account verification failed. Reconnect the account.')
   res.end(JSON.stringify({ok:true,verified:profile.email===connectedEmail}));return
  }
  throw Error('Unsupported Google Drive action.')
 }
 if(req.method!=='POST')throw Error('Unsupported Google Drive request.')
 const body=route==='/upload'?{}:await readJson(req)
 const {token}=await accessToken(db,user,workspace,cfg)
 if(route==='/picker-token'){
  const row=await connection(db,user,workspace,cfg)
  res.end(JSON.stringify({accessToken:token,email:row.email,apiKey:cfg.pickerKey,projectNumber:env.GOOGLE_CLOUD_PROJECT_NUMBER}))
  return
 }
 if(route==='/folders'){
  res.end(JSON.stringify({folders:await folders(token,body.parentId||'root')}));return
 }
 if(route==='/files'){
  if(typeof body.folderId!=='string'||typeof body.recursive!=='boolean')throw Error('Choose a Drive folder and subfolder setting.')
  res.end(JSON.stringify({files:await artworks(token,body.folderId,body.recursive)}));return
 }
 if(route==='/prepare-upload'){
  const {folderId='',folderName='',outputId='',name='',mimeType=''}=body
  if(!/^[\w-]{1,128}$/.test(outputId))throw Error('Invalid mockup identifier.')
  safeFolderId(folderId)
  if(!folderName||folderName.length>120||/[\\/\x00-\x1f]/.test(folderName))throw Error('Invalid artwork folder name.')
  if(!name||name.length>240||/[\\/\x00-\x1f]/.test(name))throw Error('Invalid mockup filename.')
  if(!['image/jpeg','image/png','image/webp'].includes(mimeType))throw Error('Only JPEG, PNG and WebP mockups can be exported.')
  const parent=await createFolder(token,folderId,folderName)
  const existing=await findOutput(token,parent,outputId)
  res.end(JSON.stringify({ok:true,folderId:parent,duplicate:!!existing,id:existing?.id||'',accessToken:existing?'':token}))
  return
 }
 if(route==='/download'){
  if(typeof body.fileId!=='string'||!idPattern.test(body.fileId))throw Error('Invalid Google Drive file.')
  const metadata=await (await driveRequest(token,'/files/'+encodeURIComponent(body.fileId)+'?fields=name,mimeType,size&supportsAllDrives=true')).json()
  const extension=imageExtension.exec(metadata.name||'')?.[1]?.toLowerCase()
  const mimeType=IMAGE_TYPES.has(metadata.mimeType)?metadata.mimeType:({jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'}[extension])
  if(!mimeType)throw Error('This Drive file is not a JPG, PNG or WebP artwork.')
  if(Number(metadata.size||0)>50*1024*1024)throw Error('This image exceeds the 50 MB artwork limit.')
  const response=await driveRequest(token,'/files/'+encodeURIComponent(body.fileId)+'?alt=media&supportsAllDrives=true')
  const bytes=await responseBytes(response,50*1024*1024)
  res.setHeader('Content-Type',mimeType)
  res.setHeader('Content-Disposition','attachment')
  res.end(bytes);return
 }
 if(route==='/upload'){
  const outputId=url.searchParams.get('outputId')||'',folderId=url.searchParams.get('folderId')||'',folderName=url.searchParams.get('folderName')||'',name=url.searchParams.get('name')||''
  if(!/^[\w-]{1,128}$/.test(outputId))throw Error('Invalid mockup identifier.')
  safeFolderId(folderId)
  if(!folderName||folderName.length>120||/[\\/\x00-\x1f]/.test(folderName))throw Error('Invalid artwork folder name.')
  if(!name||name.length>240||/[\\/\x00-\x1f]/.test(name))throw Error('Invalid mockup filename.')
  const contentType=req.headers['content-type']
  if(!['image/jpeg','image/png','image/webp'].includes(contentType))throw Error('Only JPEG, PNG and WebP mockups can be exported.')
  const chunks=[];let size=0
  for await(const chunk of req){size+=chunk.length;if(size>50*1024*1024)throw Error('A mockup must be 50 MB or smaller.');chunks.push(chunk)}
  if(size<12)throw Error('The mockup output is empty.')
  const bytes=Buffer.concat(chunks,size)
  if(outputMime(bytes)!==contentType)throw Error('The mockup bytes do not match the declared image format.')
  const parent=await createFolder(token,folderId,folderName)
  const result=await uploadOutput(token,parent,name,outputId,bytes,contentType)
  if(!result.id)throw Error('Google Drive did not confirm the generated file.')
  res.end(JSON.stringify({ok:true,...result}));return
 }
 throw Error('Unknown Google Drive request.')
}

async function readJson(req){
 const chunks=[];let size=0
 for await(const chunk of req){size+=chunk.length;if(size>1024*1024)throw Error('Request too large.');chunks.push(chunk)}
 try{return JSON.parse(Buffer.concat(chunks).toString()||'{}')}catch{throw Error('Invalid request body.')}
}

export const driveInternals={config,seal,unseal,artworks,folders,safeFolderId,sessionActor,oauthTokenResponse}
