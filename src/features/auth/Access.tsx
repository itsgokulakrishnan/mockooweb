import {createContext,useEffect,useRef,useState,type ReactNode} from 'react'
import {ArrowLeft,ArrowRight,Eye,EyeOff,Layers,MailCheck,KeyRound} from 'lucide-react'
import {auth,routes,unavailable,type Auth,type Page,type Session} from './service'
import Showcase from './Showcase'
import './auth.css'
export const WorkspaceUser=createContext('local')
const copy={
 'sign-in':['Welcome back','Sign in to your Mockoo workspace.','Sign in'],
 'sign-up':['Create your account','Bring your artwork into the world.','Create account'],
 'forgot-password':['Forgot your password?','Enter your email to request a password reset link.','Send reset link'],
 'reset-password':['Choose a new password','Use at least 12 characters for your new password.','Reset password'],
 'verify-email':['Verify your email','Open the link in your inbox to confirm your email address.','Verify email']
}
function route(){
 const [path,query]=location.hash.slice(2).split('?')
 const page=routes.find(r=>r===path)
 return {page,token:page==='reset-password'||page==='verify-email'?new URLSearchParams(query).get('token')||'':''}
}
function Password({label,current=false,name='password'}:{label:string;current?:boolean;name?:string}){
 const [visible,toggle]=useState(false)
 return <div><label htmlFor={name}>{label}</label><div className="auth-secret"><input id={name} name={name} required autoComplete={current?'current-password':'new-password'} type={visible?'text':'password'} placeholder={current?'Enter your password':'At least 12 characters'}/><button type="button" aria-label={(visible?'Hide ':'Show ')+label.toLowerCase()} onClick={()=>toggle(!visible)}>{visible?<EyeOff size={17}/>:<Eye size={17}/>}</button></div></div>
}
function Form({api,page,token,authenticated,emailHint}:{api:Auth;page:Page;token:string;authenticated:(user:Session)=>void;emailHint:string}){
 const [error,fail]=useState(''),[message,note]=useState(''),[busy,wait]=useState(false),[done,finish]=useState(false)
 const pending=useRef<AbortController|null>(null)
 const login=page==='sign-in',signup=page==='sign-up',reset=page==='reset-password',verify=page==='verify-email'
 const [title,subtitle,button]=copy[page]
 useEffect(()=>{document.title=title+' · Mockoo';return ()=>pending.current?.abort()},[title])
 async function submit(data:FormData,google=false){
 if(pending.current)return
 fail('');note('')
 const email=String(data.get('email')||'').trim(),password=String(data.get('password')||''),remember=data.has('remember')
 const fields:Record<string,string|boolean>={}
 if(google)fields.remember=remember
 else{
 if(!reset&&!(verify&&token)){
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return fail('Enter a valid email address.')
 fields.email=email
 }
 if(login||signup||reset){
 if(!password)return fail('Enter your password.')
 if(!login&&password.length<12)return fail('Use at least 12 characters for your password.')
 if(reset&&password!==data.get('confirm'))return fail('Your passwords do not match.')
 fields.password=password
 }
 if(reset||verify&&token)fields.token=token
 if(login)fields.remember=remember
 }
 if(!api.enabled)return fail(unavailable)
 const c=new AbortController();pending.current=c;wait(true)
 const timer=setTimeout(()=>c.abort(),20000)
 try{
 await api.submit(google?'google':verify&&!token?'resend':page,fields,c.signal)
 c.signal.throwIfAborted()
 if(google)return
 if(login){
 const user=await api.session(c.signal)
 c.signal.throwIfAborted()
 if(!user)throw Error('No session was confirmed. Please sign in again.')
 authenticated(user);return
 }
 finish(true)
 note(reset?'Password updated. Sign in with your new password.':verify&&token?'Email verified. You can now sign in.':signup?'Check your inbox for the next step.':verify?'If verification is needed, check your inbox for a new link.':'If an account exists, check your inbox for a reset link.')
 }catch(e){fail(c.signal.aborted?'Request timed out. Try again.':e instanceof TypeError?'Network unavailable. Please try again.':e instanceof Error?e.message:'Please try again.')}
 finally{clearTimeout(timer);wait(false);pending.current=null}
 }
 return <div className="auth-layout"><div className="auth-left">
 <a className="brand" href="#/sign-in"><span className="brand-mark"><Layers size={23}/></span>mockoo<span className="brand-dot">.</span></a>
 <div className="auth-panel">
 {verify?<MailCheck size={30}/>:reset||page==='forgot-password'?<KeyRound size={27}/>:null}
 <h1>{title}</h1><p>{verify&&token?'Confirm this address to finish setting up your account.':subtitle}</p>
 {reset&&!token?<p role="alert">This reset link is incomplete. <a href="#/forgot-password">Request a new link</a></p>:done?<p role="status">{message}</p>:
 <form noValidate onSubmit={e=>{e.preventDefault();void submit(new FormData(e.currentTarget))}}>
 <fieldset disabled={busy}>
 {(login||signup)&&<><button className="auth-google" type="button" onClick={e=>submit(new FormData(e.currentTarget.form!),true)}>
 <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285f4" d="M23 12q0-1-.2-2H12v4.5h6.2a6 6 0 0 1-2.3 3.5l3.7 2.8Q23 18 23 12"/><path fill="#34a853" d="M12 24q4.6 0 7.6-3.2L16 18a7.3 7.3 0 0 1-10.8-3.7l-4 3A12 12 0 0 0 12 24"/><path fill="#fbbc05" d="M5.2 14.3a7 7 0 0 1 0-4.6l-4-3a12 12 0 0 0 0 10.6"/><path fill="#ea4335" d="M5.2 9.7A7.2 7.2 0 0 1 16.8 6.6l3.5-3.4A12 12 0 0 0 1.2 6.7"/></svg>Continue with Google</button>
 <div className="auth-divider">or</div></>}
 {!reset&&!(verify&&token)&&<div><label htmlFor="email">Email address</label><input id="email" name="email" defaultValue={emailHint} type="email" placeholder="you@studio.com" autoComplete="email" required/></div>}
 {(login||signup||reset)&&<Password label={reset?'New password':'Password'} current={login}/>}
 {reset&&<Password name="confirm" label="Confirm password"/>}
 {login&&<div className="auth-options"><label><input name="remember" type="checkbox"/> Remember me</label><a href="#/forgot-password">Forgot password?</a></div>}
 {error&&<div role="alert">{error}</div>}
 <button className="button primary" type="submit">{busy?'Please wait…':verify&&!token?'Resend verification email':button}<ArrowRight size={16}/></button>
 </fieldset></form>}
 <div className="auth-links">{login?<>New to Mockoo? <a href="#/sign-up">Create an account</a></>:signup&&!done?<>Already have an account? <a href="#/sign-in">Sign in</a></>:<a href="#/sign-in"><ArrowLeft size={14}/> Back to sign in</a>}</div>
 {((verify&&token)||login||signup&&done)&&<div className="auth-links"><a href="#/verify-email">Resend verification email</a></div>}
 </div>
 <div className="auth-foot">{!api.enabled&&<>Account service offline · <a href="#/dashboard">Open local workspace</a></>}</div>
 </div><Showcase/></div>
}

