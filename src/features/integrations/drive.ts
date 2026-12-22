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
async function imageBlob(response:Response,limit:number){
 const length=Number(response.headers.get('content-length')||0)
 if(length>limit)throw Error('This image exceeds the 50 MB artwork limit.')
 if(!response.body)throw Error('Google Drive returned an empty image.')
 const reader=response.body.getReader(),chunks:Uint8Array[]=[];let total=0
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   total+=value.byteLength
   if(total>limit){await reader.cancel();throw Error('This image exceeds the 50 MB artwork limit.')}
   chunks.push(value)
  }
 }finally{reader.releaseLock()}
 return new Blob(chunks,{type:response.headers.get('content-type')||'application/octet-stream'})
}
export async function downloadDriveArtwork(fileId:string,signal?:AbortSignal){
 if(!/^[\w-]{1,256}$/.test(fileId))throw Error('Invalid Google Drive file.')
 const {accessToken}=await drivePickerCredentials(signal)
 const response=await fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(fileId)+'?alt=media&supportsAllDrives=true',{
  cache:'no-store',redirect:'error',signal,headers:{Authorization:'Bearer '+accessToken}
 })
 if(!response.ok)throw Error('Could not download the selected Google Drive artwork.')
 return imageBlob(response,50*1024*1024)
}
export async function uploadDriveMockup(folderId:string,folderName:string,outputId:string,name:string,blob:Blob,signal?:AbortSignal){
 if(blob.size<12||blob.size>50*1024*1024)throw Error('A mockup must be between 12 bytes and 50 MB.')
 if(!['image/jpeg','image/png','image/webp'].includes(blob.type))throw Error('Only JPEG, PNG and WebP mockups can be exported.')
 const prepared=await request<{folderId:string;duplicate:boolean;id:string;accessToken:string}>('/prepare-upload',{folderId,folderName,outputId,name,mimeType:blob.type},signal)
 if(prepared.duplicate)return {id:prepared.id,duplicate:true}
 if(!prepared.accessToken||!prepared.folderId)throw Error('Google Drive did not prepare the mockup upload.')
 const boundary='mockoo_'+crypto.randomUUID().replaceAll('-','')
 const metadata=JSON.stringify({name,mimeType:blob.type,parents:[prepared.folderId],appProperties:{mockooOutputId:outputId}})
 const head=new Blob([`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${blob.type}\r\n\r\n`])
 const tail=new Blob([`\r\n--${boundary}--`])
 const response=await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType',{
  method:'POST',cache:'no-store',redirect:'error',signal,
  headers:{Authorization:'Bearer '+prepared.accessToken,'Content-Type':`multipart/related; boundary=${boundary}`},
  body:new Blob([head,blob,tail],{type:`multipart/related; boundary=${boundary}`})
 })
 if(!response.ok){
  let message='Could not export this mockup to Google Drive.'
  try{const result=await response.json() as {error?:{message?:string}};if(result.error?.message)message=result.error.message}catch{/* Keep the explicit generic service error. */}
  throw Error(message)
 }
 const result=await response.json() as {id?:string}
 if(!result.id)throw Error('Google Drive did not confirm the generated file.')
 return {id:result.id,duplicate:false}
}
