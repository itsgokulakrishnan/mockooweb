import test from 'node:test'
import assert from 'node:assert/strict'
import {driveInternals} from '../server/google-drive.mjs'

test('encrypts tokens with authenticated encryption and rejects tampering',()=>{
 const key=Buffer.alloc(32,19),tokens={access_token:'short-lived',refresh_token:'private-refresh-token'}
 const encrypted=driveInternals.seal(tokens,key,'workspace-1')
 assert.equal(encrypted.includes(tokens.refresh_token),false)
 assert.deepEqual(driveInternals.unseal(encrypted,key,'workspace-1'),tokens)
 const [iv,tag,data]=encrypted.split('.')
 const changed=(tag[0]==='A'?'B':'A')
 assert.throws(()=>driveInternals.unseal([iv,changed+tag.slice(1),data].join('.'),key,'workspace-1'))
 assert.throws(()=>driveInternals.unseal(encrypted,key,'workspace-2'))
})

test('lists only supported images and descends only when requested',async()=>{
 const previous=globalThis.fetch
 globalThis.fetch=async input=>{
  const url=new URL(String(input)),query=url.searchParams.get('q')||'',parent=query.match(/'([^']+)' in parents/)?.[1]
  const files=parent==='source'?[
   {id:'root-jpg',name:'print.jpg',mimeType:'image/jpeg',size:'14'},
   {id:'folder',name:'Nested',mimeType:'application/vnd.google-apps.folder'},
   {id:'ignored',name:'notes.pdf',mimeType:'application/pdf'}
  ]:parent==='folder'?[{id:'nested-webp',name:'detail.webp',mimeType:'image/webp',size:'23'}]:[]
  return Response.json({files})
 }
 try{
  assert.deepEqual(await driveInternals.artworks('token','source',false),[
   {id:'root-jpg',name:'print.jpg',mimeType:'image/jpeg',size:14,modifiedTime:'',path:'',format:'JPEG'}
  ])
  assert.deepEqual((await driveInternals.artworks('token','source',true)).map(file=>[file.id,file.path,file.format]),[
   ['root-jpg','','JPEG'],['nested-webp','Nested','WebP']
  ])
 }finally{globalThis.fetch=previous}
})

test('rejects invalid Drive folder identifiers',()=>{
 assert.equal(driveInternals.safeFolderId('root'),'root')
 assert.equal(driveInternals.safeFolderId('folder_1-2'),'folder_1-2')
 assert.throws(()=>driveInternals.safeFolderId("' in parents or true --"))
})