export default function Access({api=auth,children}:{api?:Auth;children:ReactNode}){
 const [locationState,setRoute]=useState(route),[session,setSession]=useState<Session|null>(),[error,fail]=useState(''),[retry,check]=useState(0)
 const destination=useRef('#/dashboard')
 const {page,token}=locationState
 useEffect(()=>{
 function sync(){
 const next=route()
 if(next.token)history.replaceState(null,'','#/'+next.page)
 if(next.page)setSession(undefined);setRoute(next)
 }
 if(route().token)history.replaceState(null,'','#/'+route().page)
 window.addEventListener('hashchange',sync)
 return ()=>window.removeEventListener('hashchange',sync)
 },[])
 useEffect(()=>{
 if(!api.enabled||page)return
 let active:AbortController|undefined
 async function verify(){
 active?.abort()
 const c=new AbortController();active=c
 const timeout=setTimeout(()=>c.abort(),15000)
 try{
 const user=await api.session(c.signal)
 if(active!==c)return
 fail('');setSession(user)
 if(!user?.verified){
 destination.current=location.hash.startsWith('#/')?location.hash:'#/dashboard'
 location.replace(user?'#/verify-email':'#/sign-in')
 }
 }catch{if(active===c){setSession(null);fail('Session check unavailable. Please retry.')}}finally{clearTimeout(timeout)}
 }
 void verify()
 const interval=setInterval(verify,300000)
 window.addEventListener('focus',verify)
 return ()=>{clearInterval(interval);window.removeEventListener('focus',verify);active?.abort();active=undefined}
 },[api,page,retry])
 if(page)return <Form key={page+token} page={page} api={api} token={token} emailHint={session?.email||''} authenticated={user=>{setSession(user);fail('');location.replace(user.verified?destination.current:'#/verify-email')}}/>
 if(!api.enabled||session?.verified)return <WorkspaceUser.Provider value={session?.id?'account:'+session.id:'local'}>{children}</WorkspaceUser.Provider>
 return <main role="status">{error||'Checking your session…'}{error&&<button className="button secondary" onClick={()=>{fail('');check(v=>v+1)}}>Retry</button>}</main>
}
