// Build the input PSD only. Photopea performs all replacement and export operations.
const {createCanvas,loadImage}=require('@napi-rs/canvas')
const {initializeCanvas,writePsdBuffer}=require('ag-psd')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
initializeCanvas(createCanvas)
const left=269,top=174,w=550,h=712
const rect=[left,top,left+w,top,left+w,top+h,left,top+h]
const sheet=()=>createCanvas(w,h).getContext('2d')
async function create(){
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'mockoo-oak-'))
 const room=await loadImage(path.resolve(__dirname,'../../public/studio-oak.png'))
 const {width,height}=room
 const base=createCanvas(width,height)
 base.getContext('2d').drawImage(room,0,0)
 const paper=sheet()
 paper.drawImage(room,-left,-top)
 const id=crypto.randomUUID()
 const embedded=writePsdBuffer({width:w,height:h,canvas:paper.canvas,children:[{name:'Cotton rag',canvas:paper.canvas}]})
 const print={hidden:true,name:'Fine art print',left,top,canvas:paper.canvas,placedLayer:{id,placed:crypto.randomUUID(),type:'raster',width:w,height:h,transform:rect,nonAffineTransform:rect}}
 const glass=sheet(),shadow=sheet(),texture=sheet()
 glass.fillStyle='white'
 glass.beginPath();glass.moveTo(218,0);glass.lineTo(302,0);glass.lineTo(0,435);glass.lineTo(0,316);glass.fill()
 const shade=shadow.createLinearGradient(0,0,22,0)
 shade.addColorStop(0,'#24180a');shade.addColorStop(1,'#ffffff')
 shadow.fillStyle=shade;shadow.fillRect(0,0,w,h)
 let seed=37
 for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2){
 seed=(1664525*seed+1013904223)>>>0
 texture.fillStyle=seed>2147483648?'#ffffff':'#000000'
 texture.fillRect(x,y,2,2)
 }
 const children=[{name:'Oak and plaster',canvas:base},{name:'Framed print',children:[
 print,{name:'Paper grain',canvas:texture.canvas,left,top,blendMode:'overlay',opacity:.065},
 {name:'Recess shadow',canvas:shadow.canvas,left,top,blendMode:'multiply',opacity:.55},
 {name:'Window reflection',canvas:glass.canvas,left,top,blendMode:'screen',opacity:.16}]}]
 const merged=createCanvas(width,height).getContext('2d')
 merged.drawImage(base,0,0)
 for(const layer of children[1].children.slice(1)){
 merged.globalCompositeOperation=layer.blendMode;merged.globalAlpha=layer.opacity;merged.drawImage(layer.canvas,left,top)
 }
 fs.writeFileSync(dir+'/scene.psd',writePsdBuffer({width,height,canvas:merged.canvas,children,linkedFiles:[{id,name:'Print.psd',type:'8BPS',creator:'8BIM',data:embedded}]}))
 const art=createCanvas(w*3,h*3),g=art.getContext('2d')
 g.scale(3*w/432,3*h/564)
 g.fillStyle='#143e50';g.fillRect(0,0,432,564)
 g.fillStyle='#f4d6a5';g.fillRect(20,20,392,524)
 g.fillStyle='#d2512e';g.beginPath();g.arc(286,173,82,0,Math.PI*2);g.fill()
 for(const [color,y,a,b] of [['#c18356',298,180,392],['#7e8866',320,472,130],['#346764',398,222,484],['#143e50',434,572,308]]){
 g.fillStyle=color;g.beginPath();g.moveTo(20,y);g.bezierCurveTo(190,a,309,b,412,y-24);g.lineTo(412,544);g.lineTo(20,544);g.fill()
 }
 fs.writeFileSync(dir+'/art.png',art.toBuffer('image/png'))
 return dir
}
async function check(ctx,dir,jpg){
 assert.equal(ctx.canvas.width,1122);assert.equal(ctx.canvas.height,1402)
 const room=await loadImage(path.resolve(__dirname,'../../public/studio-oak.png'))
 const original=createCanvas(1122,1402).getContext('2d');original.drawImage(room,0,0)
 const data=ctx.getImageData(0,0,1122,1402).data,ref=original.getImageData(0,0,1122,1402).data
 let error=0,n=0
 for(let y=0;y<1402;y++)for(let x=0;x<1122;x++){
 if(x>=269&&x<819&&y>=174&&y<886)continue
 const i=4*(1122*y+x)
 for(let c=0;c<3;c++){error+=Math.abs(data[i+c]-ref[i+c]);n++}
 }
 // Independent landmarks on the wood rails and within all four corners of the opening.
 for(const [x,y] of [[250,330],[405,148],[571,902],[831,556]]){
 const i=4*(y*1122+x)
 assert(Math.abs(data[i]-ref[i])<(jpg?22:1),'Print overlaps the wood frame')
 }
 for(const x of [280,807])for(const y of [189,870])assert(data[4*(y*1122+x)]<55,'Print misses a corner')
 const channel=(x,y,c=0)=>data[4*((y+top)*1122+x+left)+c]
 const mean=(x,y,c=0)=>Array.from({length:100},(_,i)=>channel(x+i%10,y+Math.floor(i/10),c)).reduce((a,b)=>a+b)/100
 const reflection=mean(178,100,2)-mean(110,100,2)
 const shadow=mean(14,90,2)-mean(1,90,2)
 const grain=new Set(Array.from({length:60},(_,i)=>channel(46+i,88,2)))
 console.log({outsideMeanError:error/n,reflection,shadow,grainLevels:grain.size})
 assert(error/n<(jpg?4:0.001),'Room lighting or frame changed')
 assert(mean(363,215)>190&&mean(363,215,2)<70,'Sun missing')
 assert(mean(195,648)<50&&mean(195,648,2)>60,'Mountain missing')
 assert(reflection>7&&shadow>11,'Glass or frame shadow missing')
 if(!jpg)assert(grain.size>=2&&Math.max(...grain)-Math.min(...grain)>7,'Grain missing')
}
module.exports={create,check}
