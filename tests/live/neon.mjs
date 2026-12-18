import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import postgres from 'postgres'

const root=process.env.MOCKOO_TEST_URL||'http://127.0.0.1:3100'
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/)
assert.ok(process.env.DATABASE_URL_UNPOOLED)
const sql=postgres(process.env.DATABASE_URL_UNPOOLED,{ssl:'verify-full',prepare:false,max:1})
const browser=await chromium.launch({channel:'chrome',headless:true})
const page=await browser.newPage()
page.setDefaultTimeout(90000)
const id='smoke-'+randomUUID()
let workspace
async function call(path,body){
 const result=await page.request.post(root+'/api/data/'+path,{headers:{'X-Mockoo-Request':'database','X-Workspace':workspace},data:body,timeout:60000})
 assert.equal(result.status(),200,await result.text())
 return result.json()
}
try{
 const init=page.waitForResponse(r=>r.url()===root+'/api/data/init')
 await page.goto(root+'/#/dashboard')
 const res=await init
 assert.equal(res.status(),200,await res.text())
 const data=await res.json()
 assert.equal(data.remote,true)
 workspace=data.id
 await page.locator('.stats-grid .stat-number').first().getByText(/^\d+$/).waitFor()
 console.log('HTTP 200 /api/data/init · dashboard loaded · remote=true')
 const migrations=await sql`select name from public.mockoo_migrations order by name`
 console.log('Direct migration check:',migrations.map(m=>m.name).join(', '))
 assert.ok(migrations.length>=2)
 const record={id,name:'Mockoo connection probe'}
 await call('write',{changes:[{table:'drafts',id,insert:true,data:record}]})
 const [row]=await sql`select data from mockoo.drafts where workspace_id=${workspace} and id=${id}`
 assert.deepEqual(row.data,record)
 console.log('Pooled API write → independent direct Neon read: PASS')
 await call('write',{changes:[{table:'drafts',id,data:{...record,name:'updated'}}]})
 assert.deepEqual(await call('list',{table:'drafts',id,filters:{name:'updated'}}),[{...record,name:'updated'}])
 await call('write',{changes:[{table:'drafts',id}]})
 assert.deepEqual(await call('list',{table:'drafts',id}),[])
 console.log('Update, read and delete through the running app: PASS')
}finally{
 await browser.close()
 try{
 if(workspace)await sql`delete from mockoo.drafts where workspace_id=${workspace} and id=${id}`
 }finally{await sql.end()}
}
