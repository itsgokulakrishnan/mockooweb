import {readFile,readdir,mkdir} from 'node:fs/promises'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
const migrations=fileURLToPath(new URL('../supabase/migrations/',import.meta.url))

async function migrate(q,remote){
 if(remote)await q('select pg_advisory_xact_lock(492712081)')
 await q('create table if not exists public.mockoo_migrations(name text primary key)')
 await q('revoke all on public.mockoo_migrations from public')
 if(remote){
  // Supabase creates these roles. Plain PostgreSQL and Neon may have neither.
  for(const role of ['anon','authenticated']){
   if((await q('select 1 from pg_roles where rolname=$1',[role])).length)
    await q('revoke all on public.mockoo_migrations from '+role)
  }
 }
 for(const name of (await readdir(migrations)).filter(n=>n.endsWith('.sql')).sort()){
  if((await q('select name from public.mockoo_migrations where name=$1',[name])).length)continue
  await q(await readFile(resolve(migrations,name),'utf8'))
  await q('insert into public.mockoo_migrations values($1)',[name])
 }
}

export async function connect({url,directUrl,dir,max=5}){
 let transaction,close
 if(url){
  const {default:postgres}=await import('postgres')
  const options={ssl:'verify-full',prepare:false,connect_timeout:15,onnotice:()=>{}}
  const direct=postgres(directUrl||url,{...options,max:1})
  try{
   await direct.begin(tx=>migrate((sql,args)=>args?tx.unsafe(sql,args):tx.unsafe(sql).simple(),true))
  }finally{await direct.end()}
  const db=postgres(url,{...options,max,idle_timeout:30})
  transaction=fn=>db.begin(tx=>fn((sql,args=[])=>tx.unsafe(sql,args)))
  close=()=>db.end()
 }else{
  const {PGlite}=await import('@electric-sql/pglite')
  if(dir)await mkdir(dir,{recursive:true,mode:0o700})
  const db=new PGlite(dir?resolve(dir,'postgres'):undefined)
  await db.waitReady
  transaction=fn=>db.transaction(tx=>fn(async(sql,args=[])=>sql.includes(';')&&!args.length?(await tx.exec(sql)).at(-1).rows:(await tx.query(sql,args)).rows))
  close=()=>db.close()
  try{await transaction(q=>migrate(q,false))}catch(error){await close();throw error}
 }
 return {close,transaction,run:(user,workspace,fn)=>transaction(async q=>{
  await q('set local role mockoo_app')
  await q('set local search_path=mockoo,pg_catalog')
  await q("select set_config('mockoo.actor',$1,true)",[user])
  const id=workspace||(await q('select bootstrap() id'))[0].id
  const [membership]=await q('select workspace_id,role from memberships where workspace_id=$1 and user_id=actor()',[id])
  if(!membership)throw Error('Workspace access denied')
  return fn(q,membership.workspace_id,membership.role)
 })}
}
