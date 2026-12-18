import 'fake-indexeddb/auto';
import { Blob as NodeBlob } from 'node:buffer';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
HTMLDialogElement.prototype.showModal = function() {this.setAttribute('open','')};
HTMLDialogElement.prototype.close = function() {this.removeAttribute('open')};
if (!Blob.prototype.arrayBuffer) Blob.prototype.arrayBuffer=function() {
 return new Promise<ArrayBuffer>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result as ArrayBuffer);reader.onerror=()=>reject(reader.error);reader.readAsArrayBuffer(this)});
};
afterEach(cleanup);

// Native blobs are structured-cloneable by Node-backed IndexedDB emulation.
globalThis.Blob = NodeBlob as unknown as typeof Blob;
