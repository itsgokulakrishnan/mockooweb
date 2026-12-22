import { describe, expect, it } from 'vitest';
import { MAX_PSD_BYTES, parsePsdHeader, validatePsdFile } from '../src/features/templates/psd';
import { aspectRatio, orientationOf } from '../src/features/templates/types';
export function psdFixture(width=4000,height=3000) {
 const bytes=new ArrayBuffer(42),view=new DataView(bytes);
 view.setUint32(0,0x38425053);view.setUint16(4,1);view.setUint16(12,3);view.setUint32(14,height);view.setUint32(18,width);view.setUint16(22,8);view.setUint16(24,3);return bytes;
}
describe('PSD import validation',()=>{
 it('reads dimensions and accepts PSD and PSDT extensions',()=>{expect(parsePsdHeader(psdFixture())).toEqual({width:4000,height:3000});expect(()=>validatePsdFile('ART.PSD',42)).not.toThrow();expect(()=>validatePsdFile('Template.PsDt',42)).not.toThrow()});
 it('accepts files larger than 100 MB and rejects files over the supported maximum',()=>{expect(MAX_PSD_BYTES).toBe(500*1024*1024);expect(()=>validatePsdFile('large.psd',100*1024*1024+1)).not.toThrow();expect(()=>validatePsdFile('huge.psd',MAX_PSD_BYTES+1)).toThrow('500 MB')});
 it('rejects incorrect extensions and empty files',()=>{expect(()=>validatePsdFile('image.png',42)).toThrow('Only Photoshop (.psd or .psdt)');expect(()=>validatePsdFile('empty.psdt',0)).toThrow('incomplete')});
 it('rejects disguised files, unsupported versions, and invalid dimensions',()=>{expect(()=>parsePsdHeader(new ArrayBuffer(26))).toThrow('signature');const psb=psdFixture();new DataView(psb).setUint16(4,2);expect(()=>parsePsdHeader(psb)).toThrow('signature');expect(()=>parsePsdHeader(psdFixture(0,200))).toThrow('dimensions');expect(()=>parsePsdHeader(psdFixture(30001,200))).toThrow('dimensions')});
 it('rejects damaged headers, bit depths, and color modes',()=>{const bytes=psdFixture(),view=new DataView(bytes);view.setUint8(6,1);expect(()=>parsePsdHeader(bytes)).toThrow('damaged');view.setUint8(6,0);view.setUint16(22,7);expect(()=>parsePsdHeader(bytes)).toThrow('bit depth');view.setUint16(22,8);view.setUint16(24,6);expect(()=>parsePsdHeader(bytes)).toThrow('color mode')});
 it('derives accurate ratios and orientation',()=>{expect(aspectRatio(4500,3000)).toBe('3:2');expect(orientationOf({width:3000,height:4000})).toBe('Portrait');expect(orientationOf({width:3000,height:3000})).toBe('Square');expect(orientationOf({width:4000,height:3000})).toBe('Landscape')});
});
