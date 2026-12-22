import {withEditor,type PhotopeaEditor} from './bridge'
import {configFingerprint,type PsdRenderer} from './renderer'
import {defaultPlacement,flattenLayers,validateConfig,type Placement,type PsdLayer,type StudioDocument} from './model'
import {parsePsdHeader} from '../templates/psd'
import {imageFormat} from '../artworks/import'
import {encodeImageCanvas} from '../../persistence/imageEncoding'

async function inspectTree(editor:PhotopeaEditor,source:Blob){
 const size=parsePsdHeader(await source.slice(0,26).arrayBuffer())
 const {value}=await editor.script('Read PSD layers',`
 var d=app.activeDocument,w=px(d.width),h=px(d.height)
 if(app.documents.length!==1||w!==${size.width}||h!==${size.height})throw Error("PSD did not open at its original dimensions.")
 function walk(parent,prefix){
 var rows=[]
 for(var i=0;i<parent.layers.length;i++){
 var l=parent.layers[i],id=prefix+i,group=l.typename==="LayerSet",smart=l.kind===LayerKind.SMARTOBJECT
 var row={id:id,name:l.name,kind:group?"group":smart?"smart-object":"pixel",visible:l.visible,editableVisibility:true}
 if(group)row.children=walk(l,id+".")
 if(smart){var b=l.bounds;row.bounds={x:px(b[0])*100/w,y:px(b[1])*100/h,width:(px(b[2])-px(b[0]))*100/w,height:(px(b[3])-px(b[1]))*100/h}}
 rows.push(row)
 }
 return rows
 }
 return walk(d,"")
 `)
 if(!Array.isArray(value)||!value.length)throw Error('No readable PSD layers found.')
 if(flattenLayers(value).some(layer=>!/^\d+(\.\d+)*$/.test(layer.id)))throw Error('Invalid layer path returned by Photopea.')
 return {source:'photopea',layers:value} as StudioDocument
}
async function openObject(editor:PhotopeaEditor,id:string){
 if(!/^\d+(\.\d+)*$/.test(id))throw Error('Invalid smart object path.')
 await editor.script('Open smart object '+id,`
 var l=layer("${id}")
 if(l.kind!==LayerKind.SMARTOBJECT)throw Error("Layer is no longer a smart object.")
 app.activeDocument.activeLayer=l
 executeAction(stringIDToTypeID("placedLayerEditContents"),undefined,DialogModes.NO)
 `)
 const {value}=await editor.script('Measure smart object '+id,`
 if(app.documents.length!==2)throw Error("Embedded contents unavailable. Embed linked assets in Photoshop first.")
 return [px(app.activeDocument.width),px(app.activeDocument.height)]
 `)
 if(!Array.isArray(value)||!value.every(Number.isInteger)||value.length!==2||Math.min(...value)<1||value[0]*value[1]>60000000)throw Error('Unsupported smart object dimensions.')
 return {width:value[0],height:value[1]}
}
async function closeObject(editor:PhotopeaEditor){
 await editor.script('Return to PSD',`
 if(app.documents.length!==2)throw Error("Unexpected document stack.")
 app.activeDocument.close(SaveOptions.DONOTSAVECHANGES)
 if(app.documents.length!==1)throw Error("Could not return to the parent PSD.")
 `)
}
async function composite(editor:PhotopeaEditor){
 const {image}=await editor.script('Export PSD composite',`
 if(app.documents.length!==1)throw Error("Parent PSD is not active.")
 app.activeDocument.saveToOE("png")
 `)
 if(!image||imageFormat(image.slice(0,16))!=='PNG')throw Error('Photopea returned no valid PNG composite.')
 return createImageBitmap(new Blob([image],{type:'image/png'}))
}
async function fitBackground(editor:PhotopeaEditor,layerId:string,width:number,height:number){
 if(!/^\d+(\.\d+)*$/.test(layerId))throw Error('Invalid background image layer path.')
 await editor.script('Adapt background image to canvas',`
 var d=app.activeDocument,l=layer("${layerId}")
 if((l.kind!==LayerKind.PIXEL&&l.kind!==LayerKind.SMARTOBJECT)||!l.visible)throw Error("The selected background image layer is unavailable.")
 if(l.isBackgroundLayer)l.isBackgroundLayer=false
 d.resizeCanvas(UnitValue(${width},"px"),UnitValue(${height},"px"),AnchorPosition.MIDDLECENTER)
 var b=l.bounds,lw=px(b[2])-px(b[0]),lh=px(b[3])-px(b[1])
 if(lw<=0||lh<=0)throw Error("The selected background image has no visible pixels.")
 var scale=Math.max(${width}/lw,${height}/lh)
 if(scale>1.0001)l.resize(scale*100,scale*100,AnchorPosition.MIDDLECENTER)
 b=l.bounds
 l.translate(${width}/2-(px(b[0])+px(b[2]))/2,${height}/2-(px(b[1])+px(b[3]))/2)
 `)
}
function canvas(width:number,height:number){
 const el=document.createElement('canvas');el.width=width;el.height=height
 const ctx=el.getContext('2d')
 if(!ctx)throw Error('Insufficient browser memory for this resolution.')
 ctx.imageSmoothingQuality='high'
 return ctx
}
function encode(ctx:CanvasRenderingContext2D,mime='image/png',quality=1,optimize=true){
 const format=mime==='image/jpeg'?'JPEG':mime==='image/webp'?'WebP':'PNG'
 return encodeImageCanvas(ctx.canvas,format,quality*100,optimize)
}
async function artboard(art:HTMLImageElement,w:number,h:number,p:Placement){
 const ctx=canvas(w,h),sx=w/art.naturalWidth,sy=h/art.naturalHeight
 const factor=p.fit==='Original Size'?1:p.fit==='Cover'?Math.max(sx,sy):Math.min(sx,sy)
 const width=(p.fit==='Stretch'?w:art.naturalWidth*factor)*p.scale/100
 const height=(p.fit==='Stretch'?h:art.naturalHeight*factor)*p.scale/100
 const x=p.alignment==='left'?0:p.alignment==='right'?1:.5
 const y=p.alignment==='top'?0:p.alignment==='bottom'?1:.5
 ctx.translate((w-width)*x+width/2+p.x*w/100,(h-height)*y+height/2+p.y*h/100)
 ctx.rotate(p.rotation*Math.PI/180)
 ctx.drawImage(art,-width/2,-height/2,width,height)
 return (await encode(ctx,'image/png',1,false)).arrayBuffer()
}
export const photopea:PsdRenderer={
 // This adapter needs no account. Each job negotiates a fresh iframe session.
 get connected(){return typeof document!=='undefined'&&typeof window.postMessage==='function'},capacity:1,
 inspect(source,signal){return withEditor(source,signal,async editor=>{
 const doc=await inspectTree(editor,source)
 for(const l of flattenLayers(doc.layers).filter(l=>l.kind==='smart-object')){
 l.contentSize=await openObject(editor,l.id);await closeObject(editor)
 }
 const bitmap=await composite(editor)
 const scale=Math.min(1,1400/Math.max(bitmap.width,bitmap.height))
 const ctx=canvas(Math.max(1,Math.round(bitmap.width*scale)),Math.max(1,Math.round(bitmap.height*scale)))
 ctx.drawImage(bitmap,0,0,ctx.canvas.width,ctx.canvas.height);bitmap.close()
 doc.originalPreviewUrl=ctx.canvas.toDataURL('image/webp',.9)
 return doc
 })},
 async render({source,config,optimizeOutput=true},progress,signal){
 progress({stage:'opening',percent:0})
 return withEditor(source,signal,async editor=>{
 progress({stage:'detecting',percent:12})
 const doc=await inspectTree(editor,source)
 const errors=validateConfig(config,doc,'render')
 if(errors.length)throw Error(errors.join(' '))
 if(config.output.backgroundRatio&&config.output.backgroundRatio!=='original'){
  const sourceSize=parsePsdHeader(await source.slice(0,26).arrayBuffer())
  if(config.output.width<sourceSize.width||config.output.height<sourceSize.height)throw Error('The selected background ratio must keep the full original PSD canvas so its frame is not cropped.')
 }
 const art=new Image()
 if(!config.artwork?.dataUrl.startsWith('data:image/'))throw Error('Missing artwork image.')
 art.src=config.artwork.dataUrl;await art.decode()
 for(const [index,id] of config.targetIds.entries()){
 progress({stage:'replacing',percent:20+Math.floor(index/config.targetIds.length*60)})
 const {width,height}=await openObject(editor,id)
 const bytes=await artboard(art,width,height,config.placements[id]||defaultPlacement)
 await editor.command('Load replacement artwork',bytes)
 const {value:origin}=await editor.script('Copy replacement pixels',`
 var d=app.activeDocument
 if(app.documents.length!==3||px(d.width)!==${width}||px(d.height)!==${height})throw Error("Artwork did not open correctly.")
 var bounds=d.activeLayer.bounds,origin=[px(bounds[0]),px(bounds[1])]
 if(px(bounds[2])<=origin[0]||px(bounds[3])<=origin[1])throw Error("Artwork is outside the replacement area.")
 d.selection.selectAll();d.selection.copy();d.close(SaveOptions.DONOTSAVECHANGES)
 return origin
 `)
 if(!Array.isArray(origin)||origin.length!==2||!origin.every(Number.isFinite))throw Error('Cannot locate artwork pixels.')
 await editor.script('Update smart object '+id,`
 if(app.documents.length!==2)throw Error("Unexpected target document.")
 var d=app.activeDocument,n=d.layers.length
 for(var i=0;i<n;i++)d.layers[i].visible=false
 d.paste()
 if(d.layers.length<=n)throw Error("Artwork paste failed.")
 var b=d.activeLayer.bounds,dx=${origin[0]}-px(b[0]),dy=${origin[1]}-px(b[1])
 if(dx||dy)d.activeLayer.translate(dx,dy)
 d.activeLayer.visible=true
 d.save()
 `)
 await closeObject(editor)
 }
 const changes=flattenLayers(doc.layers).filter(l=>typeof config.visibility[l.id]==='boolean').map(l=>'layer("'+l.id+'").visible='+config.visibility[l.id]).join(';')
 if(changes)await editor.script('Apply layer visibility',changes)
 if(config.output.backgroundRatio&&config.output.backgroundRatio!=='original'){
  if(!config.backgroundLayerId)throw Error('Select the PSD background image layer before choosing a background ratio.')
  await fitBackground(editor,config.backgroundLayerId,config.output.width,config.output.height)
 }
 progress({stage:'exporting',percent:85})
 const bitmap=await composite(editor)
 const {width,height,quality,format}=config.output
 const ctx=canvas(width,height)
 if(format==='JPEG'){ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height)}
 ctx.drawImage(bitmap,0,0,width,height);bitmap.close()
 const mimeType='image/'+format.toLowerCase()
 const image=await encode(ctx,mimeType,quality/100,optimizeOutput)
 const decoded=await createImageBitmap(image)
 const valid=decoded.width===width&&decoded.height===height;decoded.close()
 if(!valid)throw Error('Output dimensions differ from the requested resolution.')
 signal.throwIfAborted();progress({stage:'exporting',percent:100})
 return {image,mimeType,configFingerprint:configFingerprint(config),warnings:[]}
 })
 }
}
