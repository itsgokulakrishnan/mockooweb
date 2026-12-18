import {useState} from 'react'

export function usePages(...filters:unknown[]){
 const key=JSON.stringify(filters)
 const [page,set]=useState({key,index:0})
 return function paginate<T>(items:T[]){
 const size=24
 const count=Math.ceil(items.length/size)
 const index=Math.max(0,Math.min(count-1,key===page.key?page.index:0))
 const controls=count>1?<nav aria-label="Results pages" style={{display:'flex',alignItems:'center',justifyContent:'center',gap:16,marginBlock:16}}>
 <button className="button secondary" disabled={!index} onClick={()=>set({key,index:index-1})}>Previous</button>
 <span>{index+1} / {count}</span>
 <button className="button secondary" disabled={index+1===count} onClick={()=>set({key,index:index+1})}>Next</button>
 </nav>:null
 return {page:items.slice(index*size,index*size+size),controls}
 }
}
