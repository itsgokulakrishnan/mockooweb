import {useEffect,useRef,useState} from 'react'
import {Check,CloudDownload,Folder,LoaderCircle,X} from 'lucide-react'
import {driveArtworks,drivePickerCredentials,type DriveArtwork,type DriveFolder} from './drive'

interface PickerView{
 setIncludeFolders(value:boolean):PickerView
 setSelectFolderEnabled(value:boolean):PickerView
 setMimeTypes(value:string):PickerView
}
interface PickerBuilder{
 addView(view:PickerView|string):PickerBuilder
 setOAuthToken(value:string):PickerBuilder
 setDeveloperKey(value:string):PickerBuilder
 setAppId(value:string):PickerBuilder
 setOrigin(value:string):PickerBuilder
 setCallback(callback:(data:{action:string;docs?:{id:string;name:string;mimeType:string}[]})=>void):PickerBuilder
 build():{setVisible(value:boolean):void}
}
interface PickerModule{
 DocsView:new(view:string)=>PickerView
 ViewId:{FOLDERS:string}
 Action:{LOADED:string;PICKED:string;CANCEL:string}
 PickerBuilder:new()=>PickerBuilder
}
interface GoogleApi{load(name:string,options:{callback:()=>void;onerror:()=>void}):void}
declare global{interface Window{gapi?:GoogleApi;google?:{picker?:PickerModule}}}

export function selectedDriveFolder(data:{action:string;docs?:{id:string;name:string;mimeType:string}[]},actions:{LOADED:string;PICKED:string;CANCEL:string}):DriveFolder|null{
 const docs=data.docs||[],action=data.action||'unknown'
 if(action===actions.LOADED)return null
 if(action===actions.CANCEL)throw Error(`Google Picker closed without returning a folder (action: ${action}).`)
 const folder=docs.find(item=>item.mimeType==='application/vnd.google-apps.folder')
 if(action!==actions.PICKED||!folder){
  const types=[...new Set(docs.map(item=>item.mimeType||'unknown'))].join(', ')||'none'
  throw Error(`Google Picker returned no folder (action: ${action}; selected item types: ${types}).`)
 }
 return {id:folder.id,name:folder.name}
}

const pickerScript='https://apis.google.com/js/api.js'
let pickerModule:Promise<PickerModule>|undefined
function loadPicker(){
 return pickerModule??=new Promise<PickerModule>((resolve,reject)=>{
  const ready=()=>window.gapi?.load('picker',{callback:()=>window.google?.picker?resolve(window.google.picker):reject(Error('Google Picker failed to load.')),onerror:()=>reject(Error('Google Picker failed to load.'))})
  if(window.gapi){ready();return}
  const existing=document.querySelector<HTMLScriptElement>(`script[src="${pickerScript}"]`)
  if(existing){existing.addEventListener('load',ready,{once:true});existing.addEventListener('error',()=>reject(Error('Google Picker failed to load.')),{once:true});return}
  const script=document.createElement('script');script.src=pickerScript;script.async=true;script.defer=true
  script.onload=ready;script.onerror=()=>reject(Error('Google Picker failed to load.'));document.head.append(script)
 }).catch(error=>{pickerModule=undefined;throw error})
}

