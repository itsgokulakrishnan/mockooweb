import {createHash,randomBytes} from 'node:crypto'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
const tables=new Set(['scenes','templates','artworks','collections','outputs','projects','drafts','preferences','user_preferences','jobs','stores','products','integrations','versions'])
export const MAX_ASSET_BYTES=500*1024*1024
function check(t){if(!tables.has(t))throw Error('Invalid resource')}
export async function list(q,w,{table,id,offset=0,limit=200,search='',filters={},idsOnly=false,newest=false,archived=false}){
 check(table)
 const args=[w],bind=v=>{args.push(v);return '$'+args.length}
 let where='workspace_id=$1'
 if(!archived)where+=' and not deleted'
 if(id)where+=' and id='+bind(id)
 if(search){
 const fields={
 artworks:"data->>'name',data->>'fileName',data#>>'{product,name}',data#>>'{product,sku}',data#>>'{product,productId}'",
 templates:"data->>'name',data->>'category',data->>'fileName'",
 outputs:"data->>'filename',data->>'artworkName',data->>'templateName',data#>>'{product,name}',data#>>'{product,sku}',coalesce((select p.data->>'name' from projects p where p.workspace_id=outputs.workspace_id and p.id=outputs.project_id),'No project')"
 }[table]||"data->>'name',data->>'sku'"
 where+=" and strpos(lower(concat_ws(' ',"+fields+")),lower("+bind(search)+"))>0"
 }
 if(Object.keys(filters).length)where+=' and data @> '+bind(JSON.stringify(filters))+'::text::jsonb'
 const rows=await q('select '+(idsOnly?'id':'data')+' from '+table+' where '+where+ ' order by '+(newest?"data->>'createdAt'":"modified")+' desc,id limit ' +bind(Math.min(200,Math.max(1,limit)))+' offset '+bind(Math.max(0,offset)),args)
 return rows.map(r=>idsOnly?r.id:r.data)
}
async function put(q,w,t,id,data){
 if(typeof id!=='string'||!id.length||id.length>2048)throw Error('Invalid record id')
 await q('insert into '+t+'(workspace_id,id,data) values($1,$2,$3::text::jsonb) on conflict(workspace_id,id) do update set data=excluded.data,modified=clock_timestamp(),deleted=false',[w,id,JSON.stringify(data)])
}
export async function write(q,w,role,changes,cancelled=()=>false){
 if(role==='viewer')throw Error('Read-only workspace')
 const ensureActive=()=>{if(cancelled())throw Error('Request cancelled')}
 for(const {table:t,id,data,insert} of changes){
 ensureActive()
 check(t)
 if(t==='preferences'&&id==='mockoo.settings.v1'&&role!=='owner')throw Error('Workspace owner required')
 if(t==='versions')throw Error('Immutable history')
 if(!data){
 await q('update '+t+' set deleted=true where workspace_id=$1 and id=$2',[w,id])
 if(t==='projects')await q("update outputs set data=data||'{\"projectId\":null}'::jsonb where workspace_id=$1 and project_id=$2",[w,id])
 if(['projects','collections','templates','artworks','outputs'].includes(t))await q('delete from asset_links where workspace_id=$1 and '+t.slice(0,-1)+'_id=$2',[w,id])
 continue
 }
 if(data.id!==id||JSON.stringify(data).includes(';base64,'))throw Error('Invalid metadata')
 const [old]=await q('select data from '+t+' where workspace_id=$1 and id=$2 for update',[w,id])
 if(t==='jobs'&&old?.data.status===data.status&&old.data.percent===data.percent&&old.data.stage===data.stage&&old.data.error===data.error&&old.data.outputId===data.outputId)continue
 if(insert&&old)throw Error('Record already exists')
 if(t==='scenes'){
 if(old&&(old.data.file!==data.file||old.data.thumbnail!==data.thumbnail))throw Error('Original scene cannot be changed')
 if(!Array.isArray(data.zones)||!data.name?.trim())throw Error('Invalid scene configuration')
 }
 if(t==='templates'&&old&&old.data.file!==data.file)throw Error('Original PSD cannot be changed')
 if(t==='user_preferences'){
 data.user=(await q('select actor()::text uid'))[0].uid
 if(id!==data.user+':'+data.key)throw Error('Invalid personal setting')
 }
 if(['preferences','integrations'].includes(t)&&data.key!==id)throw Error('Invalid setting')
 if(t==='preferences'&&id==='mockoo.settings.v1'&&role==='owner')await q('update workspaces set name=$2 where id=$1',[w,data.value.name])
 if(t==='outputs'&&data.projectId){
 const [p]=await q('select data from projects where workspace_id=$1 and id=$2 and not deleted',[w,data.projectId])
 if(!p||p.data.archived&&old?.data.projectId!==data.projectId)throw Error('Choose an active project.')
 }
 await put(q,w,t,id,data)
 if(t==='templates'){
 await q('delete from smart_objects where workspace_id=$1 and template_id=$2',[w,id])
 for(const slot of data.smartObjects||[])await put(q,w,'smart_objects',JSON.stringify([id,slot.id]),{...slot,templateId:id,placement:data.studioConfig?.placements?.[slot.id],selected:data.studioConfig?.targetIds.includes(slot.id),properties:{colors:data.studioConfig?.colors,visibility:data.studioConfig?.visibility}})
 }
 if(t==='templates'||t==='artworks'){
 const revision=t==='artworks'?data.hash:data.updatedAt
 const versionId=JSON.stringify([t,id,revision])
 await q('insert into versions(workspace_id,id,data) values($1,$2,$3::text::jsonb) on conflict do nothing',[w,versionId,JSON.stringify({...data,revision,table:t})])
 }
 if(t==='projects'){
 await q('delete from asset_links where workspace_id=$1 and project_id=$2',[w,id])
 for(const kind of ['template','artwork'])for(const ref of new Set(data[kind+'Ids']||[]))await q('insert into asset_links(workspace_id,project_id,'+kind+'_id) values($1,$2,$3)',[w,id,ref])
 }
 if(t==='artworks'||t==='outputs'){
 const col=t==='artworks'?'artwork_id':'output_id'
 await q('delete from asset_links where workspace_id=$1 and collection_id is not null and '+col+'=$2',[w,id])
 for(const ref of new Set([...(data.collectionIds||[]),data.folderId].filter(Boolean)))await q('insert into asset_links(workspace_id,collection_id,'+col+') values($1,$2,$3)',[w,ref,id])
 }
 }
 ensureActive()
}
export async function file(q,w,role,id,bytes,type,dir,cloud){
 if(id){
 if(!/^[a-f0-9]{64}$/.test(id))throw Error('Invalid file id')
 const [row]=await q('select data from files where workspace_id=$1 and id=$2',[w,id])
 if(!row)throw Error('Missing file')
 if(!cloud)return {bytes:await readFile(join(dir,w,id)),type:row.data.type}
 const {data,error}=await cloud.storage.from('mockoo').download(w+'/'+id)
 if(error)throw error
 return {bytes:Buffer.from(await data.arrayBuffer()),type:row.data.type}
 }
 if(role==='viewer')throw Error('Read-only workspace')
 id=createHash('sha256').update(bytes).digest('hex')
 if(cloud){
 const {error}=await cloud.storage.from('mockoo').upload(w+'/'+id,bytes,{contentType:type})
 if(error&&String(error.statusCode)!=='409')throw error
 }else{
 await mkdir(join(dir,w),{recursive:true,mode:0o700})
 await writeFile(join(dir,w,id),bytes,{mode:0o600})
 }
 await put(q,w,'files',id,{id,size:bytes.length,type})
 return {id}
}

