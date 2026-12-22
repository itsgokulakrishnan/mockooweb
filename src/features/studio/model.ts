import type { Category, LibraryTemplate, Orientation } from '../templates/types';
export type FitMode = 'Cover'|'Contain'|'Stretch'|'Original Size';
export type BackgroundRatio = 'original'|'portrait'|'square'|'landscape';
export type PsdLayer = {contentSize?:{width:number;height:number};id:string; name:string; kind:'group'|'smart-object'|'pixel'|'fill'|'effect'; visible:boolean; editableVisibility:boolean; editableColor?:boolean; bounds?:{x:number;y:number;width:number;height:number}; children?:PsdLayer[]};
export interface StudioDocument {source:'sample'|'photopea'; layers:PsdLayer[]; originalPreviewUrl?:string}
export interface Placement {alignment?:string;fit:FitMode;x:number;y:number;scale:number;rotation:number}
export interface StudioConfig {
 version:1; name:string;category:Category;targetIds:string[];placements:Record<string,Placement>;
 visibility:Record<string,boolean>;colors:Record<string,string>;backgroundLayerId?:string;
 artwork?:{name:string;dataUrl:string;width:number;height:number};
 matching:{enabled:boolean;productType:string;tags:string;tagMode:'any'|'all';orientation:Orientation|'Any';priority:number};
 output:{width:number;height:number;format:'PNG'|'JPEG'|'WebP';quality:number;lockRatio:boolean;backgroundRatio?:BackgroundRatio};
 savedAt?:string;
}
export const defaultPlacement:Placement={fit:'Cover',x:0,y:0,scale:100,rotation:0};
export function flattenLayers(layers:PsdLayer[]):PsdLayer[]{return layers.flatMap(l=>[l,...flattenLayers(l.children||[])])}
export function detectBackgroundLayer(layers:PsdLayer[]){
 const fullCanvas=flattenLayers(layers).filter(layer=>(layer.kind==='pixel'||layer.kind==='smart-object')&&layer.bounds&&layer.bounds.x<=2&&layer.bounds.y<=2&&layer.bounds.width>=96&&layer.bounds.height>=96)
 return fullCanvas.find(layer=>/background|backdrop|(?:^|[\s_-])bg(?:$|[\s_-])/i.test(layer.name))?.id
}
export function backgroundCanvasSize(width:number,height:number,ratio:BackgroundRatio){
 const aspect=ratio==='portrait'?4/5:ratio==='square'?1:ratio==='landscape'?4/3:width/height
 if(ratio==='original')return {width,height}
 if(aspect>=width/height)return {width:Math.ceil(height*aspect),height}
 return {width,height:Math.ceil(width/aspect)}
}
export function getStudioDocument(t:LibraryTemplate):StudioDocument {
 if(t.studioDocument)return t.studioDocument;
 if(!t.sample)return {source:'photopea',layers:[]};
 const count=t.smartObjectCount||1;
 const bounds=t.scene===3||t.scene===8?[{x:28.4,y:12.6,width:18.1,height:38.8},{x:49.4,y:16.7,width:21.9,height:25.7},{x:50.2,y:46.4,width:14.8,height:29}]:t.scene===4?[{x:34.5,y:18.1,width:33,height:62.6}]:t.scene===1||t.scene===7?[{x:41.1,y:11.4,width:20.6,height:40.7}]:t.scene===2?[{x:35.8,y:11.7,width:22,height:41.9},{x:61.1,y:22.4,width:15,height:29.8}]:t.scene===5?[{x:40,y:35,width:20,height:35}]:[{x:39.2,y:10.5,width:23.1,height:44.5},{x:65.5,y:21,width:13.4,height:26.9}];
 return {source:'sample',layers:[{id:'artwork-group',name:'Artwork & frames',kind:'group',visible:true,editableVisibility:true,children:Array.from({length:count},(_,i)=>({id:`artwork-${i+1}`,name:`Your artwork ${String(i+1).padStart(2,'0')}`,kind:'smart-object' as const,visible:true,editableVisibility:true,bounds:bounds[i]||bounds[0]}))},{id:'frame',name:'Frame colour',kind:'fill',visible:true,editableVisibility:false,editableColor:true},{id:'effects',name:'Shadows & lighting',kind:'group',visible:true,editableVisibility:false,children:[{id:'shadow',name:'Original shadows',kind:'effect',visible:true,editableVisibility:false},{id:'texture',name:'Texture & reflections',kind:'effect',visible:true,editableVisibility:false}]},{id:'background',name:'Scene background',kind:'fill',visible:true,editableVisibility:true,editableColor:true}]};
}
export function initialConfig(t:LibraryTemplate):StudioConfig {
 return structuredClone(t.studioDraft||t.studioConfig||{version:1,name:t.name,category:t.category,targetIds:[],placements:{},visibility:{},colors:{frame:'#9d805e',background:'#e4dfd4'},matching:{enabled:false,productType:'',tags:'',tagMode:'any',orientation:'Any',priority:10},output:{width:t.width,height:t.height,format:'PNG',quality:90,lockRatio:true}});
}
export function visibleLayers(layers:PsdLayer[],visibility:StudioConfig['visibility']){
 const ids=new Set<string>()
 function visit(layer:PsdLayer){
 if(!(visibility[layer.id]??layer.visible))return
 ids.add(layer.id)
 layer.children?.forEach(visit)
 }
 layers.forEach(visit)
 return ids
}
export function validateConfig(config:StudioConfig,document:StudioDocument,mode:'draft'|'save'|'render'):string[] {
 const errors:string[]=[];
 if(!config.name.trim())errors.push('Enter a template name.');
 if(!Number.isInteger(config.output.width)||!Number.isInteger(config.output.height)||config.output.width<64||config.output.height<64||config.output.width>12000||config.output.height>12000)errors.push('Output dimensions must be whole numbers between 64 and 12,000 pixels.');
 if(config.output.width*config.output.height>60000000)errors.push('Output must not exceed 60 megapixels.');
 if(!Number.isFinite(config.output.quality)||config.output.quality<1||config.output.quality>100)errors.push('Output quality must be between 1 and 100.');
 if(config.backgroundLayerId&&!flattenLayers(document.layers).some(layer=>layer.id===config.backgroundLayerId&&(layer.kind==='pixel'||layer.kind==='smart-object')))errors.push('Choose a detected image layer for the background.');
 if(config.output.backgroundRatio&&config.output.backgroundRatio!=='original'){
  const background=flattenLayers(document.layers).find(layer=>layer.id===config.backgroundLayerId&&(layer.kind==='pixel'||layer.kind==='smart-object'))
  if(!background)errors.push('Select the PSD background image layer before choosing a background ratio.');
  else if(!visibleLayers(document.layers,config.visibility).has(background.id))errors.push('Show the selected background image layer before choosing a background ratio.');
 }
 const ids=new Set(flattenLayers(document.layers).filter(l=>l.kind==='smart-object').map(l=>l.id));
 if(mode!=='draft'&&document.source==='photopea'){
 const visible=visibleLayers(document.layers,config.visibility)
 for(const layer of flattenLayers(document.layers)){
 if(config.targetIds.includes(layer.id)&&!visible.has(layer.id))errors.push('Show “'+layer.name+'” and its parent groups before using it for replacement.')
 }
 }
 if(mode!=='draft'&&!config.targetIds.length)errors.push('Select at least one smart object for artwork replacement.');
 if(config.targetIds.some(id=>!ids.has(id)))errors.push('Selected smart objects are missing from this document. Detect the PSD layers again.');
 for(const id of config.targetIds){const p=config.placements[id]||defaultPlacement;if(![p.x,p.y,p.scale,p.rotation].every(Number.isFinite)||Math.abs(p.x)>100||Math.abs(p.y)>100||p.scale<1||p.scale>400||Math.abs(p.rotation)>180)errors.push('Artwork transforms must use valid position, scale, and rotation values.');}
 if(config.matching.enabled&&!config.matching.productType.trim()&&!config.matching.tags.trim())errors.push('Add a product type or tag for automatic Shopify matching.');
 if(!Number.isInteger(config.matching.priority)||config.matching.priority<0||config.matching.priority>100)errors.push('Matching priority must be a whole number from 0 to 100.');
 if(mode==='render'&&!config.artwork)errors.push('Upload the artwork image you want placed in the selected smart object before testing a render.');
 return [...new Set(errors)];
}
