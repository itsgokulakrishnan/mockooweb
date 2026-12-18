import {it,expect,vi,beforeEach} from 'vitest'
import {render,screen,fireEvent,waitFor} from '@testing-library/react'
import App from '../src/App'
import {progress,storageKey} from '../src/features/onboarding/progress'
import {read} from '../src/features/settings/preferences'
beforeEach(()=>{
 localStorage.clear()
 history.replaceState(null,'','/')
 URL.createObjectURL=()=> 'blob:image'
 URL.revokeObjectURL=vi.fn()
})
function click(text:string){fireEvent.click(screen.getByText(text))}
it('can skip immediately, resume from the dashboard, and retain progress after a reload',async()=>{
 const view=render(<App/>)
 click('Skip onboarding')
 fireEvent.click(await screen.findByText('Resume setup'))
 await screen.findByText('Name your workspace')
 fireEvent.change(screen.getByLabelText('Workspace name'),{target:{value:'Lakeside Studio'}})
 click('Continue')
 expect(read().name).toBe('Lakeside Studio')
 click('Wall Art')
 click('Continue')
 view.unmount()
 render(<App/>)
 await screen.findByText('Choose your first template')
 click('Back')
 expect(screen.getByText('Wall Art').closest('button')?.getAttribute('aria-pressed')).toBe('true')
 expect(progress('account:another').step).toBe(0)
})
it('carries a sample scene and artwork through the real editors and finishes without a render',async()=>{
 localStorage.setItem(storageKey('local'),JSON.stringify({...progress('local'),step:2}))
 render(<App/>)
 fireEvent.click(await screen.findByText('Soft light living room'))
 click('Continue')
 fireEvent.click(await screen.findByLabelText('Replace Your artwork 01'))
 click('Save Template')
 await waitFor(()=>expect(progress('local').configured).toBe(true))
 click('Continue')
 fireEvent.click(await screen.findByText('Botanical study No. 01'))
 click('Continue')
 await screen.findByAltText('Sample artwork placement')
 expect(progress('local').art).toBe('art-sample-1')
 click('Continue')
 click('Skip step')
 click('Enter dashboard')
 await waitFor(()=>expect(location.hash).toBe('#/dashboard'))
 expect(progress('local').status).toBe('complete')
 expect(screen.queryByText('Resume setup')).toBeNull()
})