function validateAsset(size,type){
 if(!Number.isSafeInteger(size)||size<1||size>MAX_ASSET_BYTES)throw Error('Files must be no larger than 500 MB.')
 if(typeof type!=='string'||type.length>127||!/^[a-zA-Z0-9!#$&^_.+-]+\/[a-zA-Z0-9!#$&^_.+-]+$/.test(type))throw Error('Invalid file type.')
}
function validateAssetId(id){
 if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id))throw Error('Invalid file id')
}
export async function createUploadUrl(role,{size,type},cloud,w){
 if(role==='viewer')throw Error('Read-only workspace')
 if(!cloud)throw Error('Direct uploads require hosted storage.')
 validateAsset(size,type)
 const id=randomBytes(32).toString('hex')
 const {data,error}=await cloud.storage.from('mockoo').createSignedUploadUrl(w+'/'+id,{upsert:false})
 if(error)throw error
 return {id,path:data.path,token:data.token}
}
export async function completeUpload(q,w,role,{id,size,type},cloud){
 if(role==='viewer')throw Error('Read-only workspace')
 if(!cloud)throw Error('Direct uploads require hosted storage.')
 validateAssetId(id);validateAsset(size,type)
 const {data,error}=await cloud.storage.from('mockoo').info(w+'/'+id)
 if(error)throw error
 if(Number(data.size)!==size||(data.content_type&&data.content_type!==type))throw Error('Uploaded file size or type did not match.')
 await put(q,w,'files',id,{id,size,type})
 return {id}
}
export async function signedDownloadUrl(q,w,id,cloud){
 validateAssetId(id)
 if(!cloud)throw Error('Signed downloads require hosted storage.')
 const [row]=await q('select data from files where workspace_id=$1 and id=$2',[w,id])
 if(!row)throw Error('Missing file')
 const {data,error}=await cloud.storage.from('mockoo').createSignedUrl(w+'/'+id,600)
 if(error)throw error
 return {url:data.signedUrl}
}

export async function overview(q,w,{days,search=''}){
 const stats=[],recent=[]
 for(const t of ['outputs','templates','artworks']){
 const [row]=await q(`select count(*)::int total,count(*) filter(where data->>'createdAt'>=$2)::int recent
 from ${t} where workspace_id=$1 and not deleted`,[w,new Date(Date.now()-(days===7?7:30)*86400000).toISOString()])
 stats.push(row.total);recent.push(row.recent)
 }
 const [pending]=await q("select count(*)::int n from jobs where workspace_id=$1 and not deleted and data->>'status' in ('queued','pending','processing')",[w])
 stats.push(pending.n)
 const jobs=await q("select j.data,j.modified,t.data->>'name' as name from jobs j left join templates t on j.workspace_id=t.workspace_id and j.template_id=t.id where j.workspace_id=$1 and not j.deleted order by j.modified desc limit 10",[w])
 return {stats,recent,jobs:jobs.map(j=>({...j.data,templateName:j.data.templateName||j.name||'Template unavailable',time:j.modified})),
 outputs:await list(q,w,{table:'outputs',search,limit:4,newest:true}),
 templates:await list(q,w,{table:'templates',search,limit:4,newest:true})}
}
