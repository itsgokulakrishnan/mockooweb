import {download} from '../../persistence/client'
import { useEffect, useState } from 'react';
import { FileImage, LoaderCircle } from 'lucide-react';
import { artworkRepository } from './repository';
import type { Artwork } from './types';
export default function ArtworkImage({artwork,original=false}:{artwork:Artwork;original?:boolean}){
 const [url,setUrl]=useState(''),[failed,setFailed]=useState(false);
 useEffect(()=>{let cancelled=false,objectUrl='';setUrl('');setFailed(false);(artwork.revisionFile?download(artwork.revisionFile):original?artworkRepository.original(artwork.id):artworkRepository.preview(artwork.id)).then(blob=>{if(cancelled)return;objectUrl=URL.createObjectURL(blob);setUrl(objectUrl)}).catch(()=>{if(!cancelled)setFailed(true)});return()=>{cancelled=true;if(objectUrl)URL.revokeObjectURL(objectUrl)}},[artwork.id,artwork.updatedAt,original]);
 return failed?<div className="art-image-state"><FileImage size={24}/><span>Preview unavailable</span></div>:url?<img className="art-image" src={url} alt={artwork.name} loading="lazy" onError={()=>setFailed(true)}/>:<div className="art-image-state" aria-label="Loading artwork preview"><LoaderCircle size={20} className="spin"/></div>;
}
