import {render,screen,fireEvent,within,waitFor} from '@testing-library/react'
import {it,expect,vi} from 'vitest'
import Integrations from '../src/features/integrations/Integrations'
import {mergeDriveArtworks,selectedDriveArtworks,selectedDriveFolder} from '../src/features/integrations/DriveFolderDialog'
import type {Account,Service} from '../src/features/integrations/service'

it('explains when Google Picker closes without returning a folder',()=>{
 const actions={LOADED:'loaded',PICKED:'picked',CANCEL:'cancel'}
 expect(selectedDriveFolder({action:'loaded'},actions)).toBeNull()
 expect(()=>selectedDriveFolder({action:'cancel'},actions)).toThrow(/action: cancel/)
 expect(()=>selectedDriveFolder({action:'picked',docs:[{id:'image',name:'art.png',mimeType:'image/png'}]},actions)).toThrow(/selected item types: image\/png/)
 expect(selectedDriveFolder({action:'picked',docs:[{id:'folder',name:'Artworks',mimeType:'application/vnd.google-apps.folder'}]},actions)).toEqual({id:'folder',name:'Artworks'})
})

it('keeps only supported files selected directly in Google Picker',()=>{
 const folder={id:'folder',name:'Floral'}
 expect(selectedDriveArtworks([
  {id:'jpg',name:'rose.jpg',mimeType:'image/jpeg',sizeBytes:'1024'},
  {id:'webp',name:'leaf.webp',mimeType:'application/octet-stream'},
  {id:'pdf',name:'notes.pdf',mimeType:'application/pdf'}
 ],folder)).toEqual([
  {id:'jpg',name:'rose.jpg',mimeType:'image/jpeg',size:1024,modifiedTime:'',path:'Floral',format:'JPEG'},
  {id:'webp',name:'leaf.webp',mimeType:'application/octet-stream',size:0,modifiedTime:'',path:'Floral',format:'WebP'}
 ])
})

it('accumulates separately selected Drive artworks without duplicates',()=>{
 const folder={id:'folder',name:'Floral'}
 const [first,second]=selectedDriveArtworks([
  {id:'first',name:'rose.jpg',mimeType:'image/jpeg'},
  {id:'second',name:'leaf.png',mimeType:'image/png'}
 ],folder)
 expect(mergeDriveArtworks([first],[second,first])).toEqual([first,second])
})

it('keeps local preferences separate from verified stores and planned integrations',async()=>{
 localStorage.clear()
 render(<Integrations/>)
 await screen.findByText('Planned integrations')
 const card=screen.getByText('Shopify').closest('article')!
 fireEvent.click(within(card).getByText('Connect'))
 const modal=within(screen.getByRole('dialog'))
 expect(modal.getByText('Connect store').hasAttribute('disabled')).toBe(true)
 fireEvent.change(modal.getByPlaceholderText('studio.myshopify.com'),{target:{value:'a.myshopify.com'}})
 fireEvent.click(modal.getByLabelText('Sync new products'))
 fireEvent.click(modal.getByText('Save preferences'))
 await modal.findByText(/No account was connected/)
 fireEvent.change(modal.getByPlaceholderText('studio.myshopify.com'),{target:{value:'b.myshopify.com'}})
 expect((modal.getByLabelText('Sync new products') as HTMLInputElement).checked).toBe(false)
 expect(within(card).getByText('Setup required')).toBeTruthy()
 expect(screen.queryByText('Connected')).toBeNull()
})

it('checks and disconnects only the selected account after confirmation',async()=>{
 let accounts:Account[]=['a','b'].map(id=>({id,label:id+'.myshopify.com',status:'connected',settings:{}}))
 const api:Service={inspect:async p=>({enabled:true,accounts:p.id==='shopify'?accounts:[]}),
 execute:vi.fn(async(_,req)=>{
 if(req.action==='disconnect')accounts=accounts.filter(a=>a.id!==req.accountId)
 return {verified:true}
 })}
 render(<Integrations api={api}/>)
 fireEvent.click(await screen.findByText('b.myshopify.com'))
 fireEvent.click(screen.getByText('Test connection'))
 await screen.findByText('Connection verified.')
 fireEvent.click(screen.getByText('Disconnect'))
 expect(api.execute).toHaveBeenCalledTimes(1)
 fireEvent.click(screen.getByText('Confirm disconnect'))
 await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
 expect(accounts.map(a=>a.id)).toEqual(['a'])
 expect(screen.getByText('a.myshopify.com')).toBeTruthy()
})

it('does not retain a connected badge after a failed verification',async()=>{
 const api:Service={inspect:async p=>({enabled:true,accounts:p.id==='drive'?[{id:'a',label:'My drive',status:'connected',settings:{}}]:[]}),execute:async()=>({verified:false})}
 render(<Integrations api={api}/>)
 fireEvent.click(await screen.findByText('My drive'))
 fireEvent.click(screen.getByText('Test connection'))
 await screen.findByText('Status unavailable')
 expect(screen.queryByText('Connected')).toBeNull()
})

it('shows Drive as setup-required rather than planned when its backend is disabled',async()=>{
 const api:Service={inspect:async()=>({enabled:false,accounts:[]}),execute:async()=>({})}
 render(<Integrations api={api}/>)
 const card=await screen.findByText('Google Drive').then(node=>node.closest('article')!)
 expect(within(card).getByText('Setup required')).toBeTruthy()
 fireEvent.click(within(card).getByText('Connect'))
 expect(within(screen.getByRole('dialog')).getByText(/Google Drive is implemented, but this deployment needs its API database/)).toBeTruthy()
 expect(within(screen.getByRole('dialog')).getByRole('button',{name:'Connect'}).hasAttribute('disabled')).toBe(true)
})
