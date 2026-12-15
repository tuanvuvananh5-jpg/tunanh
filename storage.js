import {load,save} from './data.js';

// Keep larger user documents out of the small synchronous settings store.
let database;
function open() {
  if (!database) database=new Promise((resolve,reject)=>{
    const request=indexedDB.open('TunAnh',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('documents');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
  return database;
}

export async function documentData(key,value) {
  const write=value!==undefined;
  let db;
  try { db=await open(); }
  catch {
    if (!write) return load(key,null);
    if (save(key,value)) return;
    throw new Error('Trình duyệt không còn chỗ lưu dữ liệu.');
  }
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('documents',write?'readwrite':'readonly');
    const store=tx.objectStore('documents');
    const request=write?store.put(value,key):store.get(key);
    tx.oncomplete=()=>resolve(request.result);
    tx.onabort=()=>reject(new Error('Không lưu hoặc đọc được dữ liệu trong trình duyệt.'));
  });
}
