import {starterGroups} from '../features/artworks/samples'
import {change,one,upload,workspace,write,type Change} from './client'
import {legacyPreferences} from './state'
async function readDatabase(name:string,stores:string[]){
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{
 const req=indexedDB.open(name);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)
 })
 try{return await Promise.all(stores.map(store=>new Promise<any[]>((resolve,reject)=>{
 if(!db.objectStoreNames.contains(store))return resolve([])
 const r=db.transaction(store).objectStore(store).getAll()
 r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
 })))}finally{db.close()}
}
export async function migrate(){
 if(workspace?.remote||workspace?.hosted||!indexedDB.databases)return
 const marker='legacy-import'
 if(await one('drafts',marker))return
 const dbs=(await indexedDB.databases()).map(d=>d.name)
 const get=(name:string,stores:string[])=>dbs.includes(name)?readDatabase(name,stores):stores.map(()=>[])
 const [scenes]=await get('mockoo-template-library',['templates'])
 const [art,files,groups,selections]=await get('mockoo-original-artworks',['artworks','files','groups','drafts'])
 const [projects,outputs,drafts]=await get('mockoo-generated-assets',['projects','outputs','drafts'])
 const preferences=legacyPreferences()
 const refs=JSON.stringify([projects,outputs,selections,drafts,preferences])
 const referenced=(id:string)=>refs.includes(JSON.stringify(id))
 const originals=art.filter(a=>!a.sample||a.updatedAt!==a.createdAt||referenced(a.id))
 const existingGroups=new Set(groups.map(g=>g.id))
 const changes:Change[]=[]
 const add=(table:string,data:any)=>changes.push(change(table,data,true))
 for(const group of groups){
 if(starterGroups.some(g=>g.id===group.id&&g.name===group.name)&&!originals.some(a=>a.folderId===group.id||a.collectionIds.includes(group.id))&&!referenced(group.id))continue
 add('collections',group)
 }
 for(const {template,file} of scenes)if(!template.sample||template.studioDraft||template.studioConfig||template.updatedAt!==template.createdAt||referenced(template.id))add('templates',{...template,file:file&&await upload(file)})
 for(const a of originals){
 const file=files.find(f=>f.id===a.id)
 if(!file)throw Error('Missing original artwork: '+a.name)
 add('artworks',{...a,original:await upload(file.original),preview:file.preview&&await upload(file.preview),previewSize:file.preview?.size})
 }
 // Older versions allowed physical deletion. Keep missing source IDs as archived
 // references without inventing original files or showing placeholder assets.
 const missing=new Map<string,Change>()
 for(const o of outputs)for(const [table,id] of [['artworks',o.artworkId],['templates',o.templateId]]){
 if(id&&!changes.some(c=>c.table===table&&c.id===id)){
 add(table,{id,missing:true})
 missing.set(table+id,{table,id})
 }
 }
 for(const p of projects)add('projects',{...p,artworkIds:p.artworkIds?.filter((id:string)=>originals.some(a=>a.id===id)),templateIds:p.templateIds?.filter((id:string)=>scenes.some(s=>s.template.id===id)),archived:false})
 for(const {blob,...o} of outputs)add('outputs',{...o,projectId:projects.some(p=>p.id===o.projectId)?o.projectId:null,collectionIds:o.collectionIds?.filter((id:string)=>existingGroups.has(id)),fileSize:blob.size,file:await upload(blob)})
 for(const p of projects)if(p.archived)changes.push(change('projects',{...changes.find(c=>c.table==='projects'&&c.id===p.id)!.data,archived:true}))
 changes.push(...missing.values())
 for(const d of [...selections,...drafts])add('drafts',d)
 changes.push(...preferences,change('drafts',{id:marker},true))
 await write(changes)
}
