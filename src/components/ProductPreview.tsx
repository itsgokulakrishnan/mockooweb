import type { Mockup } from '../data/dashboard';
export default function ProductPreview({ kind, blank = false }: {kind: Mockup['kind']; blank?: boolean}) {
 return <div className={`product-scene ${kind}`} aria-label={`${kind} mockup preview`} role="img">
  {kind === 'shirt' && <div className="shirt-object"><div className="shirt-neck"/>{!blank && <div className="shirt-print">SLOW<br/>MORNINGS<span>take your time.</span></div>}</div>}
  {kind === 'tote' && <><div className="tote-handle"/><div className="tote-object">{!blank && <div className="tote-print"><span className="sun">✳</span>carry a little<br/><strong>sunshine.</strong><small>GOOD THINGS ARE COMING</small></div>}</div></>}
  {kind === 'poster' && <div className="poster-object"><div className="poster-paper">{!blank && <><span className="poster-top">THE ART OF SIMPLICITY</span><strong>less,<br/>but<br/><i>better.</i></strong><div className="poster-circle"/><small>MAKE ROOM FOR WHAT MATTERS.</small></>}</div></div>}
  {kind === 'mug' && <><div className="mug-handle"/><div className="mug-object"><div className="mug-rim"/>{!blank && <div className="mug-print">a good<br/><i>day.</i><span>STARTS WITH THE LITTLE THINGS</span></div>}</div></>}
 </div>;
}
