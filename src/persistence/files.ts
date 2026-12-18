import {download} from './client'

export type ImageFile=Blob|StoredImage
export class StoredImage {
 constructor(readonly id:string,readonly size:number){}
 async arrayBuffer(){return (await download(this.id)).arrayBuffer()}
}
export const bytesOf=(image:ImageFile)=>image instanceof StoredImage?download(image.id):Promise.resolve(image)
