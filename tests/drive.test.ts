import {afterEach,beforeEach,expect,it,vi} from 'vitest'

vi.mock('../src/persistence/client',()=>({workspace:undefined}))
vi.mock('../src/persistence/supabase',()=>({token:async()=>''}))

import {downloadDriveArtwork,uploadDriveMockup} from '../src/features/integrations/drive'

const originalFetch=globalThis.fetch
beforeEach(()=>{vi.restoreAllMocks()})
afterEach(()=>{globalThis.fetch=originalFetch})

it('downloads artwork directly from Drive using a short-lived access token',async()=>{
 const calls:string[]=[]
 globalThis.fetch=vi.fn(async(input,init)=>{
  const url=String(input);calls.push(url)
  if(url.endsWith('/picker-token'))return Response.json({accessToken:'temporary-token',email:'art@example.test',apiKey:'picker',projectNumber:'123'})
  expect(init?.headers).toEqual({Authorization:'Bearer temporary-token'})
  return new Response(new Uint8Array([137,80,78,71]),{status:200,headers:{'Content-Type':'image/png'}})
 }) as typeof fetch

 const result=await downloadDriveArtwork('drive-file')
 expect(result.type).toBe('image/png')
 expect([...new Uint8Array(await result.arrayBuffer())]).toEqual([137,80,78,71])
 expect(calls).toEqual([
  '/api/integrations/drive/picker-token',
  'https://www.googleapis.com/drive/v3/files/drive-file?alt=media&supportsAllDrives=true'
 ])
})

it('prepares an idempotent output then uploads directly to Drive',async()=>{
 const calls:{url:string;init?:RequestInit}[]=[]
 globalThis.fetch=vi.fn(async(input,init)=>{
  const url=String(input);calls.push({url,init})
  if(url.endsWith('/prepare-upload'))return Response.json({folderId:'output-folder',duplicate:false,id:'',accessToken:'temporary-token'})
  return Response.json({id:'drive-output'})
 }) as typeof fetch

 const result=await uploadDriveMockup('destination','Artwork','output-1','mockup.png',new Blob([new Uint8Array([1,2,3,4,5,6,7,8,9,10,11,12])],{type:'image/png'}))
 expect(result).toEqual({id:'drive-output',duplicate:false})
 expect(calls).toHaveLength(2)
 expect(calls[0].url).toBe('/api/integrations/drive/prepare-upload')
 expect(calls[1].url).toBe('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType')
 expect((calls[1].init?.headers as Record<string,string>).Authorization).toBe('Bearer temporary-token')
 const body=await (calls[1].init?.body as Blob).text()
 expect(body).toContain('"mockooOutputId":"output-1"')
 expect(body).toContain('mockup.png')
})
