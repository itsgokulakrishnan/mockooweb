import {it,expect,vi,beforeEach} from 'vitest'
import {webcrypto} from 'node:crypto'
import {render,screen,fireEvent,within} from '@testing-library/react'
import {blank,productRows,uploadKeys} from '../src/features/products/catalog'
import {artworkRepository as ar} from '../src/features/artworks/repository'
import Products from '../src/features/products/Products'

beforeEach(()=>{
 localStorage.clear();sessionStorage.clear()
 URL.createObjectURL=()=> 'blob:product';URL.revokeObjectURL=vi.fn()
})
it('isolates stores and honors manual selection over automatic source identification',async()=>{
 const a=(await ar.list()).artworks.find(a=>a.product)!
 const shop=a.product!.storeDomain
 const b={...a,id:'larger',width:a.width*2}
 const assets=[a,b,{...a,id:'other',product:{...a.product!,storeDomain:'another'}}]
 const [row]=productRows(shop,assets,blank)
 expect(row.gallery).toHaveLength(2)
 expect(row.source).toBe(b)
 expect(productRows(shop,assets,{...blank,rules:{[row.id]:{source:a.id}}})[0].source).toBe(a)
})
it('rejects duplicate upload bytes within a product',async()=>{
 Object.defineProperty(crypto,'subtle',{value:webcrypto.subtle,configurable:true})
 const file=new Blob(['image'])
 await expect(uploadKeys([file,file],'store','one')).rejects.toThrow('Duplicate')
 expect(await uploadKeys([file],'store','one')).not.toEqual(await uploadKeys([file],'store','two'))
})
it('blocks offline sync and carries assignments into a scoped batch',async()=>{
 render(<Products id="" dirty={()=>{}} search=""/>)
 fireEvent.click(await screen.findByText('Sync now'))
 expect(screen.getByRole('alert').textContent).toContain('No products')
 fireEvent.click(screen.getByLabelText('Select all matching products'))
 fireEvent.click(screen.getByText('Assign templates'))
 const dialog=within(screen.getByRole('dialog'))
 for(const input of dialog.getAllByRole('checkbox'))fireEvent.click(input)
 fireEvent.click(dialog.getByText('Save assignments'))
 expect(Object.keys(Object.values<any>(JSON.parse(localStorage.getItem('mockoo.catalog.v1')!))[0].rules)).toHaveLength(4)
 fireEvent.click(screen.getByText('Bulk generate'))
 await screen.findByText('Generation matrix')
})
it('shows store errors and retries only the connected domain',async()=>{
 const sync=vi.fn().mockRejectedValueOnce(Error('Store unavailable')).mockResolvedValueOnce({products:[],syncedAt:'2026-12-01T00:00:00Z'})
 render(<Products id="" dirty={()=>{}} search="" connector={{stores:async()=>['real.shop'],sync}}/>)
 fireEvent.click(await screen.findByText('Sync now'))
 await screen.findByText('Error: Store unavailable')
 fireEvent.click(screen.getByText('Retry sync'))
 await screen.findByText('Sync now')
 expect(sync.mock.calls.map(c=>c[0])).toEqual(['real.shop','real.shop'])
})
it('routes automatic sync through authenticated store notifications only',async()=>{
 const sync=vi.fn().mockResolvedValue({products:[{productId:'42',storeDomain:'real.shop',name:'Imported print',sku:'sku',status:'Active'}],syncedAt:'2026-12-01T00:00:00Z'})
 let receive:(event:any)=>void=()=>{}
 render(<Products id="" dirty={()=>{}} search="" connector={{stores:async()=>['real.shop'],sync,subscribe:(_,fn)=>{receive=fn;return ()=>{}}}}/>)
 fireEvent.click(await screen.findByLabelText('Automatic sync'))
 const {act}=await import('@testing-library/react')
 await act(async()=>{receive({shopDomain:'other',productId:'42'});receive({shopDomain:'real.shop',productId:'42'})})
 await screen.findByText('Imported print')
 expect(sync).toHaveBeenCalledTimes(1)
})
