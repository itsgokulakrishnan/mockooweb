/// <reference types="vite/client" />

// Never enable browser-only storage in a production bundle.
export const browserOnly=import.meta.env.DEV&&import.meta.env.MODE==='browser'
export const storageKey=(name:string)=>browserOnly?'dev-browser:'+name:name