export default function DriveFolderDialog({purpose,onChoose,onClose,selectionLimit}:{purpose:'import'|'output';onChoose:(folder:DriveFolder,files?:DriveArtwork[])=>void;onClose:()=>void;selectionLimit?:number}){
 const [folder,setFolder]=useState<DriveFolder|null>(null),[files,setFiles]=useState<DriveArtwork[]>([]),[selected,select]=useState<Set<string>>(new Set())
 const [recursive,setRecursive]=useState(false),[busy,wait]=useState(false),[error,fail]=useState('')
 const dialog=useRef<HTMLDialogElement>(null),active=useRef<AbortController|null>(null)
 useEffect(()=>{dialog.current?.showModal();return()=>{active.current?.abort();dialog.current?.close()}},[])
 async function chooseFolder(){
  if(busy)return
  const controller=new AbortController();active.current=controller;wait(true);fail('')
  try{
   const credentials=await drivePickerCredentials(controller.signal),picker=await loadPicker()
   let pickerUI:{setVisible(value:boolean):void}|undefined,abortPicker=()=>{}
   dialog.current?.close()
   try{
    await new Promise<void>((resolve,reject)=>{
     abortPicker=()=>{pickerUI?.setVisible(false);reject(Error('Google Picker was closed.'))}
     if(controller.signal.aborted){abortPicker();return}
     controller.signal.addEventListener('abort',abortPicker,{once:true})
     const view=new picker.DocsView(picker.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true).setMimeTypes('application/vnd.google-apps.folder')
     pickerUI=new picker.PickerBuilder().addView(view).setOAuthToken(credentials.accessToken).setDeveloperKey(credentials.apiKey).setAppId(credentials.projectNumber).setOrigin(location.origin).setCallback(data=>{
      try{
       const selectedFolder=selectedDriveFolder(data,picker.Action)
       if(!selectedFolder)return
       setFolder(selectedFolder);setFiles([]);select(new Set());resolve()
      }catch(error){reject(error)}
     }).build()
     pickerUI.setVisible(true)
    })
   }finally{
    controller.signal.removeEventListener('abort',abortPicker)
    pickerUI?.setVisible(false)
    if(dialog.current?.isConnected&&!controller.signal.aborted)dialog.current.showModal()
   }
  }catch(e){if(!controller.signal.aborted)fail(e instanceof Error?e.message:'Could not open Google Picker.')}
  finally{if(!controller.signal.aborted){wait(false);active.current=null}}
 }
 useEffect(()=>{
  if(purpose!=='import'||!folder)return
  const controller=new AbortController();active.current=controller;wait(true);fail('')
  driveArtworks(folder.id,recursive,controller.signal).then(result=>{setFiles(result);select(new Set(result.slice(0,selectionLimit||result.length).map(file=>file.id)))}).catch(e=>{if(!controller.signal.aborted)fail(e instanceof Error?e.message:'Could not load Google Drive files.')}).finally(()=>{if(!controller.signal.aborted){wait(false);active.current=null}})
  return()=>controller.abort()
 },[folder?.id,recursive,purpose,selectionLimit])
 const chosen=files.filter(file=>selected.has(file.id))
 return <dialog className="drive-folder-dialog" ref={dialog} onCancel={e=>{e.preventDefault();onClose()}} aria-labelledby="drive-picker-heading">
  <div className="br"><div><h2 id="drive-picker-heading">{purpose==='import'?'Import artwork from Google Drive':'Choose a Google Drive output folder'}</h2><p>Mockoo can access only folders you select in Google Picker.</p></div><button aria-label="Close" onClick={onClose}><X size={18}/></button></div>
  {error&&<p role="alert">{error}</p>}
  <button className="button secondary" onClick={()=>void chooseFolder()} disabled={busy}><Folder size={15}/>{folder?'Choose a different folder':'Select folder in Google Drive'}</button>
  <button className="drive-connect-link" onClick={()=>{location.hash='/integrations';onClose()}}>Manage Google Drive connection</button>
  {folder&&<p className="drive-selected-folder"><Folder size={15}/><strong>{folder.name}</strong></p>}
  {purpose==='import'&&folder&&<><label className="drive-recursive"><input type="checkbox" checked={recursive} disabled={busy} onChange={e=>setRecursive(e.target.checked)}/>Include images from subfolders</label>
   {selectionLimit&&<p>First-run pilot: select exactly {selectionLimit} artworks before generating mockups.</p>}
   {busy?<p role="status"><LoaderCircle size={14} className="spin"/> Listing selected folder…</p>:files.length?<><div className="br"><span>{chosen.length} of {files.length} selected</span><button onClick={()=>select(selectionLimit?chosen.length===selectionLimit?new Set():new Set(files.slice(0,selectionLimit).map(file=>file.id)):chosen.length===files.length?new Set():new Set(files.map(file=>file.id)))}>{selectionLimit?chosen.length===selectionLimit?'Clear selection':'Select '+selectionLimit:chosen.length===files.length?'Clear selection':'Select all'}</button></div><div className="drive-file-list">{files.map(file=><label key={file.id}><input type="checkbox" checked={selected.has(file.id)} disabled={!selected.has(file.id)&&!!selectionLimit&&selected.size>=selectionLimit} onChange={()=>select(current=>{const next=new Set(current);next.has(file.id)?next.delete(file.id):next.add(file.id);return next})}/><span><strong>{file.name}</strong><small>{file.path||folder.name} · {file.format} · {Math.max(1,Math.round(file.size/1024))} KB</small></span><Check size={14}/></label>)}</div></>:<p>No JPG, PNG or WebP files found in this folder.</p>}
  </>}
  <footer><button className="button secondary" onClick={onClose}>Cancel</button><button className="button primary" disabled={!folder||busy||(purpose==='import'&&(!chosen.length||!!selectionLimit&&chosen.length!==selectionLimit))} onClick={()=>onChoose(folder!,purpose==='import'?chosen:undefined)}>{purpose==='import'?<><CloudDownload size={15}/>Import {chosen.length} artwork{chosen.length===1?'':'s'}</>:'Use this folder'}</button></footer>
 </dialog>
}
