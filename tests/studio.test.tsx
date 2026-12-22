import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TemplateStudio from '../src/features/studio/TemplateStudio';
import { getStudioDocument, initialConfig, validateConfig } from '../src/features/studio/model';
import { offlineRenderer as photopeaRenderer, isPhotopeaMessage } from '../src/features/studio/renderer';
import { templateRepository } from '../src/features/templates/repository';
import { sampleTemplates } from '../src/features/templates/sampleData';
const notice=vi.fn(),dirty=vi.fn(),back=vi.fn();
beforeEach(async()=>{await templateRepository.list();for(const t of sampleTemplates)await templateRepository.add(t);notice.mockReset();dirty.mockReset();back.mockReset()});
async function setup(id='sample-3') {const user=userEvent.setup({applyAccept:false});const mounted=render(<TemplateStudio renderer={photopeaRenderer} templateId={id} onBack={back} onNotice={notice} onDirtyChange={dirty}/>);await screen.findByRole('heading',{name:id==='sample-3'?'A space to create':'Uploaded PSD'});return {user,...mounted}}
describe('Template Studio workflow',()=>{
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
 it('opens the studio before loading a large template file',async()=>{
  await templateRepository.add({...sampleTemplates[0],id:'uploaded',name:'Uploaded PSD',fileSize:160*1024*1024,sample:false,scene:null,smartObjectCount:null,detection:'pending'},new Blob(['source']));
  const getFile=vi.spyOn(templateRepository,'getFile').mockImplementation(()=>new Promise(()=>{}));
  const list=vi.spyOn(templateRepository,'list');
  await setup('uploaded');
  expect(screen.getByText('Layers not detected')).toBeTruthy();expect(getFile).not.toHaveBeenCalled();expect(list).not.toHaveBeenCalled();
  getFile.mockRestore();list.mockRestore();
 });
 it('validates artwork and exposes zoom, visibility and output controls',async()=>{
  const {user}=await setup();await user.upload(screen.getByLabelText('Upload sample artwork'),new File(['abc'],'bad.txt',{type:'text/plain'}));expect(await screen.findByText('Choose a PNG, JPEG, or WebP image.')).toBeTruthy();
  await user.click(screen.getByRole('button',{name:'Zoom in'}));expect(screen.getByText('125%')).toBeTruthy();await user.click(screen.getByRole('button',{name:'Fit preview'}));expect(within(screen.getByRole('region',{name:'Mockup preview'})).getByText('100%')).toBeTruthy();
  await user.click(screen.getByLabelText('Hide Your artwork 01'));expect(screen.getByLabelText('Show Your artwork 01')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Output width'),{target:{value:'2000'}});expect((screen.getByLabelText('Output height') as HTMLInputElement).value).toBe('1500');
  await user.selectOptions(screen.getByLabelText('Output format'),'JPEG');expect((screen.getByLabelText('Output quality') as HTMLInputElement).disabled).toBe(false);
 });
});
describe('Configuration and rendering boundaries',()=>{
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
