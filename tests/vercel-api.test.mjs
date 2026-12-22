import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../api/index.mjs'

test('rewrites Vercel API requests to the original path and preserves query strings',async()=>{
 const previous={VERCEL:process.env.VERCEL,DATABASE_URL:process.env.DATABASE_URL,SUPABASE_URL:process.env.SUPABASE_URL,NEON_BRANCH_ID:process.env.NEON_BRANCH_ID}
 process.env.VERCEL='1'
 process.env.DATABASE_URL=''
 process.env.SUPABASE_URL=''
 delete process.env.NEON_BRANCH_ID
 try{
  const headers={}
  const response={statusCode:200,setHeader:(key,value)=>{headers[key]=value},getHeader:key=>headers[key],end(body){this.body=body}}
  const request={url:'/api/index?__mockoo_path=integrations%2Fdrive%2Fcallback&state=oauth-state',method:'GET',headers:{host:'mockoo.vercel.app'},socket:{}}
  await handler(request,response)
  assert.equal(request.url,'/api/integrations/drive/callback?state=oauth-state')
  assert.equal(response.statusCode,400)
  assert.match(response.body,/Could not initialize workspace storage/)
 }finally{
  for(const [key,value] of Object.entries(previous))if(value===undefined)delete process.env[key];else process.env[key]=value
 }
})

test('routes Shopify OAuth callbacks through the server integration handler',async()=>{
 const previous={VERCEL:process.env.VERCEL,DATABASE_URL:process.env.DATABASE_URL,SUPABASE_URL:process.env.SUPABASE_URL,NEON_BRANCH_ID:process.env.NEON_BRANCH_ID}
 process.env.VERCEL='1';process.env.DATABASE_URL='';process.env.SUPABASE_URL='';delete process.env.NEON_BRANCH_ID
 try{
  const headers={}
  const response={statusCode:200,setHeader:(key,value)=>{headers[key]=value},getHeader:key=>headers[key],end(body){this.body=body}}
  const request={url:'/api/index?__mockoo_path=integrations%2Fshopify%2Fcallback&state=oauth-state',method:'GET',headers:{host:'mockoo.vercel.app'},socket:{}}
  await handler(request,response)
  assert.equal(request.url,'/api/integrations/shopify/callback?state=oauth-state')
  assert.equal(response.statusCode,400)
  assert.match(response.body,/Could not initialize workspace storage/)
 }finally{
  for(const [key,value] of Object.entries(previous))if(value===undefined)delete process.env[key];else process.env[key]=value
 }
})
