import {it,expect,vi} from 'vitest'
import {render,screen,fireEvent,waitFor,within} from '@testing-library/react'
import {webcrypto} from 'node:crypto'
import {generatorRepository as repo} from '../src/features/generator/repository'
import {artworkRepository} from '../src/features/artworks/repository'
import {sampleTemplates} from '../src/features/templates/sampleData'
import {generatorConfig,type GeneratedMockup} from '../src/features/generator/model'
import Generated from '../src/features/generated/Generated'
import {findCopies} from '../src/features/generated/library'

it('compares bytes even for renamed files with equal sized alternatives',async()=>{
 Object.defineProperty(crypto,'subtle',{value:webcrypto.subtle,configurable:true})
 const files=['same','else','same'].map((s,i)=>({id:String(i),blob:new Blob([s])} as GeneratedMockup))
 const result=await findCopies(files)
 expect([...result.matches]).toEqual(['0','2'])
 expect(result.extra).toBe(4)
})
it('reviews saved output, preserves references, and blocks disconnected publication',async()=>{
 URL.createObjectURL=()=> 'blob:file';URL.revokeObjectURL=vi.fn()
 const t=sampleTemplates[0],a=(await artworkRepository.list()).artworks[0]
 const files=['first','second'].map(id=>({id,warnings:[],filename:id+'.png',artworkId:a.id,artworkName:a.name,artworkHash:a.hash,templateId:t.id,templateRevision:t.updatedAt,templateName:t.name,config:generatorConfig(t),product:{name:'Print',productId:'42',storeDomain:'store',sku:'x'},blob:new Blob([id]),createdAt:id==='first'?'2026-12-02T00:00:00Z':'2026-12-01T00:00:00Z',format:'PNG',width:900,height:700} as GeneratedMockup))
 await repo.saveOutputs(files,null)
 render(<Generated search="" notice={()=>{}} dirty={()=>{}}/>)
 fireEvent.click(await screen.findByText('first.png'))
 const dialog=screen.getByRole('dialog')
 fireEvent.click(within(dialog).getByLabelText('Next'))
 expect(within(dialog).getByText('second.png')).toBeTruthy()
 fireEvent.click(within(dialog).getByText('Approve'))
 await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
 await screen.findByText(/^Approved ·/,{selector:'small'})
 fireEvent.click(screen.getByLabelText('Select second.png'))
 fireEvent.click(screen.getByText('Publish to Shopify'))
 expect(within(dialog).getByText('Publish to Shopify',{selector:'button'}).hasAttribute('disabled')).toBe(true)
 fireEvent.click(within(dialog).getByLabelText('Close'))
 fireEvent.click(screen.getByText('Regenerate'))
 await screen.findAllByText(a.name)
 const saved=(await repo.load()).outputs.find(x=>x.id==='second')
 expect(saved?.review).toBe('Approved')
 expect(saved?.sync).toBeUndefined()
 expect(saved?.templateId).toBe(t.id)
})
