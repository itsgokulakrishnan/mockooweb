import {createServer} from 'node:http'
import {api} from './api.mjs'

for(const key of ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','DATABASE_URL']){
 if(!process.env[key])throw Error('Missing '+key)
}
const service=api(process.env)
const server=createServer((req,res)=>service.middleware(req,res,()=>{res.writeHead(404);res.end()}))
server.listen(Number(process.env.PORT||3001),'127.0.0.1')
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>server.close(()=>service.close()))
