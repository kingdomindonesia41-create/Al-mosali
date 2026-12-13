import { Preferences } from "@capacitor/preferences";

const native = () => !!(window.Capacitor?.isNativePlatform?.());

export async function read(key, fallback = null) {
  try {
    if (native()) {
      const { value } = await Preferences.get({ key });
      return value === null ? fallback : JSON.parse(value);
    }
    const value = localStorage.getItem(key);
    return value === null ? fallback : JSON.parse(value);
  } catch { return fallback; }
}
export async function write(key, value) {
  const raw = JSON.stringify(value);
  if (native()) await Preferences.set({ key, value: raw });
  else localStorage.setItem(key, raw);
}
export async function eraseLocalData() {
  if (native()) await Preferences.clear();
  else localStorage.clear();
}
export async function exportData() {
  const keys = ["farouq.settings","farouq.tasbeeh","farouq.bookmarks","farouq.lastRead","farouq.customAzkar","farouq.notes","farouq.reminders"];
  const result = {};
  for (const key of keys) result[key] = await read(key, null);
  return { app: "Mawaqit Al-Farouq", version: "1.0.0", exportedAt: new Date().toISOString(), data: result };
}

// Large offline Quran chapters are stored in IndexedDB rather than app preferences.
const CONTENT_DB = "mawaqit-farouq-content";
function contentDb() {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(CONTENT_DB,2);
    request.onupgradeneeded=()=>{ const db=request.result; if(!db.objectStoreNames.contains("quran")) db.createObjectStore("quran",{keyPath:"id"}); if(!db.objectStoreNames.contains("tafsir")) db.createObjectStore("tafsir",{keyPath:"id"}); if(!db.objectStoreNames.contains("audio")) db.createObjectStore("audio",{keyPath:"id"}); };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
export async function readQuranChapter(id) {
  try { const db=await contentDb(); return await new Promise((resolve,reject)=>{const r=db.transaction("quran","readonly").objectStore("quran").get(Number(id));r.onsuccess=()=>resolve(r.result?.data||null);r.onerror=()=>reject(r.error);}); }
  catch { return read(`farouq.quran.${id}`,null); }
}
export async function writeQuranChapter(id,data) {
  try { const db=await contentDb(); await new Promise((resolve,reject)=>{const r=db.transaction("quran","readwrite").objectStore("quran").put({id:Number(id),data,savedAt:Date.now()});r.onsuccess=resolve;r.onerror=()=>reject(r.error);}); }
  catch { await write(`farouq.quran.${id}`,data); }
}

export async function readContent(store,id) {
  try { const db=await contentDb(); return await new Promise((resolve,reject)=>{const r=db.transaction(store,"readonly").objectStore(store).get(String(id));r.onsuccess=()=>resolve(r.result?.data??null);r.onerror=()=>reject(r.error);}); } catch { return null; }
}
export async function writeContent(store,id,data) {
  const db=await contentDb(); return new Promise((resolve,reject)=>{const r=db.transaction(store,"readwrite").objectStore(store).put({id:String(id),data,savedAt:Date.now()});r.onsuccess=resolve;r.onerror=()=>reject(r.error);});
}
export async function deleteContent(store,id) {
  const db=await contentDb(); return new Promise((resolve,reject)=>{const r=db.transaction(store,"readwrite").objectStore(store).delete(String(id));r.onsuccess=resolve;r.onerror=()=>reject(r.error);});
}
export async function listContent(store) {
  const db=await contentDb(); return new Promise((resolve,reject)=>{const r=db.transaction(store,"readonly").objectStore(store).getAllKeys();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error);});
}
