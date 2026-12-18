const {createCanvas}=require('@napi-rs/canvas'),psd=require('ag-psd'),fs=require('fs')
const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'mockoo-live-'))
module.exports=dir
psd.initializeCanvas(createCanvas)
function block(w,h,color){let c=createCanvas(w,h),g=c.getContext('2d');g.fillStyle=color;g.fillRect(0,0,w,h);return c}
let canvas=block(1200,900,'#deb888'),layers=[{name:'Wall',canvas}],linkedFiles=[]
for(let i=0;i<2;i++){
let id=crypto.randomUUID(),x=100+i*600,inner=block(400,600,'#dddddd')
linkedFiles.push({id,name:'insert'+i+'.psd',type:'8BPS',creator:'8BIM',data:psd.writePsdUint8Array({width:400,height:600,canvas:inner,children:[{name:'Placeholder',canvas:inner}]})})
const layer={name:'Insert '+i,left:x,top:150,canvas:inner,placedLayer:{id,placed:crypto.randomUUID(),type:'raster',width:400,height:600,transform:[x,150,x+400,150,x+400,750,x,750],nonAffineTransform:[x,150,x+400,200,x+400,700,x,750]}}
layers.push({name:'Frame '+i,children:[layer]})
}
layers.push({name:'Lighting',left:0,top:410,canvas:block(1200,80,'#000000'),opacity:0.3})
fs.writeFileSync(dir+'/scene.psd',psd.writePsdBuffer({width:1200,height:900,canvas,children:layers,linkedFiles}))
const art=block(400,600,'#f02010'),ctx=art.getContext('2d');ctx.fillStyle='#1050ee';ctx.fillRect(200,0,200,600)
fs.writeFileSync(dir+'/art.png',art.toBuffer('image/png'))
