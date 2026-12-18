import {defineConfig,loadEnv} from 'vite'
import react from '@vitejs/plugin-react'
import {api} from './server/api.mjs'
export default defineConfig(({mode})=>({
 server:{cors:false,fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/.mockoo/**','**/server/**']},watch:{ignored:['**/.mockoo/**']}},
 plugins:[react(),{name:'mockoo-db',configureServer(server){
 const db=api(loadEnv(mode,process.cwd(),''),true)
 server.middlewares.use(db.middleware)
 server.httpServer?.once('close',()=>void db.close())
 }}]
}))
