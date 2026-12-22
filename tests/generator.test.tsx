import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockupGenerator from '../src/features/generator/MockupGenerator';
import { defaultExport, generatorConfig, outputFilename, validateExport, type GeneratedMockup } from '../src/features/generator/model';
import { generatorRepository } from '../src/features/generator/repository';
import { renderMockup } from '../src/features/generator/render';
import { buildZip, crc32 } from '../src/features/generator/zip';
import { createShopifyExport } from '../src/features/generator/shopifyCsv';
import { validatePublish, type ShopifyMockupPublisher } from '../src/features/generator/publishing';
import { artworkRepository } from '../src/features/artworks/repository';
import { templateRepository } from '../src/features/templates/repository';
import { sampleTemplates } from '../src/features/templates/sampleData';
import { configFingerprint, type PsdRenderer } from '../src/features/studio/renderer';
import { getStudioDocument } from '../src/features/studio/model';
import type { LibraryTemplate } from '../src/features/templates/types';
import type { Artwork } from '../src/features/artworks/types';
import App from '../src/App';
const png=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jG1kAAAAASUVORK5CYII='),c=>c.charCodeAt(0));
const notice=vi.fn(),dirty=vi.fn();
const product={name:'Botanical print',sku:'BOT-001',productId:'real-product-id',storeDomain:'example.myshopify.com'};
const realArtwork:Artwork={id:'real-art',name:'Product Artwork',fileName:'product.png',width:2400,height:3200,size:png.length,format:'PNG',hash:'original-hash',source:'shopify',product,folderId:null,collectionIds:[],createdAt:'2026-12-18T00:00:00Z',updatedAt:'2026-12-18T00:00:00Z',sample:false};
const realTemplate:LibraryTemplate={...sampleTemplates[1],id:'real-template',name:'Configured test scene',width:2400,height:3200,sample:false,scene:null,status:'Configuration Required',detection:'complete',studioDocument:{...getStudioDocument(sampleTemplates[1]),source:'photopea'}};
realTemplate.studioConfig={...generatorConfig(sampleTemplates[1]),name:realTemplate.name,category:realTemplate.category,output:{width:2400,height:3200,format:'PNG',quality:90,lockRatio:true}};
const offline:PsdRenderer={connected:false,inspect:vi.fn(),render:vi.fn()};
const connected:PsdRenderer={connected:true,inspect:vi.fn(),render:vi.fn(async(request,progress)=>{progress({stage:'exporting',percent:100});return {image:new Blob([png],{type:'image/png'}),mimeType:'image/png',configFingerprint:configFingerprint(request.config),warnings:[]}})};
beforeAll(()=>{Object.defineProperty(URL,'createObjectURL',{configurable:true,value:vi.fn(()=>`blob:test-${Math.random()}`)});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:vi.fn()});vi.stubGlobal('createImageBitmap',vi.fn(async()=>({width:2400,height:3200,close:vi.fn()})))});
beforeEach(async()=>{
 await generatorRepository.load();await new Promise<void>((resolve,reject)=>{const r=indexedDB.open('mockoo-generated-assets',1);r.onsuccess=()=>{const tx=r.result.transaction(['outputs','drafts','projects'],'readwrite');for(const key of ['outputs','drafts','projects'])tx.objectStore(key).clear();tx.oncomplete=()=>{r.result.close();resolve()};tx.onerror=()=>reject(tx.error)}});
 await templateRepository.list();await templateRepository.add(realTemplate,new Blob(['test-only PSD source']));await artworkRepository.list();await artworkRepository.put({artwork:realArtwork,original:new Blob([png],{type:'image/png'}),preview:new Blob([png],{type:'image/png'})},realArtwork.id).catch(async()=>{await artworkRepository.put({artwork:realArtwork,original:new Blob([png],{type:'image/png'}),preview:new Blob([png],{type:'image/png'})})});
 notice.mockReset();dirty.mockReset();vi.mocked(offline.render).mockClear();vi.mocked(connected.render).mockClear();window.history.replaceState({},'', '/');
});
async function setup(renderer=offline,publisher?:ShopifyMockupPublisher){const user=userEvent.setup();const mounted=render(<MockupGenerator onNotice={notice} onDirtyChange={dirty} renderer={renderer} publisher={publisher}/>);await screen.findByRole('heading',{name:'Mockup Generator'});return {user,...mounted}}
async function chooseArtwork(user:ReturnType<typeof userEvent.setup>){await user.click(screen.getByRole('button',{name:'Shopify products',exact:true}));await user.click(await screen.findByRole('button',{name:/Product Artwork.*2400/}));}
async function chooseRealTemplate(user:ReturnType<typeof userEvent.setup>){await user.click(screen.getByLabelText('Browse mockup templates'));const current=screen.queryByRole('button',{name:'Select template Soft light living room'});if(current?.getAttribute('aria-pressed')==='true')await user.click(current);await user.click(screen.getByRole('button',{name:'Select template Configured test scene'}));await user.click(screen.getByRole('button',{name:'Use selected templates'}));await user.selectOptions(screen.getByLabelText('Generator export format'),'PNG');}
describe('Mockup Generator workflow',()=>{
 it('loads from shared navigation and requires artwork before generation',async()=>{
  window.history.replaceState({},'','/#/dashboard');const user=userEvent.setup();render(<App/>);await user.click(screen.getByRole('button',{name:'Mockup Generator',exact:true}));await screen.findByRole('heading',{name:'Mockup Generator'});expect(window.location.hash).toBe('#/generator');await user.click(screen.getAllByRole('button',{name:'Generate Mockups',exact:true})[0]);expect(await screen.findByText('Choose or upload an artwork first.')).toBeTruthy();
 });
 it('selects product artwork, filters scenes, switches previews, and restores draft settings',async()=>{
  const {user,unmount}=await setup();await chooseArtwork(user);await user.click(screen.getByLabelText('Browse mockup templates'));await user.selectOptions(screen.getByLabelText('Template frame filter'),'Canvas');expect(screen.getByRole('button',{name:'Select template Natural canvas study'})).toBeTruthy();expect(screen.queryByRole('button',{name:'Select template Soft light living room'})).toBeNull();await user.click(screen.getByRole('button',{name:'Select template Natural canvas study'}));await user.click(screen.getByRole('button',{name:'Use selected templates'}));await user.click(screen.getByLabelText('Next selected preview'));expect(screen.getByText('2 / 2')).toBeTruthy();await user.selectOptions(screen.getByLabelText('Generator artwork fit'),'Contain');fireEvent.change(screen.getByLabelText('Generator rotation'),{target:{value:'15'}});await user.click(screen.getByRole('button',{name:'Save draft'}));await waitFor(()=>expect(notice).toHaveBeenCalledWith('Generator draft saved to your workspace. No rendering was performed.'));
  const stored=await generatorRepository.load();expect(stored.draft?.artworkId).toBe('real-art');expect(stored.draft?.configs['sample-5'].placements['artwork-1']).toMatchObject({fit:'Contain',rotation:15});expect(stored.draft?.configs['sample-5'].artwork).toBeUndefined();unmount();await setup();expect(await screen.findByText('Product Artwork')).toBeTruthy();expect(screen.getByText('2', {selector:'.generator-section-title h2>span'})).toBeTruthy();
 });
 it('reports disconnected rendering and retries without creating pretend outputs',async()=>{
  const {user}=await setup();await chooseArtwork(user);await user.click(screen.getAllByRole('button',{name:'Generate Mockups',exact:true})[0]);expect(await screen.findByText(/Photopea is not connected. No PSD render/)).toBeTruthy();expect(offline.render).not.toHaveBeenCalled();await user.click(screen.getByLabelText('Retry Soft light living room'));await waitFor(()=>expect(screen.getByText(/Photopea is not connected. No PSD render/)).toBeTruthy());expect((await generatorRepository.load()).outputs).toHaveLength(0);expect((screen.getByRole('button',{name:'Download all ZIP'}) as HTMLButtonElement).disabled).toBe(true);expect((screen.getByRole('button',{name:'Download Shopify CSV'}) as HTMLButtonElement).disabled).toBe(true);expect((screen.getByRole('button',{name:'Mockups by artwork ZIP'}) as HTMLButtonElement).disabled).toBe(true);await user.click(screen.getByRole('button',{name:'Publish to Shopify'}));expect(screen.getByText('No generated images selected')).toBeTruthy();expect((screen.getByRole('button',{name:'Publish selected images'}) as HTMLButtonElement).disabled).toBe(true);
 });
 it('accepts only verified adapter results, saves to a project, and reviews publishing',async()=>{
  const publisher:ShopifyMockupPublisher={connected:false,publish:vi.fn()};const {user}=await setup(connected,publisher);await chooseArtwork(user);await chooseRealTemplate(user);await user.click(screen.getAllByRole('button',{name:'Generate Mockups',exact:true})[0]);await screen.findByText('Actual PSD output received');expect(connected.render).toHaveBeenCalledTimes(1);expect(vi.mocked(connected.render).mock.calls[0][0].preserveOriginalDocument).toBe(true);expect(vi.mocked(connected.render).mock.calls[0][0].optimizeOutput).toBe(true);expect(screen.getByText('Unsaved output')).toBeTruthy();expect((screen.getByRole('button',{name:'Download Shopify CSV'}) as HTMLButtonElement).disabled).toBe(false);expect((screen.getByRole('button',{name:'Mockups by artwork ZIP'}) as HTMLButtonElement).disabled).toBe(false);await user.click(screen.getByRole('button',{name:'Save selected'}));await user.selectOptions(screen.getByLabelText('Generated mockup destination'),'new');await user.type(screen.getByLabelText('Project name'),'Botanical launch');await user.click(screen.getByRole('button',{name:'Save mockups'}));await screen.findByText('Saved to project');const stored=await generatorRepository.load();expect(stored.outputs).toHaveLength(1);expect(stored.projects[0].name).toBe('Botanical launch');expect(stored.outputs[0].blob.size).toBe(png.length);expect(stored.outputs[0].config.artwork).toBeUndefined();
  await user.click(screen.getByRole('button',{name:'Publish to Shopify'}));expect(within(screen.getByRole('dialog')).getByText('Botanical print')).toBeTruthy();await user.click(screen.getByLabelText('I reviewed these images, their order, and the linked product.'));await user.click(screen.getByRole('button',{name:'Publish selected images'}));expect(await screen.findByText('Shopify publishing is not connected. No images have been uploaded or published.')).toBeTruthy();expect(publisher.publish).not.toHaveBeenCalled();
 });
 it('publishes only the reviewed order to the selected product through a connected test adapter',async()=>{
  const settings={...defaultExport,format:'PNG' as const};const request={artwork:realArtwork,template:realTemplate,config:realTemplate.studioConfig!,settings,batchId:'review-test',index:1};
  const first=await renderMockup(request,connected,()=>{},new AbortController().signal),second=await renderMockup({...request,index:2},connected,()=>{},new AbortController().signal);await generatorRepository.saveOutputs([first,second],null);
  const publisher:ShopifyMockupPublisher={connected:true,publish:vi.fn(async req=>({mediaIds:req.images.map(i=>`confirmed-${i.outputId}`),productId:req.product.productId,storeDomain:req.product.storeDomain}))};
  const {user}=await setup(connected,publisher);await user.click(screen.getByLabelText(`Select output ${first.filename}`));await user.click(screen.getByLabelText(`Select output ${second.filename}`));await user.click(screen.getByRole('button',{name:'Publish to Shopify'}));
  const originalOrder=Array.from(screen.getByRole('dialog').querySelectorAll('.generator-publish-list img')).map(i=>i.getAttribute('src'));await user.click(screen.getByLabelText('Move image 1 down'));const changedOrder=Array.from(screen.getByRole('dialog').querySelectorAll('.generator-publish-list img')).map(i=>i.getAttribute('src'));expect(changedOrder).toEqual([...originalOrder].reverse());
  await user.selectOptions(screen.getByLabelText('Image placement'),'prepend');await user.clear(screen.getByLabelText('Alt text for image 1'));await user.type(screen.getByLabelText('Alt text for image 1'),'Reviewed botanical room scene');await user.click(screen.getByLabelText('I reviewed these images, their order, and the linked product.'));await user.click(screen.getByRole('button',{name:'Publish selected images'}));
  await waitFor(()=>expect(publisher.publish).toHaveBeenCalledTimes(1));const published=vi.mocked(publisher.publish).mock.calls[0][0];expect(published.product).toEqual({productId:product.productId,storeDomain:product.storeDomain});expect(published.placement).toBe('prepend');expect(published.images.map(i=>i.position)).toEqual([1,2]);expect(published.images[0].altText).toBe('Reviewed botanical room scene');
 });
 it('cancels in-flight rendering without accepting late results',async()=>{
  let resolveRender:((value:any)=>void)|undefined;const pending:PsdRenderer={connected:true,inspect:vi.fn(),render:vi.fn(request=>new Promise(resolve=>{resolveRender=()=>resolve({image:new Blob([png],{type:'image/png'}),mimeType:'image/png',configFingerprint:configFingerprint(request.config),warnings:[]})}))};const {user}=await setup(pending);await chooseArtwork(user);await chooseRealTemplate(user);await user.click(screen.getAllByRole('button',{name:'Generate Mockups',exact:true})[0]);await waitFor(()=>expect(pending.render).toHaveBeenCalled());await user.click(screen.getByRole('button',{name:'Cancel generation'}));await screen.findByText('Generation cancelled. No output was accepted.');await act(async()=>resolveRender?.({}));expect(screen.queryByText('Unsaved output')).toBeNull();
 });
});
describe('Rendering and export boundaries',()=>{
 it('exports one Shopify product with ordered mockup rows and a matching image bundle',()=>{
  const first={id:'one',filename:'room-one.png',templateName:'Bright room',product:{...product,name:'Existing listing title',sku:'EXISTING-SKU'},artworkId:'real-art',artworkName:'Botanical, "prints"',blob:new Blob(['one'])} as GeneratedMockup;
  const second={...first,id:'two',filename:'room-two.png',templateName:'Warm room',blob:new Blob(['two'])};
  const other={...first,id:'other',artworkId:'second-art',artworkName:'Second artwork',product:{...product,productId:'another-product',name:'Other print'},filename:'other.png',blob:new Blob(['other'])};
  const {csv,files}=createShopifyExport([first,second,other]);
  const parseRow=(line:string)=>{
   const cells:string[]=[];let cell='',quoted=false;
   for(let index=0;index<line.length;index++){
    const char=line[index];
    if(quoted&&char==='"'&&line[index+1]==='"'){cell+='"';index++}
    else if(char==='"')quoted=!quoted;
    else if(char===','&&!quoted){cells.push(cell);cell=''}
    else cell+=char;
   }
   cells.push(cell);return cells;
  };
  const rows=csv.slice(1).trimEnd().split('\r\n').map(parseRow),headers=rows[0],products=rows.slice(1);
  const column=(name:string)=>headers.indexOf(name);
  expect(headers).toContain('Body (HTML)');
  expect(headers).toContain('Image Src');
  expect(headers).not.toContain('Mockup Filename');
  expect(products).toHaveLength(3);
  expect(products[0][column('Title')]).toBe('Botanical, "prints"');
  expect(products[0][column('Variant SKU')]).toBe('');
  expect(products[0][column('SEO Title')]).toBe('Botanical, "prints"');
  expect(products[0][column('Body (HTML)')]).toBe('');
  expect(products[0][column('SEO Description')]).toBe('');
  expect(products[0][column('Status')]).toBe('draft');
  expect(products[0][column('Image Src')]).toBe('');
  expect(products[1][column('Title')]).toBe('');
  expect(products[1][column('Handle')]).toBe(products[0][column('Handle')]);
  expect(products[1][column('Image Position')]).toBe('2');
  expect(products[2][column('Handle')]).not.toBe(products[0][column('Handle')]);
  expect(files.map(file=>file.name)).toEqual([
   'artworks/Botanical--prints/room-one.png',
   'artworks/Botanical--prints/room-two.png',
   'artworks/Second-artwork/other.png'
  ]);
 });
 it('rejects sample sources and stale original versions with a connected adapter',async()=>{
  const req={artwork:realArtwork,template:sampleTemplates[0],config:generatorConfig(sampleTemplates[0]),settings:defaultExport,batchId:'test',index:1};await expect(renderMockup(req,connected,()=>{},new AbortController().signal)).rejects.toThrow('sample scene');await expect(renderMockup({...req,template:realTemplate,artwork:{...realArtwork,hash:'old'}},connected,()=>{},new AbortController().signal)).rejects.toThrow('changed or was deleted');expect(connected.render).not.toHaveBeenCalled();
 });
 it('rejects wrong format, configuration, and dimensions returned by an adapter',async()=>{
  const request={artwork:realArtwork,template:realTemplate,config:realTemplate.studioConfig!,settings:{...defaultExport,format:'PNG' as const},batchId:'test',index:1};const wrong:PsdRenderer={...connected,render:vi.fn(async()=>({image:new Blob(['bad'],{type:'image/jpeg'}),mimeType:'image/jpeg',configFingerprint:'bad',warnings:[]}))};await expect(renderMockup(request,wrong,()=>{},new AbortController().signal)).rejects.toThrow('requested image format');
  wrong.render=vi.fn(async()=>({image:new Blob([png],{type:'image/png'}),mimeType:'image/png',configFingerprint:'bad',warnings:[]}));await expect(renderMockup(request,wrong,()=>{},new AbortController().signal)).rejects.toThrow('different configuration');
  vi.mocked(createImageBitmap).mockResolvedValueOnce({width:12,height:12,close:vi.fn()} as unknown as ImageBitmap);await expect(renderMockup(request,connected,()=>{},new AbortController().signal)).rejects.toThrow('dimensions');
 });
 it('renders from preloaded PSD and artwork inputs without repeating repository reads',async()=>{
  const artworkList=vi.spyOn(artworkRepository,'list'),templateGet=vi.spyOn(templateRepository,'get')
  const request={artwork:realArtwork,template:realTemplate,config:realTemplate.studioConfig!,settings:{...defaultExport,format:'PNG' as const},batchId:'preloaded-inputs',index:1,preloadedArtwork:{hash:realArtwork.hash,dataUrl:'data:image/png;base64,AA=='},preloadedSource:{template:realTemplate,file:new Blob(['test PSD'])}}
  try{
   const output=await renderMockup(request,connected,()=>{},new AbortController().signal)
   expect(output.format).toBe('PNG')
   expect(artworkList).not.toHaveBeenCalled()
   expect(templateGet).not.toHaveBeenCalled()
   expect(vi.mocked(connected.render).mock.calls.at(-1)?.[0].config.artwork?.dataUrl).toBe(request.preloadedArtwork.dataUrl)
  }finally{artworkList.mockRestore();templateGet.mockRestore()}
 });
 it('builds a valid ZIP directory and losslessly stores binary payloads',async()=>{
  const blob=await buildZip([{name:'art.png',blob:new Blob([png])},{name:'art.png',blob:new Blob(['second'])}]);const bytes=new Uint8Array(await blob.arrayBuffer()),view=new DataView(bytes.buffer);expect(view.getUint32(0,true)).toBe(0x04034b50);expect(view.getUint16(8,true)).toBe(0);const nameLength=view.getUint16(26,true);expect(bytes.slice(30+nameLength,30+nameLength+png.length)).toEqual(png);expect(view.getUint32(14,true)).toBe(crc32(png));const end=bytes.length-22;expect(view.getUint32(end,true)).toBe(0x06054b50);expect(view.getUint16(end+10,true)).toBe(2);expect(new TextDecoder().decode(bytes)).toContain('art-2.png');
 });
 it('validates filenames, output dimensions, and real single-product publishing',()=>{
  expect(outputFilename(defaultExport,'../../flower','Room / one',1)).not.toMatch(/[\\/]/);expect(outputFilename({...defaultExport,pattern:'print'},'a','b',2)).toBe('print-02.jpg');expect(validateExport({...defaultExport,pattern:'{unknown}'}).length).toBe(1);expect(validateExport({...defaultExport,size:'custom',width:NaN}).length).toBe(1);
  expect(validatePublish([],true)).toContain('Select');const output={product,sampleProduct:true} as GeneratedMockup;expect(validatePublish([output],true)).toContain('Sample');expect(validatePublish([{...output,sampleProduct:false}],false)).toContain('Review');expect(validatePublish([{...output,sampleProduct:false}],true)).toBeNull();expect(validatePublish([{...output,sampleProduct:false},{...output,sampleProduct:false,product:{...product,productId:'other'}}],true)).toContain('same Shopify');
 });
});
