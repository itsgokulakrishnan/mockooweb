import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TemplatesLibrary from '../src/features/templates/TemplatesLibrary';
import { templateRepository } from '../src/features/templates/repository';
import { sampleTemplates } from '../src/features/templates/sampleData';
const notice=vi.fn();
beforeEach(async()=>{
 const existing=await templateRepository.list();await templateRepository.remove(existing.map(t=>t.id));
 for(const t of sampleTemplates)await templateRepository.add(t);
 notice.mockReset();
});
async function setup() {
 const user=userEvent.setup({applyAccept:false});
 render(<TemplatesLibrary workspaceSearch="" onNotice={notice} onClearWorkspaceSearch={()=>{}}/>);
 await screen.findByRole('button',{name:'Preview Soft light living room'});
 return user;
}
describe('Templates Library',()=>{
 it('combines category, orientation, search and empty states',async()=>{
  const user=await setup();
  expect(screen.getAllByRole('article')).toHaveLength(9);
  await user.selectOptions(screen.getByLabelText('Filter by category'),'Living Room');
  expect(screen.getAllByRole('article')).toHaveLength(2);
  await user.selectOptions(screen.getByLabelText('Filter by orientation'),'Portrait');
  expect(screen.getByText('No templates found')).toBeTruthy();
  await user.click(screen.getAllByRole('button',{name:'Clear filters',exact:true})[0]);
  await user.type(screen.getByLabelText('Search templates'),'quiet');
  expect(screen.getAllByRole('article')).toHaveLength(1);
  await user.click(screen.getByLabelText('List view'));
  expect(screen.getByRole('table')).toBeTruthy();
  expect(screen.getByText('The quiet corner')).toBeTruthy();
 });
 it('sorts by name and filters by status',async()=>{
  const user=await setup();await user.selectOptions(screen.getByLabelText('Sort templates'),'Name A–Z');
  expect(within(screen.getAllByRole('article')[0]).getByText('A space to create')).toBeTruthy();
  await user.click(screen.getByRole('button',{name:/Needs configuration/}));
  expect(screen.getAllByRole('article')).toHaveLength(2);
  await user.click(screen.getByRole('button',{name:/Failed 1/}));
  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(screen.getByText('Detection failed')).toBeTruthy();
 });
 it('previews metadata and routes Configure to Template Studio',async()=>{
  const user=await setup();await user.click(screen.getByRole('button',{name:'Preview Soft light living room'}));
  const dialog=screen.getByRole('dialog');expect(within(dialog).getByText('4,500 × 3,000 px')).toBeTruthy();
  await user.click(within(dialog).getByRole('button',{name:'Configure template'}));
  expect(window.location.hash).toBe('#/templates/sample-1');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect((await templateRepository.list()).find(t=>t.id==='sample-1')?.status).toBe('Ready');
 });
 it('renames and duplicates with persistent records',async()=>{
  const user=await setup();await user.click(screen.getByLabelText('Actions for Soft light living room'));await user.click(screen.getByRole('button',{name:'Rename',exact:true}));
  await user.clear(screen.getByLabelText('Template name'));await user.type(screen.getByLabelText('Template name'),'Spring campaign');await user.click(screen.getByRole('button',{name:'Save name'}));
  await screen.findByRole('button',{name:'Preview Spring campaign'});
  expect((await templateRepository.list()).find(t=>t.id==='sample-1')?.name).toBe('Spring campaign');
  await user.click(screen.getByLabelText('Actions for Spring campaign'));await user.click(screen.getByRole('button',{name:'Duplicate',exact:true}));
  await screen.findByRole('button',{name:'Preview Spring campaign (copy)'});
  expect((await templateRepository.list()).length).toBe(10);
 });
 it('bulk moves and deletes selected records, preserving unselected ones',async()=>{
  const user=await setup();await user.selectOptions(screen.getByLabelText('Filter by category'),'Living Room');await user.click(screen.getByLabelText('Select all visible templates'));await user.click(screen.getByRole('button',{name:'Move category'}));
  await user.selectOptions(screen.getByLabelText('Category',{exact:true}),'Office');await user.click(screen.getByRole('button',{name:'Move templates'}));await screen.findByText('No templates found');
  expect((await templateRepository.list()).filter(t=>t.category==='Office')).toHaveLength(3);
  await user.click(screen.getAllByRole('button',{name:'Clear filters',exact:true})[0]);
  await user.click(screen.getByLabelText('Select Soft light living room'));await user.click(screen.getByRole('button',{name:'Delete',exact:true}));await user.click(screen.getByRole('button',{name:'Delete templates',exact:true}));
  await waitFor(()=>expect(screen.queryByRole('button',{name:'Preview Soft light living room'})).toBeNull());
  expect(await templateRepository.list()).toHaveLength(8);
 });
 it('rejects invalid uploads and stores valid PSD originals with pending configuration',async()=>{
  const user=await setup();const bytes=new ArrayBuffer(42),dv=new DataView(bytes);dv.setUint32(0,0x38425053);dv.setUint16(4,1);dv.setUint16(12,3);dv.setUint32(14,3000);dv.setUint32(18,4000);dv.setUint16(22,8);dv.setUint16(24,3);
  await user.upload(screen.getByLabelText('Upload PSD or PSDT files'),[new File(['not PSD'],'photo.jpg'),new File([bytes],'Campaign.psdt')]);
  await screen.findByText('Only Photoshop (.psd or .psdt) files are supported.');await screen.findByRole('button',{name:'Preview Campaign'});
  const saved=(await templateRepository.list()).find(t=>t.name==='Campaign');expect(saved).toMatchObject({fileName:'Campaign.psdt',width:4000,height:3000,status:'Configuration Required',detection:'pending',smartObjectCount:null,sample:false});
  const create=vi.fn(()=> 'blob:test');Object.defineProperty(URL,'createObjectURL',{configurable:true,value:create});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:vi.fn()});const click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
  await templateRepository.download(saved!.id);expect(create).toHaveBeenCalled();expect(create.mock.calls[0][0].size).toBe(42);expect(click).toHaveBeenCalled();click.mockRestore();
 });
 it('does not reseed an intentionally empty library',async()=>{
  const all=await templateRepository.list();await templateRepository.remove(all.map(t=>t.id));expect(await templateRepository.list()).toEqual([]);
  render(<TemplatesLibrary workspaceSearch="" onNotice={notice} onClearWorkspaceSearch={()=>{}}/>);expect(await screen.findByText('Your next great mockup starts here')).toBeTruthy();
 });
});
