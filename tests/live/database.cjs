const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const root=process.env.MOCKOO_TEST_URL
assert.match(root||'',/^http:\/\/127\.0\.0\.1:\d+$/,'Use an isolated local server with a temporary MOCKOO_DATA directory')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 const page=await browser.newPage({viewport:{width:1520,height:960}})
 const failed=[]
 page.on('pageerror',e=>failed.push(e.message))
 page.on('response',res=>{if(res.url().includes('/api/data/')&&!res.ok())failed.push(res.status()+' '+res.url())})
 const button=name=>page.getByRole('button',{name,exact:true}).first()
 const go=async path=>{await page.goto(root+'/#/'+path);await page.locator('main:visible h1').first().waitFor({timeout:12000})}
 const name='Test '+Date.now()
 page.setDefaultTimeout(6000)
 try{
 await go('settings')
 await page.getByLabel('Workspace name').fill(name)
 await button('Save changes').click()
 await page.getByText('Settings saved in this workspace.').waitFor()
 await page.reload()
 await page.getByLabel('Workspace name').waitFor()
 assert.equal(await page.getByLabel('Workspace name').inputValue(),name)
 await go('projects')
 await button('New project').click()
 await page.getByLabel('Project name').fill(name)
 await button('Save').click()
 await page.locator('main:visible').getByText(name,{exact:true}).first().waitFor()
 await page.reload()
 await page.locator('main:visible').getByText(name,{exact:true}).first().waitFor()
 for(const path of ['templates','artworks','generator','generated','bulk','products','integrations','settings','dashboard']){
 await go(path)
 console.log(path,await page.locator('main:visible h1').first().innerText())
 }
 assert.deepEqual(failed,[])
 }catch(e){console.error(failed,(await page.locator('body').innerText()).slice(-600));throw e}
 finally{await browser.close()}
})()
