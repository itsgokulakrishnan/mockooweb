import {it,expect,vi,beforeEach} from 'vitest'
import {render,screen,fireEvent,waitFor} from '@testing-library/react'
import Access from '../src/features/auth/Access'
import {type Auth,unavailable} from '../src/features/auth/service'

beforeEach(()=>history.replaceState(null,'','#/sign-in'))
function show(api:Auth){
 render(<Access api={api}>Protected workspace</Access>)
}
const fill=(label:string,value:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value}})
const submit=()=>fireEvent.click(screen.getByRole('button',{name:'Sign in'}))
it('does not send credentials or claim Google authorization offline',()=>{
 const api={enabled:false,session:vi.fn(),submit:vi.fn()}
 show(api)
 fill('Email address','invalid');submit()
 expect(screen.getByRole('alert').textContent).toContain('valid email')
 fill('Email address','me@example.com');fill('Password','secret')
 fireEvent.click(screen.getByLabelText('Show password'))
 expect(screen.getByLabelText('Password').getAttribute('type')).toBe('text')
 submit()
 fireEvent.click(screen.getByText('Continue with Google'))
 expect(screen.getByRole('alert').textContent).toBe(unavailable)
 expect(api.submit).not.toHaveBeenCalled()
})
it('never unlocks a private route with an unconfirmed sign-in response',async()=>{
 const api={enabled:true,session:vi.fn(async()=>null),submit:vi.fn(async()=>{})}
 show(api)
 fill('Email address','me@example.com');fill('Password','password')
 fireEvent.click(screen.getByLabelText('Remember me'));submit()
 await screen.findByText(/No session was confirmed/)
 expect(api.submit).toHaveBeenCalledWith('sign-in',expect.objectContaining({remember:true}),expect.anything())
 expect(screen.queryByText('Protected workspace')).toBeNull()
})
it('requires a verified server session for a protected deep link',async()=>{
 history.replaceState(null,'','#/projects')
 const api={enabled:true,session:vi.fn(async()=>({email:'me@example.com',id:'123',verified:true})),submit:vi.fn()}
 show(api)
 expect(screen.queryByText('Protected workspace')).toBeNull()
 await screen.findByText('Protected workspace')
})
it('scrubs reset tokens and checks confirmation before submission',async()=>{
 history.replaceState(null,'','#/reset-password?token=one-use')
 const api={enabled:true,session:vi.fn(),submit:vi.fn()}
 show(api)
 expect(location.hash).toBe('#/reset-password')
 fill('New password','a long password')
 fill('Confirm password','different')
 fireEvent.click(screen.getByText('Reset password'))
 expect(api.submit).not.toHaveBeenCalled()
 fill('Confirm password','a long password')
 fireEvent.click(screen.getByText('Reset password'))
 await waitFor(()=>expect(api.submit).toHaveBeenCalledWith('reset-password',{password:'a long password',token:'one-use'},expect.anything()))
})
it('redirects signed-out users to the sign-in form without mounting private content',async()=>{
 history.replaceState(null,'','#/generated')
 show({enabled:true,session:vi.fn(async()=>null),submit:vi.fn()})
 await screen.findByText('Welcome back')
 expect(screen.queryByText('Protected workspace')).toBeNull()
})
