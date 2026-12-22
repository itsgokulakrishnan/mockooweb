import {workspace} from '../../persistence/client'
import {token} from '../../persistence/supabase'

export type DriveFolder={id:string;name:string}
export type DriveArtwork={id:string;name:string;mimeType:string;size:number;modifiedTime:string;path:string;format:'JPEG'|'PNG'|'WebP'}
export type DrivePickerCredentials={accessToken:string;email:string;apiKey:string;projectNumber:string}
type JsonRecord=Record<string,unknown>

async function request<T extends JsonRecord>(path:string,body:unknown={},signal?:AbortSignal):Promise<T>{
 const access=await token()
 const headers:Record<string,string>={'X-Mockoo-Request':'drive','Content-Type':'application/json'}
 if(workspace)headers['X-Workspace']=workspace.id
 if(access)headers.Authorization='Bearer '+access
 const response=await fetch('/api/integrations/drive'+path,{
  method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers,
  body:JSON.stringify(body)
 })
 if(!response.ok||!response.headers.get('content-type')?.includes('application/json')){
  let message='Google Drive request failed.'
  try{const result=await response.json() as {error?:string};if(result.error)message=result.error}catch{/* Keep the explicit generic service error. */}
  throw Error(message)
 }
 return response.json() as Promise<T>
}

export async function drivePickerCredentials(signal?:AbortSignal){
 return request<DrivePickerCredentials>('/picker-token',{},signal)
}
export async function driveFolders(parentId='root',signal?:AbortSignal){
 const result=await request<{folders:DriveFolder[]}>('/folders',{parentId},signal)
 if(!Array.isArray(result.folders))throw Error('Google Drive returned an invalid folder list.')
 return result.folders
}
export async function driveArtworks(folderId:string,recursive:boolean,signal?:AbortSignal){
 const result=await request<{files:DriveArtwork[]}>('/files',{folderId,recursive},signal)
 if(!Array.isArray(result.files))throw Error('Google Drive returned an invalid artwork list.')
 return result.files
}
export async function downloadDriveArtwork(fileId:string,signal?:AbortSignal){
 const access=await token(),headers:Record<string,string>={'X-Mockoo-Request':'drive','Content-Type':'application/json'}
 if(workspace)headers['X-Workspace']=workspace.id
 if(access)headers.Authorization='Bearer '+access
 const response=await fetch('/api/integrations/drive/download',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers,body:JSON.stringify({fileId})})
 if(!response.ok)throw Error('Could not download the selected Google Drive artwork.')
 return response.blob()
}
export async function uploadDriveMockup(folderId:string,folderName:string,outputId:string,name:string,blob:Blob,signal?:AbortSignal){
 const access=await token(),headers:Record<string,string>={'X-Mockoo-Request':'drive','Content-Type':blob.type}
 if(workspace)headers['X-Workspace']=workspace.id
 if(access)headers.Authorization='Bearer '+access
 const params=new URLSearchParams({folderId,folderName,outputId,name})
 const response=await fetch('/api/integrations/drive/upload?'+params,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers,body:blob})
 if(!response.ok){
  let message='Could not export this mockup to Google Drive.'
  try{const result=await response.json() as {error?:string};if(result.error)message=result.error}catch{/* Keep the explicit generic service error. */}
  throw Error(message)
 }
 return response.json() as Promise<{id:string;duplicate:boolean}>
}
