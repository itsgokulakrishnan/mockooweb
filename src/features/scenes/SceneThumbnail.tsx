import {useEffect,useState} from 'react'
import type {Scene} from './model'
import {sceneFile} from './repository'

export default function SceneThumbnail({scene}:{scene:Scene}){
 const [url,setUrl]=useState('')
 useEffect(()=>{
  let live=true,source=''
  sceneFile(scene.thumbnail).then(blob=>{if(live){source=URL.createObjectURL(blob);setUrl(source)}}).catch(()=>{if(live)setUrl('missing')})
  return()=>{live=false;if(source)URL.revokeObjectURL(source)}
 },[scene.thumbnail])
 return url==='missing'?<span>Image unavailable</span>:url?<img src={url} alt={scene.name}/>:null
}
