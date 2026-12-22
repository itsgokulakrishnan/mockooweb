import {parsePsdHeader,validatePsdFile} from '../templates/psd'
export const PHOTOPEA_ORIGIN='https://www.photopea.com'
export function isPhotopeaMessage(event:MessageEvent,frame:Window|null):boolean{return !!frame&&event.origin===PHOTOPEA_ORIGIN&&event.source===frame}

// Each operation has a private editor and one outstanding command at a time.
export async function withEditor<T>(source:Blob,signal:AbortSignal,work:(editor:Editor)=>Promise<T>){
 signal.throwIfAborted()
 validatePsdFile('source.psd',source.size)
 parsePsdHeader(await source.slice(0,26).arrayBuffer())
 const frame=document.createElement('iframe')
 frame.title='Photopea PSD processor'
 frame.referrerPolicy='no-referrer'
 frame.setAttribute('aria-hidden','true')
 frame.tabIndex=-1
 frame.style.cssText='position:fixed;left:-2000px;top:0;width:1024px;height:768px;border:0;pointer-events:none'
 const commandTimeout=Math.min(10*60_000,45_000+Math.max(0,Math.ceil(source.size/(50*1024*1024))-1)*60_000)
 const editor=new Editor(frame,signal,commandTimeout)
 try{
 await editor.command('Initialize Photopea')
 await editor.command('Open PSD',await source.arrayBuffer())
 return await work(editor)
 }finally{frame.remove()}
}
class Editor{
 constructor(private frame:HTMLIFrameElement,private signal:AbortSignal,private timeoutMs:number){}
 command(stage:string,data?:ArrayBuffer|string,tag?:string){
 const {frame,signal}=this
 signal.throwIfAborted()
 return new Promise<{value:unknown;image?:ArrayBuffer}>((resolve,reject)=>{
 let value:unknown,received=!tag,image:ArrayBuffer|undefined
 function clear(){
 clearTimeout(timer);window.removeEventListener('message',listen);signal.removeEventListener('abort',cancel)
 }
 function fail(reason:string){clear();reject(Error(stage+': '+reason))}
 function cancel(){clear();reject(signal.reason)}
 function listen(e:MessageEvent){
 if(!frame.contentWindow||!isPhotopeaMessage(e,frame.contentWindow))return
 if(e.data instanceof ArrayBuffer)image=e.data
 else if(tag&&typeof e.data==='string'&&e.data.startsWith(tag)){
 try{const response=JSON.parse(e.data.slice(tag.length))
 if(response.error)return fail(response.error)
 value=response.value;received=true
 }catch{fail('Invalid script response.')}
 }else if(e.data==='done'&&received){clear();resolve({value,image})}
 }
 const timer=setTimeout(()=>fail('Photopea timed out. Check network access, file size and layer support.'),this.timeoutMs)
 window.addEventListener('message',listen);signal.addEventListener('abort',cancel,{once:true})
 try{
 if(data===undefined){
 frame.src=PHOTOPEA_ORIGIN+'/#%7B%7D'
 document.body.append(frame)
 }else if(data instanceof ArrayBuffer)frame.contentWindow!.postMessage(data,PHOTOPEA_ORIGIN,[data])
 else frame.contentWindow!.postMessage(data,PHOTOPEA_ORIGIN)
 }catch(e){fail(String(e))}
 })
 }
 script(stage:string,body:string){
 const tag=crypto.randomUUID()+':'
 return this.command(stage,`(function(){
 function px(v){return Number(v.value===undefined?v:v.value)}
 function layer(id){var path=id.split("."),l=app.activeDocument;for(var i=0;i<path.length;i++)l=l.layers[Number(path[i])];return l}
 function send(v){app.echoToOE("${tag}"+JSON.stringify(v))}
 try{var result=(function(){${body}})();send({value:result})}catch(e){send({error:String(e)})}
 })()`,tag)
 }
}
export type PhotopeaEditor=Editor
