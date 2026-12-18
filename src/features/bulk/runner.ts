import type { BulkJob } from './model';
import type { GeneratedMockup } from '../generator/model';
import type { RenderProgress } from '../studio/renderer';
// Browser executor. A server worker adapter must supply durable leases and cancellation
// acknowledgements before jobs can safely run outside this browser session.
export interface BatchControl {pause:boolean;controller:AbortController}
export async function runBatch(jobs:BulkJob[],control:BatchControl,render:(job:BulkJob,progress:(p:RenderProgress)=>void,signal:AbortSignal)=>Promise<GeneratedMockup>,commit:(job:BulkJob,output:GeneratedMockup)=>Promise<void>,update:(jobs:BulkJob[])=>void,limit=1){
 const current=jobs.map(j=>({...j}));
 const emit=()=>update(current.map(j=>({...j})));
 const queue=current.values()
 async function worker(){
 for(const job of queue){
  if(control.controller.signal.aborted||control.pause)break;
  if(job.status!=='pending')continue;
  job.status='processing';job.stage='Opening PSD';job.percent=null;delete job.error;emit();
  const local=new AbortController();const abort=()=>local.abort(control.controller.signal.reason);control.controller.signal.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(()=>local.abort(new Error('Render timed out after 120 seconds. Retry after checking the renderer.')),120000);
  let rejectOnAbort:()=>void=()=>{};
  try{
   const interrupted=new Promise<never>((_,reject)=>{rejectOnAbort=()=>reject(local.signal.reason||new Error('Generation cancelled.'));local.signal.addEventListener('abort',rejectOnAbort,{once:true});if(local.signal.aborted)rejectOnAbort()});
   const output=await Promise.race([render(job,p=>{if(!local.signal.aborted&&job.status==='processing'){job.stage=p.stage;job.percent=p.percent;emit()}},local.signal),interrupted]);
   local.signal.throwIfAborted();
   // Commit verified bytes before acknowledging completion. A cancellation during the
   // commit preserves the completed output; no successful work is silently discarded.
   await commit(job,output);job.status='complete';job.stage='Saved';job.percent=100;job.outputId=output.id;
  }catch(error){job.status=control.controller.signal.aborted?'cancelled':'failed';job.stage=job.status==='failed'?'Failed':'Cancelled';job.percent=null;job.error=error instanceof Error?error.message:'Generation failed. No output was accepted.'}
  finally{clearTimeout(timer);local.signal.removeEventListener('abort',rejectOnAbort);control.controller.signal.removeEventListener('abort',abort)}
  emit();
 }
 }
 await Promise.all(Array.from({length:Math.max(1,Math.min(4,limit))},worker))
 if(control.controller.signal.aborted){current.forEach(j=>{if(j.status==='pending'){j.status='cancelled';j.stage='Cancelled'}});emit()}
 return {jobs:current,status:control.controller.signal.aborted?'cancelled' as const:control.pause&&current.some(j=>j.status==='pending')?'paused' as const:'finished' as const};
}
