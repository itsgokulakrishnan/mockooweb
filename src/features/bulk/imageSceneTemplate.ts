import {planeRatio,type Scene} from '../scenes/model'
import type {LibraryTemplate} from '../templates/types'

const imageScenePrefix='image-scene:'

export function imageSceneTemplateId(sceneId:string,zoneId:string){
 return imageScenePrefix+sceneId+':'+zoneId
}

export function parseImageSceneTemplateId(id:string){
 if(!id.startsWith(imageScenePrefix))return null
 const [sceneId,zoneId,...rest]=id.slice(imageScenePrefix.length).split(':')
 return sceneId&&zoneId&&!rest.length?{sceneId,zoneId}:null
}

export function imageSceneTemplate(scene:Scene,zoneId:string):LibraryTemplate|null{
 const zone=scene.zones.find(item=>item.id===zoneId)
 if(!zone)return null
 const ratio=planeRatio(zone.corners,scene.width/scene.height)
 const width=Math.max(1,Math.round(ratio>=1?1200*ratio:1200))
 const height=Math.max(1,Math.round(ratio>=1?1200:1200/ratio))
 const frameType=zone.frame==='None'?(zone.thickness?'Canvas':'Frameless'):zone.frame==='Oak'||zone.frame==='Walnut'?'Wood':'Metal'
 return {
  id:imageSceneTemplateId(scene.id,zone.id),name:`${scene.name} · Zone ${scene.zones.indexOf(zone)+1}`,
  category:'Gallery Wall',status:'Ready',width,height,fileSize:0,fileName:scene.name+'.scene',
  frameType,smartObjectCount:1,
  smartObjects:[],detection:'complete',matchingRules:[],createdAt:scene.createdAt,
  updatedAt:scene.updatedAt,scene:null,sample:true,imageScene:{sceneId:scene.id,zoneId:zone.id}
 }
}
