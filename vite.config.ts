import {defineConfig,loadEnv,type PreviewServer,type ViteDevServer} from 'vite'
import react from '@vitejs/plugin-react'
import {api} from './server/api.mjs'
export default defineConfig(({mode})=>{
 const env=loadEnv(mode,process.cwd(),'')
 function install(server:ViteDevServer|PreviewServer){
  const db=api(env,true)
  server.middlewares.use(db.middleware)
  server.httpServer?.once('close',()=>void db.close())
 }
 return {
  server:{cors:false,fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/.mockoo/**','**/server/**']},watch:{ignored:['**/.mockoo/**']}},
  preview:{cors:false},
  plugins:[react(),{name:'mockoo-db',configureServer:mode==='browser'?undefined:install,configurePreviewServer:install}]
 }
})
