import {useState} from 'react'
import {ArrowRight} from 'lucide-react'
const names=['Riviera','Olive branch','After hours']
function Print({index}:{index:number}){
 return <svg aria-hidden="true" viewBox="0 0 300 390" preserveAspectRatio="none">
 <rect width="300" height="390" fill={['#ffebc0','#ede8d3','#353271'][index]}/>
 {index===0?<><circle cx="189" cy="104" r="62" fill="#ff5f35"/>
 <path fill="#e69c47" d="M0 140Q75 130 141 187T300 158V390H0"/>
 <path fill="#faeee0" d="M0 212Q140 245 300 164V390H0"/>
 <path fill="#224bb4" d="M0 226Q98 268 300 178V390H0"/>
 {Array.from({length:8},(_,i)=><path key={i} d="M-15 230 Q55 274 154 244 T330 207" transform={'translate(0 '+i*23+')'} stroke="#fbe3b4" strokeWidth="4" fill="none"/>)}
 <path fill="#142e44" d="M0 55Q60 110 75 190T200 314L105 344L147 390H0"/>
 <path fill="#fa7045" d="M300 275L215 326L248 344L183 390H300"/></>:index===1?<><circle cx="102" cy="116" r="85" fill="#eb9764"/>
 <g fill="#214a39" transform="rotate(18 150 200)"><path d="M145 400Q175 221 142 15Q184 223 155 400"/>
 {[0,1,2,3].map(i=><g key={i} transform={'translate(0 '+i*78+')'}><path d="M156 109Q58 105 42 17Q137 19 156 109"/><path d="M158 144Q247 127 264 33Q174 50 158 144"/></g>)}</g></>:<>
 <circle cx="210" cy="85" r="40" fill="#ffe282"/>
 {[0,1,2,3,4].map(i=><path key={i} fill={['#9084e5','#cf9fc1','#f98b6e','#ac3e47','#302341'][i]} transform={'translate(0 '+i*49+')'} d="M0 124Q60 80 136 130T300 112V400H0"/>)}</>}
 </svg>
}
export default function Showcase(){
 const [index,set]=useState(0)
 return <aside className="auth-show" aria-label="Artwork showcase">
 <div className="auth-photo"><img src="/studio-oak.png" alt={names[index]+' in a sunlit oak frame above a walnut cabinet'}/><div className="auth-paper"><Print index={index}/></div></div>
 <div className="auth-swatches"><div><small>ARTWORK</small><strong>{names[index]}</strong></div><ArrowRight size={16}/>
 {names.map((name,i)=><button key={name} aria-pressed={i===index} aria-label={'Preview '+name} onClick={()=>set(i)}><Print index={i}/></button>)}</div>
 </aside>
}
