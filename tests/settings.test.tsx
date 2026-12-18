import {it,expect,vi,beforeEach} from 'vitest'
import {render,screen,fireEvent,waitFor} from '@testing-library/react'
import {useState} from 'react'
import Settings from '../src/features/settings/Settings'
import {defaults,read,placement} from '../src/features/settings/preferences'
import {artworkRepository as art} from '../src/features/artworks/repository'
import {runBatch} from '../src/features/bulk/runner'
import type {BulkJob} from '../src/features/bulk/model'
import type {GeneratedMockup} from '../src/features/generator/model'

beforeEach(()=>localStorage.clear())
const dirty=vi.fn()
function Page(){
 const [saved,set]=useState(defaults)
 return <Settings saved={saved} apply={set} account={false} dirty={dirty}/>
}
it('validates across sections, saves preferences and discards a staged section reset',async()=>{
 render(<Page/>)
 await screen.findByLabelText('Workspace name')
 fireEvent.change(screen.getByLabelText('Workspace name'),{target:{value:'Paper house'}})
 fireEvent.click(screen.getByText('Export Preferences'))
 fireEvent.change(screen.getByLabelText('Filename pattern'),{target:{value:'{invalid}'}})
 fireEvent.click(screen.getByText('Rendering Preferences'))
 fireEvent.click(screen.getByText('Save changes'))
 expect(screen.getByRole('alert').textContent).toContain('artwork')
 expect(read().name).toBe(defaults.name)
 fireEvent.click(screen.getByText('Reset section'))
 fireEvent.click(screen.getByText('Rendering Preferences'))
 fireEvent.change(screen.getByLabelText('Artwork fitting'),{target:{value:'Contain'}})
 fireEvent.click(screen.getByText('Save changes'))
 await waitFor(()=>expect(dirty).toHaveBeenLastCalledWith(false))
 expect(placement().fit).toBe('Contain')
 expect(read().name).toBe('Paper house')
 fireEvent.click(screen.getByText('Reset section'))
 fireEvent.click(screen.getByText('Discard'))
 expect((screen.getByLabelText('Artwork fitting') as HTMLSelectElement).value).toBe('Contain')
})
it('removes cached previews while retaining original image bytes',async()=>{
 const a=(await art.list()).artworks[0]
 const file=await art.put({artwork:{...a,id:'cache-test',hash:'cache-test',sample:false},original:new Blob(['original']),preview:new Blob(['tiny'],{type:'image/webp'})})
 expect(await art.previewCache()).toBeGreaterThanOrEqual(4)
 await art.previewCache(Infinity)
 expect(await (await art.original(file.id)).text()).toBe('original')
 expect(await (await art.preview(file.id)).text()).toBe('original')
})
it('bounds simultaneous jobs without processing one twice',async()=>{
 let active=0,peak=0
 const jobs=['a','b','c','d'].map(id=>({id,status:'pending'} as BulkJob))
 const saved:string[]=[]
 await runBatch(jobs,{pause:false,controller:new AbortController()},async job=>{
 active++;peak=Math.max(peak,active);await Promise.resolve();active--;return {id:job.id} as GeneratedMockup
 },async job=>{saved.push(job.id)},()=>{},2)
 expect(peak).toBe(2)
 expect(saved.sort()).toEqual(['a','b','c','d'])
})
