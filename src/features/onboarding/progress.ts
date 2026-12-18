import {workspace} from '../../persistence/client'
import {state as localStorage} from '../../persistence/state'
import {read} from '../settings/preferences'
export type Progress={
 step:number;name:string;usage:string;template:string;art:string
 configured:boolean;targets?:string[];status:'active'|'later'|'complete'
}
export const storageKey=(user:string)=>'mockoo.onboarding.v1:'+user
export function progress(user:string):Progress{
 const initial:Progress={step:0,name:read().name==='Mockoo'?'':read().name,usage:'',template:'',art:'',configured:false,status:'active'}
 try{
 const raw=localStorage.getItem(storageKey(user))
 if(raw){
 const saved=JSON.parse(raw)
 if(Number.isInteger(saved.step)&&saved.step>=0&&saved.step<8)return {...initial,...saved}
 }
 if(workspace&&workspace.role!=='owner')initial.status='complete'
 else if(user==='local'&&Object.keys(localStorage).some(k=>k.startsWith('mockoo.')))initial.status='later'
 }catch{initial.status='later'}
 return initial
}
