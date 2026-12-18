import {readFile,readdir,mkdir} from 'node:fs/promises'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
const migrations=fileURLToPath(new URL('../supabase/migrations/',import.meta.url))
export async function connect({url,dir}){
 let transaction,close
 if(url){
 const {default:postgres}=await import('postgres')
 const db=postgres(url,{ssl:'verify-full',prepare:false,max:5})
 transaction=fn=>db.begin(tx=>fn((sql,args=[])=>tx.unsafe(sql,args)))
 close=()=>db.end()
 }else{
 const {PGlite}=await import('@electric-sql/pglite')
 if(dir)await mkdir(dir,{recursive:true,mode:0o700})
 const db=new PGlite(dir?resolve(dir,'postgres'):undefined)
 await db.waitReady
 transaction=fn=>db.transaction(tx=>fn(async(sql,args=[])=>sql.includes(';')&&!args.length?(await tx.exec(sql)).at(-1).rows:(await tx.query(sql,args)).rows))
 close=()=>db.close()
 }
 await transaction(async q=>{
 if(url)await q('select pg_advisory_xact_lock(492712081)')
 await q('create table if not exists public.mockoo_migrations(name text primary key)')
 await q('revoke all on public.mockoo_migrations from public')
 if(url)await q('revoke all on public.mockoo_migrations from anon,authenticated')
 for(const name of (await readdir(migrations)).filter(n=>n.endsWith('.sql')).sort()){
 if((await q('select name from public.mockoo_migrations where name=$1',[name])).length)continue
 await q(await readFile(resolve(migrations,name),'utf8'))
 await q('insert into public.mockoo_migrations values($1)',[name])
 }
 })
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
