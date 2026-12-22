import {describe,expect,it,vi} from 'vitest'
import {completeUpload,createUploadUrl,signedDownloadUrl,write} from '../server/store.mjs'

function storageMock(){
 const bucket={
  createSignedUploadUrl:vi.fn(async path=>({data:{path,token:'upload-token'},error:null})),
  info:vi.fn(async()=>({data:{size:123,content_type:'image/vnd.adobe.photoshop'},error:null})),
  createSignedUrl:vi.fn(async()=>({data:{signedUrl:'https://storage.example/signed'},error:null}))
 }
 return {cloud:{storage:{from:vi.fn(()=>bucket)}},bucket}
}

describe('hosted large-file storage',()=>{
 it('creates a scoped upload URL for a file above the old 100 MiB limit',async()=>{
  const {cloud,bucket}=storageMock(),result=await createUploadUrl('owner',{size:100*1024*1024+1,type:'image/vnd.adobe.photoshop'},cloud,'workspace')
  expect(result).toMatchObject({path:'workspace/'+result.id,token:'upload-token'})
  expect(result.id).toMatch(/^[a-f0-9]{64}$/)
  expect(bucket.createSignedUploadUrl).toHaveBeenCalledWith(result.path,{upsert:false})
 })

 it('aborts the workspace write transaction when the client disconnects',async()=>{
  const statements:string[]=[],query=async(sql:string)=>{statements.push(sql);return []}
  await expect(write(query,'workspace','editor',[{table:'outputs',id:'output',data:{id:'output',filename:'mockup.png'}}],()=>statements.length>=2)).rejects.toThrow('Request cancelled')
  expect(statements).toHaveLength(3)
 })
 it('rejects viewers, invalid MIME types, and files over 500 MiB',async()=>{
  const {cloud,bucket}=storageMock()
  await expect(createUploadUrl('viewer',{size:1,type:'image/png'},cloud,'workspace')).rejects.toThrow('Read-only')
  await expect(createUploadUrl('owner',{size:1,type:'not a mime'},cloud,'workspace')).rejects.toThrow('Invalid file type')
  await expect(createUploadUrl('owner',{size:500*1024*1024+1,type:'image/png'},cloud,'workspace')).rejects.toThrow('500 MB')
  expect(bucket.createSignedUploadUrl).not.toHaveBeenCalled()
 })
 it('registers only files whose stored size and type match the upload request',async()=>{
  const {cloud,bucket}=storageMock(),writes=[],query=async(sql,args)=>{writes.push({sql,args});return []}
  const registered=await completeUpload(query,'workspace','editor',{id:'a'.repeat(64),size:123,type:'image/vnd.adobe.photoshop'},cloud)
  expect(registered.id).toBe('a'.repeat(64))
  expect(writes[0].args).toEqual(['workspace','a'.repeat(64),JSON.stringify({id:'a'.repeat(64),size:123,type:'image/vnd.adobe.photoshop'})])
  bucket.info.mockResolvedValueOnce({data:{size:124,content_type:'image/vnd.adobe.photoshop'},error:null})
  await expect(completeUpload(query,'workspace','editor',{id:'b'.repeat(64),size:123,type:'image/vnd.adobe.photoshop'},cloud)).rejects.toThrow('size or type')
  expect(writes).toHaveLength(1)
 })
 it('authorizes signed downloads against workspace file metadata',async()=>{
  const {cloud,bucket}=storageMock(),query=vi.fn(async()=>[{data:{id:'c'.repeat(64)}}])
  await expect(signedDownloadUrl(query,'workspace','c'.repeat(64),cloud)).resolves.toEqual({url:'https://storage.example/signed'})
  expect(query).toHaveBeenCalledWith('select data from files where workspace_id=$1 and id=$2',['workspace','c'.repeat(64)])
  expect(bucket.createSignedUrl).toHaveBeenCalledWith('workspace/'+'c'.repeat(64),600)
  await expect(signedDownloadUrl(async()=>[],'workspace','d'.repeat(64),cloud)).rejects.toThrow('Missing file')
 })
})
