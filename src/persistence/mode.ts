/// <reference types="vite/client" />

export const browserOnly=import.meta.env.MODE==='browser'
export const storageKey=(name:string)=>browserOnly?'dev-browser:'+name:name
