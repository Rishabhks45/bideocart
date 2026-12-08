export interface ProjectMeta {
  name:string; script:string; voices:Record<string,string>; reviewed:string[];
}
export interface StoredClip { line:number; blob:Blob; duration:number }
interface ProjectRecord { name:string; metadata:ProjectMeta; clips:StoredClip[] }
const open=()=>new Promise<IDBDatabase>((resolve,reject)=>{
  const req=indexedDB.open('bideocart-studio',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('projects',{keyPath:'name'});
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(new Error('Browser project storage is unavailable.'));
  req.onblocked=()=>reject(new Error('Close other Bideocart tabs and try again.'));
});
async function withStore<T>(mode:IDBTransactionMode,action:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
  const db=await open();
  try {
    return await new Promise<T>((resolve,reject)=>{
      const txn=db.transaction('projects',mode);
      const req=action(txn.objectStore('projects'));
      txn.oncomplete=()=>resolve(req.result);
      txn.onabort=()=>reject(new Error('The browser could not save or open the project. Check available storage.'));
      txn.onerror=()=>reject(new Error('The browser could not access project storage.'));
    });
  } finally {db.close();}
}
export async function saveStoredProject(metadata:ProjectMeta,clips:StoredClip[]):Promise<void> {
  const name=metadata.name.trim();
  if(!name || name.length>100) throw new Error('Enter a project name of at most 100 characters.');
  await withStore('readwrite',s=>s.put({name,metadata:{...metadata,name},clips} satisfies ProjectRecord));
}
export async function openStoredProject(name:string):Promise<ProjectRecord> {
  const record:ProjectRecord|undefined=await withStore('readonly',s=>s.get(name));
  if(!record)throw new Error('That project was not found in this browser.');
  return record;
}
export async function listStoredProjects():Promise<string[]> {
  const keys=await withStore('readonly',s=>s.getAllKeys());
  return keys.filter((key):key is string=>typeof key==='string').sort();
}
export async function deleteStoredProject(name:string):Promise<void> {
  const key=name.trim();
  if(!key) throw new Error('Select a saved project to delete.');
  await withStore('readwrite',s=>s.delete(key));
}
