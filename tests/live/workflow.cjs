const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
const oak=process.env.MOCKOO_OAK==='1'
let dir
const {loadImage,createCanvas}=require('@napi-rs/canvas')
async function verify(path){
 const bytes=require('fs').readFileSync(path)
 assert.equal(bytes[0],path.endsWith('.png')?137:255)
 const image=await loadImage(path)
 const ctx=createCanvas(image.width,image.height).getContext('2d')
 ctx.drawImage(image,0,0)
 if(oak)return require('./oak.cjs').check(ctx,dir,path.endsWith('.jpg'))
 const pixel=(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data)
 console.log(path,image.width,image.height,pixel(130,300),pixel(420,300),pixel(130,440),pixel(440,170))
 assert.equal(image.width,1200);assert.equal(image.height,900)
 for(const x of [0,600]){
 assert(pixel(x+130,300)[0]>210&&pixel(x+130,300)[1]<70)
 assert(pixel(x+420,300)[2]>210)
 assert(pixel(x+130,440)[0]<190)
 assert(pixel(x+440,170)[1]>160)
 }
}
;(async()=>{
 dir=oak?await require('./oak.cjs').create():require('./fixtures.cjs')
 console.log(dir)
 const browser=await chromium.launch({channel:'chrome',headless:true})
 const page=await browser.newPage({viewport:{width:1500,height:1000}})
 const apiRequests=[]
 if(process.env.MOCKOO_BROWSER_ONLY)await page.route('**/api/data/**',route=>{
 apiRequests.push(route.request().url())
 return route.abort()
 })
 page.on('pageerror',e=>console.log(e.message.slice(0,150)))
 page.setDefaultTimeout(10000)
 const button=name=>page.getByRole('button',{name,exact:true}).first()
 async function save(locator,filename){
 const pending=page.waitForEvent('download');await locator.click()
 await (await pending).saveAs(dir+'/'+filename)
 await verify(dir+'/'+filename)
 const image=page.getByAltText('Actual generated PSD mockup',{exact:true}).first()
 await image.waitFor()
 const shown=await image.evaluate(async img=>{await img.decode();return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await (await fetch(img.src)).arrayBuffer())))})
 assert.deepEqual(shown,Array.from(require('node:crypto').createHash('sha256').update(require('fs').readFileSync(dir+'/'+filename)).digest()))
 console.log(filename,'decoded preview matches downloaded bytes')
 }
 try{
 await page.goto((process.env.MOCKOO_TEST_URL||'http://127.0.0.1:5173')+'/#/templates')
 await page.getByLabel('Upload PSD or PSDT files').setInputFiles(dir+'/scene.psd')
 await page.locator('article').filter({has:page.getByText('scene',{exact:true})}).getByText('Configure',{exact:true}).first().click()
 await button('Detect PSD layers').click()
 if(oak){
 await page.getByLabel('Replace Fine art print').check({timeout:60000})
 await button('Show Fine art print').click()
 await button('Hide Fine art print').waitFor()
 }
 else {
 await page.getByLabel('Replace Insert 0').check({timeout:60000})
 await page.getByLabel('Replace Insert 1').check()
 }
 await page.getByLabel('Upload artwork to place').setInputFiles(dir+'/art.png')
 await button('Test Render').click()
 const link=page.getByText('Download render',{exact:true})
 await link.waitFor({timeout:60000})
 await save(link,'studio.png')
 await button('Save Template').click()
 await page.getByText('Template saved. Ready for Mockup Generator.').waitFor()
 await button('Mockup Generator').click()
 await page.getByLabel('Upload generator artwork').setInputFiles(dir+'/art.png')
 await button('Add more templates').click()
 const selected=page.locator('.generator-template-choice[aria-pressed=true]')
 for(const el of await selected.all())if(await el.getAttribute('aria-label')!=='Select template scene')await el.click()
 const target=page.getByLabel('Select template scene',{exact:true})
 if(await target.getAttribute('aria-pressed')!=='true')await target.click()
 await button('Use selected templates').click()
 await button('Generate Mockups').click()
 const download=page.locator('button[aria-label^="Download "][aria-label$=".jpg"]').first()
 await download.waitFor({timeout:60000})
 await save(download,'generator.jpg')
 if(process.env.MOCKOO_TEST_URL){
 await button('Save selected').click()
 await button('Save mockups').click()
 await page.getByText('Saved to Generated Mockups Library',{exact:true}).waitFor()
 await page.reload()
 await button('Dashboard').click()
 await page.locator('.mockup-card img').first().waitFor()
 await button('Generated Mockups').click()
 await page.locator('.gm-grid article img').first().waitFor()
 await page.reload()
 await page.locator('.gm-grid article img').first().waitFor()
 console.log('Saved output and reloaded library verified')
 if(process.env.MOCKOO_BROWSER_ONLY){
 assert.deepEqual(apiRequests,[])
 console.log('Browser-only workflow: 0 database API requests')
 }
 }
 }catch(e){console.log((await page.locator('body').innerText()).slice(-1200));throw e}
 finally{await browser.close()}
})()
