import {it,expect,vi} from 'vitest'
import {render,screen,fireEvent} from '@testing-library/react'
import Bulk from '../src/features/bulk/Bulk'
import {runBatch} from '../src/features/bulk/runner'
import {planBatch} from '../src/features/bulk/model'
import {sampleTemplates} from '../src/features/templates/sampleData'
import {defaultExport} from '../src/features/generator/model'
import type {Artwork} from '../src/features/artworks/types'
it('excludes incompatible and duplicated pairs and discards cancelled work',async()=>{
 const a={id:'id',width:3000,height:2000} as Artwork
 const jobs=planBatch([a,a],sampleTemplates.slice(0,2),[],defaultExport,[])
 expect(jobs).toHaveLength(1)
 const controller=new AbortController(),save=vi.fn()
 const run=runBatch(jobs,{controller,pause:false},()=>new Promise(()=>{}),save,()=>{})
 controller.abort()
 expect((await run).jobs[0].status).toBe('cancelled')
 expect(save).not.toHaveBeenCalled()
})
it('allows manual assignments and blocks offline renders',async()=>{
 URL.createObjectURL=()=> 'blob:sample';URL.revokeObjectURL=vi.fn()
 render(<Bulk/>)
 const input=(await screen.findAllByRole('checkbox'))[0] as HTMLInputElement
 fireEvent.click(input)
 expect(input.checked).toBe(false)
 fireEvent.click(screen.getByText('Auto-match'))
 expect(input.checked).toBe(true)
 fireEvent.click(screen.getAllByText('Start Bulk Generation')[0])
 expect(screen.getByRole('alert').textContent).toContain('No rendering jobs started')
})
