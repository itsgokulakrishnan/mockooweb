import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {connect} from '../server/db.mjs'
import {file,list,overview,write} from '../server/store.mjs'

test('workspace lifecycle, isolation and restart',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'mockoo-test-'))
 let db=await connect({dir})
 t.after(async()=>{await db.close();await rm(dir,{recursive:true,force:true})})
 const owner=randomUUID(),other=randomUUID()
 const w=await db.run(owner,null,(_,id)=>id)
 const run=fn=>db.run(owner,w,fn)
 const put=(table,id,data={})=>({table,id,data:{id,...data}})
 const save=(...changes)=>run((q,w,r)=>write(q,w,r,changes))
 const get=(table,options)=>run(q=>list(q,w,{table,...options}))
 const binary=Buffer.from('original')
 const {id}=await run((q,w,r)=>file(q,w,r,null,binary,'image/png',dir))
 const createdAt=new Date().toISOString()
 const scene={name:'Gallery',file:id,thumbnail:id,zones:[]}
 await save(put('scenes','room',scene))
 await save(put('scenes','room',{...scene,zones:[{artworkId:'a'}]}))
 await assert.rejects(save(put('scenes','room',{...scene,file:'changed'})))
 await save(put('templates','t',{file:id,category:'Office',smartObjects:[{id:'slot'}],updatedAt:createdAt}),
 put('collections','group',{name:'Prints',kind:'collection'}),
 put('artworks','a',{original:id,hash:id,collectionIds:['group']}),
 put('projects','p',{name:'Prints',artworkIds:['a'],templateIds:['t']}),
 put('outputs','o',{file:id,templateId:'t',artworkId:'a',projectId:'p',createdAt}),
 put('jobs','j',{status:'queued'}),put('stores','shop'),put('products','sku',{storeDomain:'shop'}),
 put('preferences','mockoo.settings.v1',{key:'mockoo.settings.v1',value:{name:'Studio'}}),put('user_preferences',owner+':private',{key:'private'}),put('integrations','drive',{key:'drive'}),
 put('drafts','one',{name:'First draft'}),put('drafts','two',{name:'Other draft'}))
 const oauthState='a'.repeat(64)
 await run((q,w)=>q('insert into drive_connections(workspace_id,encrypted_tokens,email) values($1,$2,$3)',[w,'encrypted','owner@example.com']))
 await run((q,w)=>q('insert into drive_oauth_states(state_hash,workspace_id,user_id,origin) values($1,$2,$3,$4)',[oauthState,w,owner,'http://127.0.0.1:5173']))
 await save(put('jobs','j',{status:'complete'}))
 assert.deepEqual((await run(q=>overview(q,w,{days:7}))).stats,[1,1,1,0])
 for(const [table,n] of [['asset_links',3],['smart_objects',1],['render_history',2],['versions',2]]){
 assert.equal((await run(q=>q('select * from '+table))).length,n)
 }
 assert.deepEqual(await get('outputs',{search:'Prints',idsOnly:true}),['o'])
 assert.equal((await get('templates',{filters:{category:'Office'}})).length,1)
 assert.equal((await get('drafts',{search:'FIRST'}))[0].id,'one')
 assert.notEqual((await get('drafts',{limit:1}))[0].id,(await get('drafts',{limit:1,offset:1}))[0].id)
 await assert.rejects(save(put('drafts','rollback'),put('products','bad',{storeDomain:'missing'})))
 assert.deepEqual(await get('drafts',{id:'rollback'}),[])
 await db.run(other,null,async q=>{
  assert.deepEqual(await q('select id from artworks'),[])
  assert.deepEqual(await q('select id from scenes'),[])
 })
 await assert.rejects(db.run(other,w,()=>{}),/denied/)
 await db.transaction(q=>q("insert into mockoo.memberships values($1,$2,'viewer')",[w,other]))
 await db.run(other,w,async q=>assert.deepEqual(await q('select * from user_preferences'),[]))
 await assert.rejects(db.run(other,w,q=>q("insert into drafts values($1,'bad','{}')",[w])))
 await db.transaction(q=>q("update mockoo.memberships set role='editor' where workspace_id=$1 and user_id=$2",[w,other]))
 await db.run(other,w,async q=>{
  assert.deepEqual(await q('select workspace_id from drive_connections'),[])
  assert.deepEqual(await q('select state_hash from drive_oauth_states'),[])
 })
 await assert.rejects(run(q=>list(q,w,{table:'drive_connections'})),/Invalid resource/)
 assert.equal((await db.transaction(q=>q('select * from mockoo.consume_drive_oauth_state($1)',[oauthState]))).length,1)
 assert.equal((await db.transaction(q=>q('select * from mockoo.consume_drive_oauth_state($1)',[oauthState]))).length,0)
 await db.run(other,w,(q,w,r)=>write(q,w,r,[put('drafts','editor')]))
 await assert.rejects(db.run(other,w,(q,w,r)=>write(q,w,r,[put('integrations','drive',{key:'drive'})])))
 await save({table:'projects',id:'p'},{table:'templates',id:'t'},{table:'artworks',id:'a'})
 await db.close()
 db=await connect({dir})
 assert.equal(await db.run(owner,null,(_,id)=>id),w)
 assert.equal((await get('outputs'))[0].projectId,null)
 assert.equal((await get('scenes'))[0].zones[0].artworkId,'a')
 await save({table:'scenes',id:'room'})
 assert.deepEqual(await get('scenes'),[])
 assert.deepEqual(await get('templates'),[])
 assert.equal((await get('versions')).length,2)
 assert.deepEqual((await run((q,w,r)=>file(q,w,r,id,null,null,dir))).bytes,binary)
})
