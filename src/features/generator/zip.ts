import {bytesOf,StoredImage,type ImageFile} from '../../persistence/files'
// Small ZIP32 writer using STORE (lossless, no recompression of rendered images).
const table=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
export function crc32(bytes:Uint8Array){let crc=0xffffffff;for(const byte of bytes)crc=table[(crc^byte)&255]^(crc>>>8);return (crc^0xffffffff)>>>0}
export async function buildZip(files:{name:string;blob:ImageFile}[], preserveFolders=false):Promise<Blob>{
 if(!files.length)throw new Error('Generate at least one mockup before downloading a ZIP.');
 if(files.length>65535||files.reduce((size,file)=>size+file.blob.size,0)>512*1024*1024)throw new Error('This ZIP exceeds the 512 MB browser download limit. Download smaller selections.');
 const parts:BlobPart[]=[],directory:BlobPart[]=[],names=new Set<string>();let offset=0,dirSize=0;
 for(const file of files){const base=preserveFolders?file.name.replaceAll('\\','/').split('/').filter(part=>part&&part!=='.'&&part!=='..').map(part=>part.replace(/[<>:\x00-\x1f]/g,'-')).join('/'):file.name.replace(/[/\\]/g,'-');let filename=base,index=2;while(names.has(filename))filename=base.replace(/(\.[^.]+)?$/,`-${index++}$1`);names.add(filename);const name=new TextEncoder().encode(filename),bytes=new Uint8Array(await file.blob.arrayBuffer()),crc=crc32(bytes);if(name.length>65535)throw new Error('An output filename is too long.');
  const header=new Uint8Array(30+name.length),h=new DataView(header.buffer);h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x800,true);h.setUint16(12,0x21,true);h.setUint32(14,crc,true);h.setUint32(18,bytes.length,true);h.setUint32(22,bytes.length,true);h.setUint16(26,name.length,true);header.set(name,30);parts.push(header,bytes);
  const central=new Uint8Array(46+name.length),c=new DataView(central.buffer);c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x800,true);c.setUint16(14,0x21,true);c.setUint32(16,crc,true);c.setUint32(20,bytes.length,true);c.setUint32(24,bytes.length,true);c.setUint16(28,name.length,true);c.setUint32(42,offset,true);central.set(name,46);directory.push(central);offset+=header.length+bytes.length;dirSize+=central.length;
 }
 const end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,dirSize,true);e.setUint32(16,offset,true);return new Blob([...parts,...directory,end],{type:'application/zip'});
}
export function downloadBlob(blob:ImageFile,filename:string){if(blob instanceof StoredImage){void bytesOf(blob).then(b=>downloadBlob(b,filename)).catch(e=>window.alert(String(e)));return}
 const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),10000)}
