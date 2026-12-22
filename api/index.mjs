import {api} from '../server/api.mjs'

let service

export default async function handler(req,res){
 const current=new URL(req.url,'https://mockoo.invalid')
 const route=current.searchParams.get('__mockoo_path')||''
 if(!/^(?:data\/[\w-]+|integrations\/(?:drive|shopify)(?:\/[\w-]+)?)$/.test(route)){
  res.statusCode=404
  res.end('Not found')
  return
 }
 current.searchParams.delete('__mockoo_path')
 req.url='/api/'+route+(current.search?'?'+current.searchParams.toString():'')
 service??=api(process.env)
 await service.middleware(req,res,()=>{
  res.statusCode=404
  res.end('Not found')
 })
}
