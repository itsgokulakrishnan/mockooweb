import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TemplateStudio from '../src/features/studio/TemplateStudio';
import { backgroundCanvasSize, detectBackgroundLayer, getStudioDocument, initialConfig, validateConfig, type StudioDocument } from '../src/features/studio/model';
import { offlineRenderer as photopeaRenderer, isPhotopeaMessage, type PsdRenderer } from '../src/features/studio/renderer';
import StudioPreview from '../src/features/studio/StudioPreview';
import { templateRepository } from '../src/features/templates/repository';
import { sampleTemplates } from '../src/features/templates/sampleData';
const notice=vi.fn(),dirty=vi.fn(),back=vi.fn();
beforeEach(async()=>{await templateRepository.list();for(const t of sampleTemplates)await templateRepository.add(t);notice.mockReset();dirty.mockReset();back.mockReset()});
async function setup(id='sample-3',renderer:PsdRenderer=photopeaRenderer) {const user=userEvent.setup({applyAccept:false});const mounted=render(<TemplateStudio renderer={renderer} templateId={id} onBack={back} onNotice={notice} onDirtyChange={dirty}/>);await screen.findByRole('heading',{name:id==='sample-3'?'A space to create':'Uploaded PSD'});return {user,...mounted}}
describe('Template Studio workflow',()=>{
 it('keeps PSD artwork out of the flat layout overlay and shows the actual render in Compare',async()=>{
  const template=sampleTemplates[0],document:StudioDocument={source:'photopea',originalPreviewUrl:'data:image/png;base64,AA==',layers:[{id:'frame-art',name:'Poster Art',kind:'smart-object',visible:true,editableVisibility:true,bounds:{x:20,y:20,width:40,height:50}}]}
  const config={...initialConfig(template),targetIds:['frame-art']}
  const view=render(<StudioPreview template={template} document={document} config={config} resultUrl={null} onSelect={vi.fn()} onError={vi.fn()}/>)
  expect(screen.getByAltText('Original PSD composite')).toBeTruthy()
  view.rerender(<StudioPreview template={template} document={document} config={{...config,artwork:{name:'art.png',dataUrl:'data:image/png;base64,AA==',width:1,height:1}}} resultUrl={null} onSelect={vi.fn()} onError={vi.fn()}/>)
  expect(screen.getByAltText('Original PSD composite')).toBeTruthy()
  expect(screen.queryByAltText('Sample artwork placement')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Layout preview'}))
  const slot=view.container.querySelector('.psd-artwork-slot') as HTMLElement
  expect(slot.style.borderStyle).toBe('none')
  expect(slot.style.borderWidth).toBe('0px')
  expect(slot.style.boxShadow).toBe('none')
  expect(slot.querySelector('.slot-placeholder')).toBeNull()
  expect(screen.getByText('Test Render places artwork in the PSD frame')).toBeTruthy()
  view.rerender(<StudioPreview template={template} document={document} config={{...config,artwork:{name:'art.png',dataUrl:'data:image/png;base64,AA==',width:1,height:1}}} resultUrl="blob:rendered" onSelect={vi.fn()} onError={vi.fn()}/>)
  expect(await screen.findByAltText('Actual generated PSD mockup')).toBeTruthy()
 });
 it('applies placement to multiple selected objects and restores a saved draft',async()=>{
  const {user,unmount}=await setup();await user.click(screen.getByLabelText('Replace Your artwork 01'));await user.click(screen.getByLabelText('Replace Your artwork 02'));
  await user.selectOptions(screen.getByLabelText('Artwork fitting'),'Contain');fireEvent.change(screen.getByLabelText('Artwork position X'),{target:{value:'12'}});fireEvent.change(screen.getByLabelText('Artwork rotation'),{target:{value:'20'}});
  await user.click(screen.getByRole('button',{name:'Save Draft'}));await waitFor(()=>expect(notice).toHaveBeenCalledWith('Draft saved in this workspace.'));
  const saved=await templateRepository.get('sample-3');expect(saved?.template.studioDraft?.placements['artwork-1']).toMatchObject({fit:'Contain',x:12,rotation:20});expect(saved?.template.studioDraft?.placements['artwork-2']).toMatchObject({fit:'Contain',x:12,rotation:20});
  unmount();await setup();expect((screen.getByLabelText('Artwork fitting') as HTMLSelectElement).value).toBe('Contain');expect((screen.getByLabelText('Replace Your artwork 02') as HTMLInputElement).checked).toBe(true);
 });
 it('validates target selection and saves configuration without asserting render readiness',async()=>{
  const {user}=await setup();await user.click(screen.getByRole('button',{name:'Save Template'}));expect(await screen.findByText('Select at least one smart object for artwork replacement.')).toBeTruthy();
  await user.click(screen.getByLabelText('Replace Your artwork 01'));await user.click(screen.getByRole('button',{name:'Save Template'}));await waitFor(()=>expect(notice).toHaveBeenCalledWith('Template configuration saved. PSD rendering is still unverified.'));
  const record=await templateRepository.get('sample-3');expect(record?.template.status).toBe('Configuration Required');expect(record?.template.studioConfig?.targetIds).toEqual(['artwork-1']);expect(record?.template.studioDraft).toBeUndefined();
 });
 it('never calls a disconnected renderer or fabricates a generated comparison',async()=>{
  const renderSpy=vi.spyOn(photopeaRenderer,'render');const {user}=await setup();await user.click(screen.getByRole('button',{name:'Test Render'}));expect(await screen.findByText(/Photopea rendering is not connected. No PSD rendering/)).toBeTruthy();expect(renderSpy).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button',{name:'Compare'}));expect(screen.getByText('No generated mockup yet')).toBeTruthy();expect(screen.queryByAltText('Actual generated PSD mockup')).toBeNull();renderSpy.mockRestore();
 });
 it('uses no invented layers for uploaded files and saves metadata-only drafts',async()=>{
  await templateRepository.add({...sampleTemplates[0],id:'uploaded',name:'Uploaded PSD',sample:false,scene:null,smartObjectCount:null,detection:'pending'},new Blob(['source']));
  const {user}=await setup('uploaded');expect(screen.getByText('Layers not detected')).toBeTruthy();expect(screen.queryByLabelText('Replace Your artwork 01')).toBeNull();
  await user.click(screen.getByRole('button',{name:'Detect PSD layers'}));expect(await screen.findByText(/PSD layer detection requires a connected Photopea renderer/)).toBeTruthy();
  await user.click(screen.getByRole('button',{name:'Save Draft'}));await waitFor(()=>expect(notice).toHaveBeenCalledWith('Draft saved in this workspace.'));expect((await templateRepository.get('uploaded'))?.file?.size).toBe(6);
 });
 it('auto-selects the only smart object after detecting PSD layers',async()=>{
  await templateRepository.add({...sampleTemplates[0],id:'uploaded',name:'Uploaded PSD',sample:false,scene:null,smartObjectCount:null,detection:'pending'},new Blob(['source']));
  const document:StudioDocument={source:'photopea',layers:[{id:'0.1',name:'Poster Art',kind:'smart-object',visible:true,editableVisibility:true,bounds:{x:20,y:20,width:40,height:50},contentSize:{width:400,height:500}}]}
  const renderer:PsdRenderer={connected:true,inspect:vi.fn(async()=>document),render:vi.fn(async()=>{throw new Error('not used')})}
  const {user}=await setup('uploaded',renderer);await user.click(screen.getByRole('button',{name:'Detect PSD layers'}))
  expect(await screen.findByLabelText('Replace Poster Art')).toHaveProperty('checked',true)
 });
 it('opens the studio before loading a large template file',async()=>{
  await templateRepository.add({...sampleTemplates[0],id:'uploaded',name:'Uploaded PSD',fileSize:160*1024*1024,sample:false,scene:null,smartObjectCount:null,detection:'pending'},new Blob(['source']));
  const getFile=vi.spyOn(templateRepository,'getFile').mockImplementation(()=>new Promise(()=>{}));
  const list=vi.spyOn(templateRepository,'list');
  await setup('uploaded');
  expect(screen.getByText('Layers not detected')).toBeTruthy();expect(getFile).not.toHaveBeenCalled();expect(list).not.toHaveBeenCalled();
  getFile.mockRestore();list.mockRestore();
 });
 it('validates artwork and exposes zoom, visibility and output controls',async()=>{
  const {user}=await setup();await user.upload(screen.getByLabelText('Upload artwork to place'),new File(['abc'],'bad.txt',{type:'text/plain'}));expect(await screen.findByText('Choose a PNG, JPEG, or WebP image.')).toBeTruthy();
  await user.click(screen.getByRole('button',{name:'Zoom in'}));expect(screen.getByText('125%')).toBeTruthy();await user.click(screen.getByRole('button',{name:'Fit preview'}));expect(within(screen.getByRole('region',{name:'Mockup preview'})).getByText('100%')).toBeTruthy();
  await user.click(screen.getByLabelText('Hide Your artwork 01'));expect(screen.getByLabelText('Show Your artwork 01')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Output width'),{target:{value:'2000'}});expect((screen.getByLabelText('Output height') as HTMLInputElement).value).toBe('1500');
  await user.selectOptions(screen.getByLabelText('Output format'),'JPEG');expect((screen.getByLabelText('Output quality') as HTMLInputElement).disabled).toBe(false);
 });
 it('accepts artwork above the old Studio limits when within Artwork Library limits',async()=>{
  const OriginalImage=globalThis.Image;
  class DecodableImage{naturalWidth=8000;naturalHeight=8000;onload:(()=>void)|null=null;onerror:(()=>void)|null=null;set src(_:string){queueMicrotask(()=>this.onload?.())}}
  vi.stubGlobal('Image',DecodableImage);
  try{
   await setup();const file=new File(['png'],'large.png',{type:'image/png'});
   Object.defineProperty(file,'size',{value:11*1024*1024});
   fireEvent.change(screen.getByLabelText('Upload artwork to place'),{target:{files:[file]}});
   expect(await screen.findByAltText('Uploaded artwork to place')).toBeTruthy();
  }finally{vi.stubGlobal('Image',OriginalImage)}
 });
 it('reselects the sole smart object when reopening an already-detected PSD',async()=>{
  const document:StudioDocument={source:'photopea',layers:[{id:'0.1',name:'Poster Art',kind:'smart-object',visible:true,editableVisibility:true,bounds:{x:20,y:20,width:40,height:50},contentSize:{width:400,height:500}}]}
  await templateRepository.add({...sampleTemplates[0],id:'uploaded',name:'Uploaded PSD',sample:false,scene:null,smartObjectCount:1,detection:'complete',studioDocument:document,smartObjects:[{id:'0.1',name:'Poster Art',layerPath:['0','1'],width:400,height:500,replacementMode:'fill'}]},new Blob(['source']));
  await setup('uploaded')
  expect((screen.getByLabelText('Replace Poster Art') as HTMLInputElement).checked).toBe(true)
 });
 it('auto-selects a clearly named full-canvas PSD background layer',async()=>{
  const document:StudioDocument={source:'photopea',layers:[
   {id:'0',name:'Poster Art',kind:'smart-object',visible:true,editableVisibility:true,bounds:{x:20,y:20,width:60,height:60}},
   {id:'1',name:'Background image',kind:'pixel',visible:true,editableVisibility:true,bounds:{x:0,y:0,width:100,height:100}}
  ]}
  await templateRepository.add({...sampleTemplates[0],id:'uploaded',name:'Uploaded PSD',sample:false,scene:null,smartObjectCount:1,detection:'complete',studioDocument:document,smartObjects:[{id:'0',name:'Poster Art',layerPath:['0'],width:400,height:500,replacementMode:'fill'}]},new Blob(['source']))
  const {user}=await setup('uploaded')
  await user.click(screen.getByRole('button',{name:'Template'}))
  expect((screen.getByLabelText('PSD background image layer') as HTMLSelectElement).value).toBe('1')
 });
 it('skips large-file optimization during Template Studio test renders',async()=>{
  const document:StudioDocument={source:'photopea',layers:[{id:'0',name:'Poster Art',kind:'smart-object',visible:true,editableVisibility:true,bounds:{x:20,y:20,width:60,height:60},contentSize:{width:400,height:500}}]}
  const template={...sampleTemplates[0],id:'uploaded',name:'Uploaded PSD',sample:false,scene:null,detection:'complete' as const,smartObjectCount:1,studioDocument:document,smartObjects:[{id:'0',name:'Poster Art',layerPath:['0'],width:400,height:500,replacementMode:'fill' as const}]}
  const config=initialConfig(template);config.targetIds=['0'];config.placements['0']={fit:'Cover',x:0,y:0,scale:100,rotation:0};config.artwork={name:'art.png',dataUrl:'data:image/png;base64,AA==',width:1,height:1};template.studioConfig=config
  await templateRepository.add(template,new Blob(['source']))
  const renderer:PsdRenderer={connected:true,inspect:vi.fn(),render:vi.fn(async()=>({image:new Blob(['render'],{type:'image/png'}),mimeType:'image/png',configFingerprint:'',warnings:[]}))}
  const original=globalThis.createImageBitmap
  vi.stubGlobal('createImageBitmap',vi.fn(async()=>({width:1,height:1,close:vi.fn()})))
  try{
   const {user}=await setup('uploaded',renderer)
   await user.click(screen.getByRole('button',{name:'Test Render'}))
   await waitFor(()=>expect(renderer.render).toHaveBeenCalledTimes(1))
   expect(vi.mocked(renderer.render).mock.calls[0][0].optimizeOutput).toBe(false)
  }finally{vi.stubGlobal('createImageBitmap',original)}
 });
});
describe('Configuration and rendering boundaries',()=>{
 it('keeps the original PSD composition dimensions while calculating background-only aspect presets',()=>{
  expect(backgroundCanvasSize(2400,3200,'original')).toEqual({width:2400,height:3200})
  expect(backgroundCanvasSize(2400,3200,'portrait')).toEqual({width:2560,height:3200})
  expect(backgroundCanvasSize(2400,3200,'square')).toEqual({width:3200,height:3200})
  expect(backgroundCanvasSize(2400,3200,'landscape')).toEqual({width:4267,height:3200})
  expect(backgroundCanvasSize(4000,3000,'portrait')).toEqual({width:4000,height:5000})
 });
 it('detects a full-canvas PSD background layer without mistaking the frame smart object',()=>{
  expect(detectBackgroundLayer([
   {id:'frame',name:'Poster Art',kind:'smart-object',visible:true,editableVisibility:true,bounds:{x:20,y:10,width:60,height:80}},
   {id:'bg',name:'Background image',kind:'pixel',visible:true,editableVisibility:true,bounds:{x:0,y:0,width:100,height:100}}
  ])).toBe('bg')
 });
 it('requires a visible image layer for background aspect presets',()=>{
  const document:StudioDocument={source:'photopea',layers:[{id:'bg',name:'Background',kind:'pixel',visible:true,editableVisibility:true,bounds:{x:0,y:0,width:100,height:100}},{id:'frame',name:'Frame',kind:'smart-object',visible:true,editableVisibility:true}]}
  const config={...initialConfig(sampleTemplates[0]),targetIds:['frame'],backgroundLayerId:'bg'}
  config.output.backgroundRatio='square'
  expect(validateConfig(config,document,'save')).toEqual([])
  config.visibility.bg=false
  expect(validateConfig(config,document,'save').join(' ')).toContain('Show the selected background image layer')
 });
 it('rejects invalid transforms, output sizes, and incomplete matching rules',()=>{
  const doc=getStudioDocument(sampleTemplates[0]),config=initialConfig(sampleTemplates[0]);config.targetIds=['artwork-1'];config.placements['artwork-1']={fit:'Cover',x:0,y:0,scale:0,rotation:200};config.output.width=NaN;config.matching.enabled=true;
  const errors=validateConfig(config,doc,'save');expect(errors.some(e=>e.includes('dimensions'))).toBe(true);expect(errors.some(e=>e.includes('transforms'))).toBe(true);expect(errors.some(e=>e.includes('product type'))).toBe(true);
 });
 it('accepts Photopea messages only from the intended frame and origin',()=>{
  const frame={} as Window;expect(isPhotopeaMessage({origin:'https://www.photopea.com',source:frame} as MessageEvent,frame)).toBe(true);expect(isPhotopeaMessage({origin:'https://other.example',source:frame} as MessageEvent,frame)).toBe(false);expect(isPhotopeaMessage({origin:'https://www.photopea.com',source:{}} as MessageEvent,frame)).toBe(false);
 });
});

it('rejects a replacement hidden by its layer or parent unless explicitly shown',()=>{
 const doc=getStudioDocument(sampleTemplates[0]),config=initialConfig(sampleTemplates[0])
 doc.source='photopea'
 const group=doc.layers[0],target=group.children![0]
 config.targetIds=[target.id]
 target.visible=false
 expect(validateConfig(config,doc,'save').join(' ')).toContain('parent groups')
 config.visibility[target.id]=true
 expect(validateConfig(config,doc,'save')).toEqual([])
 config.visibility[group.id]=false
 expect(validateConfig(config,doc,'save').join(' ')).toContain('parent groups')
})
