import {api} from '../server/api.mjs'

let service

export default async function handler(req,res){
 service??=api(process.env)
 await service.middleware(req,res,()=>{
  res.statusCode=404
  res.end('Not found')
 })
}
