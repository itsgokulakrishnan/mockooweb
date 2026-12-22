import {randomUUID} from 'node:crypto'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {resolve} from 'node:path'
import {connect} from './db.mjs'
import {list,write,file,overview,createUploadUrl,completeUpload,signedDownloadUrl,MAX_ASSET_BYTES} from './store.mjs'
import {handleGoogleDrive} from './google-drive.mjs'
import {handleShopify} from './shopify.mjs'
const local='00000000-0000-4000-8000-000000000001'
// Without an identity provider, keep each loopback installation separate.
async function installation(dir){
 await mkdir(dir,{recursive:true,mode:0o700})
 const path=resolve(dir,'installation-id')
 try{await writeFile(path,randomUUID(),{flag:'wx',mode:0o600})}
 catch(error){if(error.code!=='EEXIST')throw error}
 return (await readFile(path,'utf8')).trim()
}
export function api(env,dev=false){
 const dir=resolve(env.MOCKOO_DATA||'.mockoo')
 const hosted=!!env.SUPABASE_URL
 let pending
 async function init(){
 if(!dev&&!env.DATABASE_URL)throw Error('Configure DATABASE_URL before starting the server.')
 if(env.NEON_BRANCH_ID&&(!env.DATABASE_URL||!env.DATABASE_URL_UNPOOLED))throw Error('Incomplete Neon connection settings. Run neon env pull.')
 if(hosted&&(!env.DATABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY))throw Error('Incomplete Supabase configuration')
 const cloud=hosted?(await import('@supabase/supabase-js')).createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}}):null
 const actor=!hosted&&env.DATABASE_URL&&!env.VERCEL?await installation(dir):local
 const db=await connect({url:env.DATABASE_URL,directUrl:env.DATABASE_URL_UNPOOLED,dir,max:env.VERCEL==='1'?1:5})
 return {cloud,db,actor}
 }
 async function middleware(req,res,next){
 const drive=/^\/api\/integrations\/drive(?:\/|\?|$)/.test(req.url)
 const shopify=/^\/api\/integrations\/shopify(?:\/|\?|$)/.test(req.url)
 if(!req.url.startsWith('/api/data/')&&!drive&&!shopify)return next()
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Content-Type','application/json')
 res.setHeader('X-Content-Type-Options','nosniff')
 try{
 if(drive||shopify){
  const {cloud,db,actor}=await(pending??=init().catch(error=>{
   pending=undefined
   console.error('Workspace initialization failed',error.code||'configuration',error.message.replace(/postgres(?:ql)?:\/\/\S+/g,'[redacted]'))
   throw Error('Could not initialize workspace storage. Check database configuration and server logs.')
  }))
  const browserSessions=env.VERCEL==='1'
  const context={env,db,cloud,actor,hosted:hosted&&!browserSessions,browserSessions}
  if(drive)await handleGoogleDrive(req,res,context)
  else await handleShopify(req,res,context)
  return
 }
 const path=req.url.slice(10)
 if(!hosted&&(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||!/^((127\.0\.0\.1|localhost)(:\d+)?)$/.test(req.headers.host)))throw Error('Local access only')
 if(req.method!=='POST'||req.headers['x-mockoo-request']!=='database'||(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host))throw Error('Invalid request origin')
 const {cloud,db,actor}=await(pending??=init().catch(error=>{
 pending=undefined
 console.error('Workspace initialization failed',error.code||'configuration',error.message.replace(/postgres(?:ql)?:\/\/\S+/g,'[redacted]'))
 throw Error('Could not initialize workspace storage. Check database configuration and server logs.')
 }))
 let user=actor,email
 if(cloud){
 const token=req.headers.authorization?.replace(/^Bearer /,'')
 if(!token)throw Error('Sign in required')
 const {data,error}=await cloud.auth.getUser(token)
 if(error||!data.user?.email_confirmed_at)throw Error('Sign in required')
 user=data.user.id;email=data.user.email
 }
 const chunks=[];let size=0,limit=path==='upload'?MAX_ASSET_BYTES:16*1024*1024
 for await(const chunk of req){size+=chunk.length;if(size>limit)throw Error('Request too large');chunks.push(chunk)}
 const bytes=Buffer.concat(chunks)
 const body=path==='upload'?{}:JSON.parse(bytes.toString())
 if((path==='download'||path==='download-url')&&!body.id)throw Error('Missing file reference')
 const response=await db.run(user,req.headers['x-workspace'],async(q,w,role)=>{
 switch(path){
 case 'init':return {id:w,role,user,email,hosted,remote:!!env.DATABASE_URL,workspaces:await q('select id,name from workspaces')}
 case 'overview':return overview(q,w,body)
 case 'list':return list(q,w,body)
 case 'write':await write(q,w,role,body.changes,()=>req.aborted||res.destroyed);return {ok:true}
 case 'upload':case 'download':return file(q,w,role,path==='download'?body.id:null,bytes,req.headers['content-type']||'application/octet-stream',dir,cloud)
 case 'upload-url':return createUploadUrl(role,body,cloud,w)
 case 'upload-complete':return completeUpload(q,w,role,body,cloud)
 case 'download-url':return signedDownloadUrl(q,w,body.id,cloud)
 default:throw Error('Unknown request')
 }
 })
 if(path==='download'){res.setHeader('Content-Type',response.type);res.setHeader('Content-Disposition','attachment');res.end(response.bytes)}
 else res.end(JSON.stringify(response))
 }catch(e){
 res.statusCode=400
 const message=e.code==='23505'?'A record with this name or file already exists.':e.code==='23503'?'Missing linked record. Refresh the workspace.':e.code?'Database operation failed ('+e.code+')':e.message
 res.end(JSON.stringify({error:message}))
 }
 }
 return {middleware,close:async()=>{if(pending)await (await pending).db.close()}}
}
