import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { webcrypto } from 'node:crypto';
import ArtworkLibrary from '../src/features/artworks/ArtworkLibrary';
import { artworkRepository, DuplicateArtworkError } from '../src/features/artworks/repository';
import { sampleArtworks, starterGroups } from '../src/features/artworks/samples';
import { compatibleTemplates } from '../src/features/artworks/matching';
import { imageFormat, readResolution, validateArtworkFile, validatePixelDimensions } from '../src/features/artworks/import';
import { sampleTemplates } from '../src/features/templates/sampleData';
import { templateRepository } from '../src/features/templates/repository';
import { shopifyArtworkConnector } from '../src/features/artworks/shopify';
import App from '../src/App';
const notice=vi.fn();
const pngBytes=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jG1kAAAAASUVORK5CYII='),c=>c.charCodeAt(0));
beforeAll(()=>{
 Object.defineProperty(URL,'createObjectURL',{configurable:true,value:vi.fn(()=>`blob:test-${Math.random()}`)});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:vi.fn()});
 Object.defineProperty(crypto,'subtle',{configurable:true,value:webcrypto.subtle});
 // jsdom cannot decode or rasterize images; only these browser primitives are stubbed.
 vi.stubGlobal('createImageBitmap',vi.fn(async()=>({width:2400,height:3200,close:vi.fn()})));
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>({drawImage:vi.fn()}) as unknown as CanvasRenderingContext2D);
 vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(function(callback){callback(new Blob(['preview-only'],{type:'image/webp'}))});
});
beforeEach(async()=>{
 const existing=await artworkRepository.list();await artworkRepository.remove(existing.artworks.map(a=>a.id));for(const g of existing.groups)await artworkRepository.removeGroup(g.id);for(const g of starterGroups)await artworkRepository.saveGroup(g);for(const sample of sampleArtworks())await artworkRepository.put(sample);
 await templateRepository.list();for(const t of sampleTemplates)await templateRepository.add(t);
 notice.mockReset();window.history.replaceState({},'', '/');
});
async function setup(){const user=userEvent.setup({applyAccept:false});render(<ArtworkLibrary workspaceSearch="" onNotice={notice} onClearWorkspaceSearch={()=>{}}/>);await screen.findByRole('button',{name:'Preview Botanical study No. 01'});return user}
describe('Artwork Library',()=>{
 it('combines source, orientation, collection, ratio, and SKU search in both views',async()=>{
  const user=await setup();expect(screen.getAllByRole('article')).toHaveLength(9);
  await user.click(screen.getByRole('button',{name:/From Shopify/}));expect(screen.getAllByRole('article')).toHaveLength(4);
  await user.selectOptions(screen.getByLabelText('Artwork orientation'),'Portrait');expect(screen.getAllByRole('article')).toHaveLength(2);
  await user.selectOptions(screen.getByLabelText('Artwork collection'),'botanical');expect(screen.getAllByRole('article')).toHaveLength(1);
  await user.selectOptions(screen.getByLabelText('Artwork aspect ratio'),'1:1');expect(screen.getByText('No artworks found')).toBeTruthy();
  await user.click(screen.getByRole('button',{name:'Reset all filters'}));await user.type(screen.getByLabelText('Search artworks'),'SE-ART-003');expect(screen.getAllByRole('article')).toHaveLength(1);
  await user.click(screen.getByLabelText('Artwork list view'));expect(screen.getByRole('table')).toBeTruthy();expect(screen.getByText('SE-ART-003')).toBeTruthy();
 });
 it('shows original metadata and clearly labeled sample Shopify products',async()=>{
  const user=await setup();await user.click(screen.getByRole('button',{name:'Preview The shape of sunlight'}));const dialog=screen.getByRole('dialog');expect(within(dialog).getByText('3,000 × 4,000 px')).toBeTruthy();expect(within(dialog).getByText('SE-ART-002')).toBeTruthy();expect(within(dialog).getByText('8421097002')).toBeTruthy();expect(within(dialog).getByText(/Sample product data/)).toBeTruthy();expect(within(dialog).getByText('Compatible template suggestions')).toBeTruthy();
 });
 it('creates organization, bulk moves originals, and deletes organization without deleting files',async()=>{
  const user=await setup();await user.click(screen.getByLabelText('Create folder'));await user.type(screen.getByLabelText('Folder name'),'New arrivals');await user.click(screen.getByRole('button',{name:'Save folder'}));await screen.findByLabelText('Manage New arrivals');
  await user.click(screen.getByLabelText('Select Botanical study No. 01'));await user.click(screen.getByLabelText('Select The shape of sunlight'));await user.click(screen.getByRole('button',{name:'Move',exact:true}));const group=(await artworkRepository.list()).groups.find(g=>g.name==='New arrivals')!;
  await user.selectOptions(screen.getByLabelText('Folder',{exact:true}),group.id);await user.click(screen.getByLabelText('Coastal living'));await user.click(screen.getByRole('button',{name:'Save organization'}));await waitFor(()=>expect(notice).toHaveBeenCalledWith('Artwork organization updated.'));
  const moved=(await artworkRepository.list()).artworks.filter(a=>a.folderId===group.id);expect(moved).toHaveLength(2);expect(moved[0].collectionIds).toEqual(['coastal']);
  await user.click(screen.getByLabelText('Manage New arrivals'));await user.click(screen.getByRole('button',{name:'Delete folder'}));await user.click(screen.getByRole('button',{name:'Delete organization'}));await waitFor(()=>expect(screen.queryByLabelText('Manage New arrivals')).toBeNull());
  const remaining=(await artworkRepository.list()).artworks;expect(remaining).toHaveLength(9);expect(remaining.find(a=>a.id==='art-sample-1')?.folderId).toBeNull();expect((await artworkRepository.original('art-sample-1')).size).toBeGreaterThan(0);
 });
 it('uploads exact originals, generates separate previews, and skips duplicate content',async()=>{
  const user=await setup();await user.upload(screen.getByLabelText('Upload original artworks'),[new File([pngBytes],'meadow.png',{type:'image/png'}),new File([pngBytes],'same-art-different-name.png',{type:'image/png'})]);
  await screen.findByRole('button',{name:'Preview meadow'});await screen.findByText('Duplicate skipped');const saved=(await artworkRepository.list()).artworks.find(a=>a.name==='meadow')!;expect((await artworkRepository.list()).artworks).toHaveLength(10);
  expect(new Uint8Array(await (await artworkRepository.original(saved.id)).arrayBuffer())).toEqual(pngBytes);expect(await (await artworkRepository.preview(saved.id)).text()).toBe('preview-only');expect(saved).toMatchObject({width:2400,height:3200,format:'PNG',source:'manual',sample:false});
  await user.upload(screen.getByLabelText('Upload original artworks'),new File(['invalid'],'not-an-image.txt'));expect(await screen.findByText('Use a PNG, JPEG or WebP image.')).toBeTruthy();
 });
 it('handles dropped uploads and preserves linked product metadata on replacement',async()=>{
  const user=await setup();await user.click(screen.getByLabelText('Actions for The shape of sunlight'));await user.click(screen.getByRole('button',{name:'Replace original'}));await user.upload(screen.getByLabelText('Replacement artwork'),new File([pngBytes],'new-original.png',{type:'image/png'}));await user.click(screen.getByRole('button',{name:'Replace original'}));
  await waitFor(async()=>expect((await artworkRepository.list()).artworks.find(a=>a.id==='art-sample-2')?.fileName).toBe('new-original.png'));
  const replaced=(await artworkRepository.list()).artworks.find(a=>a.id==='art-sample-2')!;expect(replaced).toMatchObject({name:'The shape of sunlight',source:'shopify',localOverride:true,sample:false,product:{sku:'SE-ART-002'}});
  fireEvent.drop(screen.getByRole('region',{name:'Artwork upload drop zone'}),{dataTransfer:{files:[new File([pngBytes],'dropped.png',{type:'image/png'})]}});expect(await screen.findByText('Duplicate skipped')).toBeTruthy();
 });
 it('renames and downloads original bytes without altering the filename',async()=>{
  const user=await setup();await user.click(screen.getByLabelText('Actions for Wild olive'));await user.click(screen.getByRole('button',{name:'Rename',exact:true}));await user.clear(screen.getByLabelText('Artwork name'));await user.type(screen.getByLabelText('Artwork name'),'Olive edition');await user.click(screen.getByRole('button',{name:'Save name'}));await screen.findByRole('button',{name:'Preview Olive edition'});
  const saved=(await artworkRepository.list()).artworks.find(a=>a.id==='art-sample-5')!;expect(saved.fileName).toBe('wild-olive.svg');const click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});await artworkRepository.download(saved);expect(click).toHaveBeenCalled();click.mockRestore();
 });
 it('prepares a bulk generation draft without claiming a render',async()=>{
  const user=await setup();await user.click(screen.getByLabelText('Select Botanical study No. 01'));await user.click(screen.getByLabelText('Select The shape of sunlight'));await user.click(screen.getByRole('button',{name:'Generate Mockups'}));expect(screen.getByText(/no mockups will be rendered/)).toBeTruthy();await user.selectOptions(screen.getByLabelText('Generation template'),'sample-2');await user.click(screen.getByRole('button',{name:'Save generation draft'}));await waitFor(()=>expect(notice).toHaveBeenCalledWith('Generation draft saved to your workspace. No mockups have been rendered.'));
 });
 it('keeps Shopify disconnected while allowing local preference drafts',async()=>{
  const user=await setup();await user.click(screen.getByRole('button',{name:'Import from Shopify'}));await user.click(screen.getByRole('button',{name:'Import artworks',exact:true}));expect(await screen.findByText(/No products have been imported/)).toBeTruthy();expect(shopifyArtworkConnector.connected).toBe(false);await user.click(screen.getByLabelText('Sync new products when integration is connected'));await user.click(screen.getByRole('button',{name:'Save import preferences'}));await waitFor(()=>expect(notice).toHaveBeenCalledWith('Import preferences saved to your workspace. Shopify is not connected.'));expect(JSON.parse(localStorage.getItem('mockoo-artwork-import-preferences')!).syncNewProducts).toBe(true);
 });
 it('retains an intentionally empty library and shows a real empty state',async()=>{
  const all=await artworkRepository.list();await artworkRepository.remove(all.artworks.map(a=>a.id));expect((await artworkRepository.list()).artworks).toEqual([]);render(<ArtworkLibrary workspaceSearch="" onNotice={notice} onClearWorkspaceSearch={()=>{}}/>);expect(await screen.findByText('Make room for your originals')).toBeTruthy();
 });
 it('opens from the shared application sidebar',async()=>{
  window.history.replaceState({},'','/#/dashboard');const user=userEvent.setup();render(<App/>);await user.click(screen.getByRole('button',{name:'Artworks',exact:true}));expect(await screen.findByRole('heading',{name:/Artwork Library/})).toBeTruthy();expect(window.location.hash).toBe('#/artworks');
 });
});
describe('Asset validation and compatibility',()=>{
 it('rejects unsupported, oversized, and disguised originals',()=>{
  expect(()=>validateArtworkFile('art.pdf',40)).toThrow('PNG');expect(()=>validateArtworkFile('art.png',60*1024*1024)).toThrow('50 MB');expect(()=>imageFormat(new ArrayBuffer(40))).toThrow('contents');expect(imageFormat(pngBytes.buffer)).toBe('PNG');expect(()=>validatePixelDimensions(20000,20000)).toThrow('80 megapixels');
 });
 it('extracts embedded PNG print resolution without inventing defaults',()=>{
  const buffer=new ArrayBuffer(29),view=new DataView(buffer),bytes=new Uint8Array(buffer);view.setUint32(8,9);bytes.set([112,72,89,115],12);view.setUint32(16,11811);view.setUint32(20,11811);bytes[24]=1;expect(readResolution(buffer,'PNG')).toEqual({x:300,y:300});expect(readResolution(new ArrayBuffer(12),'JPEG')).toBeUndefined();
 });
 it('prefers smart-object dimensions and labels canvas estimates',()=>{
  const slot={id:'slot',layerPath:['Art'],name:'Art',width:2400,height:3200,replacementMode:'fit' as const};const template={...sampleTemplates[0],smartObjects:[slot]};const match=compatibleTemplates({width:2400,height:3200},[template])[0];expect(match).toMatchObject({confidence:'slot',kind:'exact',upscale:false});expect(compatibleTemplates({width:2400,height:3200},[sampleTemplates[1]])[0].confidence).toBe('canvas');expect(compatibleTemplates({width:10000,height:1000},[template])).toHaveLength(0);
 });
 it('does not overwrite an original when replacement is a duplicate',async()=>{
  const first=sampleArtworks()[0],second=sampleArtworks()[1];await expect(artworkRepository.put({...first,artwork:{...first.artwork,id:'another'}},second.artwork.id)).rejects.toBeInstanceOf(DuplicateArtworkError);expect(await (await artworkRepository.original(second.artwork.id)).text()).toBe(await second.original.text());
 });
});
