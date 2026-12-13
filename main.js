import "./style.css";
import { read, write, eraseLocalData, exportData, readQuranChapter, writeQuranChapter, readContent, writeContent, listContent } from "./db.js";
import { prayerTimes, qibla, time, getNextPrayer } from "./prayer.js";
import { azkar, surahNames, hadithCollections } from "./content.js";
import { Geolocation } from "@capacitor/geolocation";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { Share } from "@capacitor/share";
import { StatusBar, Style } from "@capacitor/status-bar";
import { registerPlugin } from "@capacitor/core";
const AdhanScheduler = registerPlugin("AdhanScheduler");

const $ = (selector, root=document) => root.querySelector(selector);
const app = $("#app");
const defaultSettings = {method:"mwl",madhab:"shafi",dark:false,city:"موقعي الحالي",reminders:true,preAdhan:0};
const state = {
  page:"home",settings:defaultSettings,coords:null,times:null,next:null,
  tasbeeh:0,lastRead:"الفاتحة",bookmarks:[],customAzkar:[],activeZikr:null,zikrCount:0,
  notes:{},reminders:[],quranOpen:null,quranData:null,quranError:false,tafsirVisible:false,tafsirData:null,audioPlaylist:[],audioIndex:0,audioOffline:false,bulkAudioCancelled:false,hadithResults:[],hadithAttribution:[]
};

const nav = [
  ["home","الرئيسية","⌂"],["quran","القرآن","۞"],["hadith","الحديث","❖"],
  ["azkar","الأذكار","◉"],["more","المزيد","⋯"]
];

function buildAlarmList(){
  const now=Date.now(), alarms=[];
  if(!state.coords) return alarms;
  for(let day=0;day<7;day++){
    const date=new Date();date.setDate(date.getDate()+day);
    const daily=prayerTimes(state.coords.lat,state.coords.lng,date,state.settings.method,state.settings.madhab);
    const list=[["الفجر",daily.fajr],["الظهر",daily.dhuhr],["العصر",daily.asr],["المغرب",daily.maghrib],["العشاء",daily.isha]];
    list.forEach(([name,prayerDate],i)=>{const fire=new Date(prayerDate.getTime()-(state.settings.preAdhan*60000));if(fire.getTime()>now)alarms.push({id:500+day*5+i,label:name,at:fire.getTime()});});
  }
  return alarms;
}
async function refreshScheduledAdhan(){
  if(!(await read("farouq.adhanEnabled",false)) || !state.coords) return;
  try{
    const alarms=buildAlarmList();
    if(window.Capacitor?.isNativePlatform?.()) await AdhanScheduler.schedule({alarms});
    else if((await LocalNotifications.checkPermissions()).display==="granted"){
      const pending=await LocalNotifications.getPending(); if(pending.notifications?.length) await LocalNotifications.cancel({notifications:pending.notifications});
      await LocalNotifications.schedule({notifications:alarms.map(a=>({id:a.id,title:"مواقيت الفاروق",body:`حان وقت صلاة ${a.label}`,schedule:{at:new Date(a.at)}}))});
    }
  }catch{}
}

async function boot() {
  state.settings = {...defaultSettings,...await read("farouq.settings",{})};
  state.tasbeeh = await read("farouq.tasbeeh",0);
  state.lastRead = await read("farouq.lastRead","الفاتحة");
  state.bookmarks = await read("farouq.bookmarks",[]);
  state.customAzkar = await read("farouq.customAzkar",[]);
  state.notes = await read("farouq.notes",{});
  state.reminders = await read("farouq.reminders",[]);
  document.documentElement.classList.toggle("dark",state.settings.dark);
  try { await StatusBar.setStyle({style:Style.Dark}); await StatusBar.setBackgroundColor({color:"#102c23"}); } catch {}
  await locate();
  await refreshScheduledAdhan();
  render();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(()=>{});
  setInterval(tick,1000);
}

async function locate() {
  try {
    let pos;
    if (window.Capacitor?.isNativePlatform?.()) {
      await Geolocation.requestPermissions();
      pos = await Geolocation.getCurrentPosition({enableHighAccuracy:true,timeout:15000});
    } else {
      pos = await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:12000}));
    }
    state.coords={lat:pos.coords.latitude,lng:pos.coords.longitude};
    state.times=prayerTimes(state.coords.lat,state.coords.lng,new Date(),state.settings.method,state.settings.madhab);
    state.next=getNextPrayer(state.times);
  } catch {
    state.coords=null; state.times=null; state.next=null;
  }
}

function dateLine() {
  const greg=new Intl.DateTimeFormat("ar-MA",{weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(new Date());
  let hijri=""; try { hijri=new Intl.DateTimeFormat("ar-SA-u-ca-islamic",{day:"numeric",month:"long",year:"numeric"}).format(new Date()); } catch {}
  return `${greg} • ${hijri}`;
}
function prayersMarkup() {
  if (!state.times) return `<div class="notice">لم نتمكن من تحديد موقعك. فعّل إذن الموقع أو جرّب مجددًا.</div>`;
  const items=[["الفجر",state.times.fajr],["الشروق",state.times.sunrise],["الظهر",state.times.dhuhr],["العصر",state.times.asr],["المغرب",state.times.maghrib],["العشاء",state.times.isha]];
  return `<div class="prayer-grid">${items.map(([name,date])=>`<div class="prayer-card"><span>${name}</span><b>${time(date)}</b></div>`).join("")}</div>`;
}
function home() {
  return `<section class="hero">
    <div class="hero-head"><div><span class="eyebrow">رفيقك اليومي إلى الطاعة</span><h1>مواقيت الفاروق</h1><p>${state.coords?"موقعك محدد":"الموقع غير محدد"}</p></div><div class="moon">☾</div></div>
    <div class="date-line">${dateLine()}</div>
    <div class="next-card"><small>الصلاة القادمة</small><h2>${state.next?.label||"—"}</h2><strong>${state.next?time(state.next.date):"--:--"}</strong><p id="countdown">جارٍ حساب الوقت المتبقي</p></div>
  </section>
  <section class="section"><div class="section-title"><h3>مواقيت الصلاة</h3><button data-action="locate" class="link-btn">تحديث الموقع</button></div>${prayersMarkup()}</section>
  <section class="shortcuts">
    <button data-page="qibla"><span>🧭</span><b>القبلة</b></button>
    <button data-page="calendar"><span>🌙</span><b>التقويم</b></button>
    <button data-page="tasbeeh"><span>📿</span><b>المسبحة</b></button>
  </section>
  <section class="verse-card"><span>آية اليوم</span><p>﴿فَاذْكُرُونِي أَذْكُرْكُمْ﴾</p><small>البقرة: 152</small></section>
  <section class="section"><div class="section-title"><h3>متابعة القراءة</h3><button data-page="quran" class="link-btn">المصحف</button></div>
  <button class="resume" data-action="resume"><span>۞</span><div><b>آخر سورة وصلت إليها</b><small>${state.lastRead}</small></div><i>←</i></button></section>
  <section class="section"><div class="section-title"><h3>تذكير اليوم</h3></div><div class="notice">اجعل لك وردًا ثابتًا من القرآن والذكر، ولو قليلًا.</div></section>`;
}
function esc(value="") { return String(value).replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function quranPage() {
  if (state.quranOpen && !state.quranData && state.quranError) return `<div class="page-title"><button class="link-btn" data-action="quran-back">← فهرس السور</button><h2>تعذر تحميل السورة</h2><p>تحقق من اتصال الإنترنت ثم حاول مجددًا.</p></div>`;
  if (state.quranOpen && !state.quranData) return `<div class="page-title"><button class="link-btn" data-action="quran-back">← فهرس السور</button><h2>جارٍ فتح السورة…</h2><p>يتم تحميل النص أو استرجاع النسخة المحفوظة.</p></div><div class="notice">انتظر قليلًا حتى يكتمل التحميل.</div>`;
  if (state.quranOpen && state.quranData) {
    const d=state.quranData;
    return `<div class="page-title"><button class="link-btn" data-action="quran-back">← فهرس السور</button><span class="eyebrow">${d.revelationType==="Meccan"?"مكية":"مدنية"} • ${d.numberOfAyahs} آية</span><h2>${esc(d.name)}</h2><p>${esc(d.englishName)} • ${esc(d.englishNameTranslation||"")}</p></div>
    <div class="reader-tools"><button class="secondary-btn" data-action="toggle-tafsir">${state.tafsirVisible?"إخفاء التفسير":"عرض تفسير الميسر"}</button><button class="secondary-btn" data-action="play-surah">▶ تشغيل السورة</button><button class="secondary-btn" data-action="download-surah-audio">⇩ تنزيل التلاوة</button><button class="secondary-btn" data-action="download-tafsir">⇩ حفظ التفسير</button></div>
    <audio id="quran-audio" controls class="audio-player"></audio><p id="download-status" class="muted"></p>
    <div class="quran-reader">${d.ayahs.map(a=>`<p class="ayah">${esc(a.text)} <span class="ayah-num">﴿${a.numberInSurah}﴾</span> <button class="audio-btn" data-audio="${a.number}" aria-label="استماع">▶</button>${state.tafsirVisible&&state.tafsirData?.[a.numberInSurah-1]?`<span class="tafsir-text"><b>التفسير الميسر:</b> ${esc(state.tafsirData[a.numberInSurah-1].text)}</span>`:""}</p>`).join("")}</div><div class="notice">النص القرآني من Quran Cloud. راجع المصحف المعتمد في بلدك عند الحاجة إلى ضبط الرسم والوقف.</div>`;
  }
  return `<div class="page-title"><span class="eyebrow">المصحف الشريف</span><h2>القرآن الكريم</h2><p>قراءة السور كاملة، مع حفظ السور التي تفتحها على جهازك.</p></div>
  <input class="search" id="surah-search" placeholder="ابحث عن سورة..." value="">
  <button class="secondary-btn wide" data-action="download-quran">تنزيل المصحف كاملًا للعمل دون إنترنت</button><p id="download-status" class="muted"></p><div class="surah-list" id="surah-list">${surahNames.map((s,i)=>`<button class="list-item" data-surah-number="${i+1}"><span class="num">${i+1}</span><b>${s}</b><span class="arrow">←</span></button>`).join("")}</div>
  <div class="notice">يمكن تنزيل المصحف كاملًا على الجهاز لأول مرة، أو فتح السور منفردة. التلاوات الصوتية تبقى عبر الإنترنت.</div>`;
}
function hadithPage() {
  return `<div class="page-title"><span class="eyebrow">السنة النبوية</span><h2>مكتبة الحديث</h2><p>ابحث في النصوص المتاحة قانونيًا مع عرض المصدر والراوي والدرجة عندما يوفرها المصدر.</p></div>
  <div class="hadith-search-row"><input class="search" id="hadith-search" placeholder="اكتب كلمة أو جزءًا من الحديث..."><button class="primary-btn" data-action="search-hadith">بحث</button></div>
  <div class="chips">${["صحيح البخاري","صحيح مسلم","سنن أبي داود","جامع الترمذي","سنن النسائي","سنن ابن ماجه"].map(x=>`<button class="chip" data-hadith-query="${x}">${x}</button>`).join("")}</div>
  <div id="hadith-results" class="hadith-results">${state.hadithResults.length?state.hadithResults.map(h=>hadithCard(h)).join(""):"<div class='notice'>اكتب عبارة للبحث. ستظهر النتائج المتاحة مع بيانات التخريج، وقد تُعرض إحالة فقط إذا لم يسمح المصدر بإعادة نشر النص.</div>"}${state.hadithAttribution.map(a=>`<p class="muted">${esc(a.text||a.source||"")}</p>`).join("")}</div>
  <div class="notice">مصدر البحث: HaditHub. لا تُعرض النصوص التي لا يسمح أصحابها بإعادة نشرها؛ ويظهر رابط المصدر بدلًا منها.</div>`;
}
function hadithCard(h) {
  const text=h.text_ar||h.matn_ar||"النص غير متاح لإعادة النشر من هذا المصدر.";
  const grade=h.grade?.level_ar||h.grade?.text||"لم تذكر الدرجة";
  return `<article class="zikr-card"><span class="tag">${esc(h.source?.name||h.book?.name||"مصدر الحديث")}</span><p>${esc(text)}</p><small>الراوي: ${esc(h.narrator||"غير مذكور")} • الحكم: ${esc(grade)} • المرجع: ${esc(h.source?.ref||h.book?.ref||"—")}</small><div class="hadith-links"><a href="${esc(h.url||"https://hadithub.com")}" target="_blank" rel="noopener">عرض المصدر والتفاصيل ↗</a></div>${h.source?.attribution?`<small>${esc(h.source.attribution)}</small>`:""}</article>`;
}
async function openSurah(number) {
  state.quranOpen=number; state.page="quran"; state.quranData=null; state.quranError=false; state.tafsirVisible=false; state.tafsirData=null; render();
  const cached=await readQuranChapter(number);
  if(cached){state.quranData=cached;render();return;}
  try {
    const res=await fetch(`https://api.alquran.cloud/v1/surah/${number}/quran-uthmani`);
    if(!res.ok) throw new Error("network");
    const json=await res.json(); if(json.code!==200) throw new Error("api");
    state.quranData=json.data; await writeQuranChapter(number,json.data); render();
  } catch { state.quranError=true; render(); }
}
async function downloadQuranOffline() {
  const status=$("#download-status"); if(status) status.textContent="بدأ تنزيل المصحف… لا تغلق التطبيق حتى يكتمل.";
  const btn=$("[data-action=download-quran]"); if(btn) btn.disabled=true;
  let done=0;
  try {
    for(let n=1;n<=114;n++){
      const existing=await readQuranChapter(n);
      if(!existing){const r=await fetch(`https://api.alquran.cloud/v1/surah/${n}/quran-uthmani`);if(!r.ok)throw new Error("network");const j=await r.json();if(j.code!==200)throw new Error("api");await writeQuranChapter(n,j.data);}
      done++; if(status) status.textContent=`تم تنزيل ${done} من 114 سورة…`;
    }
    if(status) status.textContent="اكتمل تنزيل المصحف كاملًا. يمكنك قراءة السور دون إنترنت.";
    alert("اكتمل تنزيل المصحف على جهازك.");
  } catch { if(status) status.textContent=`توقف التنزيل عند ${done} سورة. تحقق من الإنترنت ثم أعد المحاولة؛ سيكمل السور الناقصة.`; }
  finally {if(btn)btn.disabled=false;}
}
async function loadTafsir() {
  const cached=await readContent("tafsir",state.quranOpen);
  if(cached){state.tafsirData=cached;return;}
  const r=await fetch(`https://api.alquran.cloud/v1/surah/${state.quranOpen}/ar.muyassar`);
  if(!r.ok) throw new Error("tafsir"); const j=await r.json(); if(j.code!==200) throw new Error("tafsir");
  state.tafsirData=j.data.ayahs; await writeContent("tafsir",state.quranOpen,state.tafsirData);
}
async function playWholeSurah(offlineOnly=false) {
  const n=state.quranOpen; if(!n) return;
  let list=await readContent("audio",n);
  if(!list && offlineOnly){alert("التلاوة غير محفوظة على جهازك بعد.");return;}
  if(!list){const r=await fetch(`https://api.alquran.cloud/v1/surah/${n}/ar.alafasy`);if(!r.ok) throw new Error("audio");const j=await r.json();if(j.code!==200) throw new Error("audio");list=j.data.ayahs.map(a=>a.audio);}
  state.audioPlaylist=list; state.audioIndex=0; await playAudioIndex();
}
async function playAudioIndex(){
  const player=$("#quran-audio"); if(!player||!state.audioPlaylist.length)return;
  let source=state.audioPlaylist[state.audioIndex];
  if(source instanceof Blob) source=URL.createObjectURL(source);
  player.src=source; try{await player.play();}catch{alert("اضغط تشغيل من مشغل الصوت للسماح بالتلاوة.");}
  player.onended=async()=>{state.audioIndex++;if(state.audioIndex<state.audioPlaylist.length)await playAudioIndex();};
}
async function downloadSurahAudio(){
  const n=state.quranOpen; const status=$("#download-status");
  try{const r=await fetch(`https://api.alquran.cloud/v1/surah/${n}/ar.alafasy`);if(!r.ok)throw new Error();const j=await r.json();if(j.code!==200)throw new Error();
    const blobs=[];for(let i=0;i<j.data.ayahs.length;i++){const a=j.data.ayahs[i];const response=await fetch(a.audio);if(!response.ok)throw new Error();blobs.push(await response.blob());if(status)status.textContent=`تنزيل التلاوة: ${i+1}/${j.data.ayahs.length}`;}
    await writeContent("audio",n,blobs);alert("تم حفظ تلاوة السورة للعمل دون إنترنت.");
  }catch{alert("تعذر تنزيل التلاوة. تحقق من الإنترنت ومساحة التخزين.");}
}
async function searchHadith() {
  const q=$("#hadith-search")?.value.trim(); if(!q||q.length<2){alert("اكتب كلمتين على الأقل أو عبارة قصيرة للبحث.");return;}
  const box=$("#hadith-results"); if(box) box.innerHTML="<div class='notice'>جارٍ البحث في مصادر الحديث…</div>";
  try {
    const url=`https://hadithub.com/api/v1/search?q=${encodeURIComponent(q)}&lang=ar&page=1&per_page=20`;
    const res=await fetch(url); if(!res.ok) throw new Error("api");
    const json=await res.json(); state.hadithResults=json.data||[]; state.hadithAttribution=json.meta?.attribution||[];
    const target=$("#hadith-results"); if(target) target.innerHTML=state.hadithResults.length?state.hadithResults.map(h=>hadithCard(h)).join(""):"<div class='notice'>لم نعثر على نتائج مطابقة. جرّب كلمات أخرى.</div>";
  } catch { const target=$("#hadith-results"); if(target) target.innerHTML="<div class='notice'>تعذر الاتصال بمكتبة الحديث. حاول لاحقًا.</div>"; }
}
function azkarPage() {
  const categories=[...new Set(azkar.map(z=>z.category))];
  const all=[...azkar,...state.customAzkar];
  return `<div class="page-title"><span class="eyebrow">حصن المسلم</span><h2>الأذكار والأدعية</h2><p>أذكار مختارة مع عدّاد ومراجع موجزة.</p></div>
  <div class="chips">${["الكل",...categories,"مخصص"].map(c=>`<button class="chip" data-filter="${c}">${c}</button>`).join("")}</div>
  <div id="azkar-list" class="azkar-list">${all.map((z,i)=>zikrCard(z,i)).join("")}</div>
  <button class="primary-btn wide" data-action="add-zikr">＋ إضافة ذكر شخصي</button>`;
}
function zikrCard(z,i) {
  return `<article class="zikr-card" data-zikr-category="${z.category}"><span class="tag">${z.category}</span><p>${z.text}</p><small>${z.source||"ذكر شخصي"} • العدد المقترح: ${z.count||1}</small><div class="zikr-actions"><button data-zikr="${i}" class="count-btn">تسبيح / عدّ <b>0</b></button><button class="icon-action" data-share="${encodeURIComponent(z.text)}">مشاركة</button></div></article>`;
}
function qiblaPage() {
  if (!state.coords) return `<div class="page-title"><h2>اتجاه القبلة</h2><p>حدد موقعك أولًا لحساب اتجاه القبلة.</p></div><button class="primary-btn wide" data-action="locate">تحديد الموقع</button>`;
  const deg=qibla(state.coords.lat,state.coords.lng);
  return `<div class="page-title"><h2>اتجاه القبلة</h2><p>الاتجاه من الشمال الحقيقي باتجاه الكعبة المشرفة.</p></div>
  <div class="compass"><div class="compass-face"><span class="n">ش</span><span class="e">ق</span><span class="s">ج</span><span class="w">غ</span><div class="needle" style="transform:rotate(${deg}deg)"><div></div></div><i>☾</i></div></div>
  <div class="stat-card"><small>زاوية القبلة</small><b>${deg.toFixed(1)}°</b><p>عاير بوصلة هاتفك عند الحاجة، وأبعد الهاتف عن المعادن والمغناطيس.</p></div>`;
}
function tasbeehPage() {
  return `<div class="page-title"><h2>المسبحة الإلكترونية</h2><p>يُحفظ العدد تلقائيًا على جهازك.</p></div><div class="tasbeeh">
    <small>مجموع التسبيحات</small><strong id="tasbeeh-value">${state.tasbeeh}</strong>
    <button data-action="increment" class="tasbeeh-btn">سبّح</button><button class="link-btn" data-action="reset-tasbeeh">تصفير العداد</button>
  </div>`;
}
function settingsPage() {
  return `<div class="page-title"><h2>الإعدادات</h2><p>خصص تجربة مواقيت الفاروق.</p></div>
  <div class="settings">
    <label>طريقة حساب المواقيت<select id="method"><option value="mwl">رابطة العالم الإسلامي</option><option value="makkah">أم القرى</option><option value="egypt">الهيئة المصرية</option><option value="karachi">كراتشي</option><option value="northAmerica">أمريكا الشمالية</option><option value="turkey">تركيا</option></select></label>
    <label>المذهب في حساب العصر<select id="madhab"><option value="shafi">الشافعي / الجمهور</option><option value="hanafi">الحنفي</option></select></label>
    <label>الوضع الليلي<select id="dark"><option value="false">فاتح</option><option value="true">داكن</option></select></label>
    <label>تنبيه قبل الأذان<select id="preAdhan"><option value="0">بدون</option><option value="5">5 دقائق</option><option value="10">10 دقائق</option><option value="15">15 دقيقة</option></select></label>
    <button class="primary-btn wide" data-action="save-settings">حفظ الإعدادات</button>
    <div class="audio-settings"><h3>صوت الأذان</h3><p class="muted">اختر ملف أذان MP3 من جهازك مرة واحدة. سيُحفظ داخل التطبيق لتشغيله عند الصلاة حتى دون إنترنت.</p><input type="file" id="adhan-file" accept="audio/*" class="search"><button class="secondary-btn wide" data-action="download-default-adhan">تحميل أذان افتراضي</button><button class="secondary-btn wide" data-action="test-adhan">اختبار صوت الأذان</button><p id="adhan-status" class="muted">لم يتم اختيار ملف صوت بعد.</p></div><button class="secondary-btn wide" data-action="schedule">جدولة الأذان للأيام السبعة القادمة</button>
    <button class="danger-btn wide" data-action="erase">حذف جميع البيانات المحلية</button>
  </div>`;
}
function morePage() {
  const items=[["calendar","🌙","التقويم الإسلامي"],["zakat","⚖️","حاسبة الزكاة"],["mosques","🕌","المساجد والخدمات"],["settings","⚙️","الإعدادات"],["backup","▣","النسخ الاحتياطي"],["privacy","🔒","الخصوصية"],["downloads","⇩","إدارة التنزيلات"],["about","☾","عن التطبيق"]];
  return `<div class="page-title"><h2>المزيد</h2><p>أدوات وخدمات مواقيت الفاروق.</p></div><div class="feature-grid">${items.map(([id,ico,label])=>`<button class="feature" data-page="${id}"><span>${ico}</span><b>${label}</b></button>`).join("")}</div>`;
}
function genericPage(key) {
  if (key==="mosques") return `<div class="page-title"><h2>المساجد والخدمات</h2><p>اعثر على المساجد القريبة من موقعك عبر الخرائط.</p></div>${state.coords?`<div class="stat-card"><small>موقع البحث</small><b>تم تحديد موقعك</b><p>سيُفتح البحث في تطبيق الخرائط أو المتصفح.</p></div><a class="primary-btn wide map-link" href="https://www.google.com/maps/search/mosque/@${state.coords.lat},${state.coords.lng},14z" target="_blank" rel="noopener">عرض المساجد القريبة على الخريطة ↗</a>`:`<div class="notice">حدد موقعك لعرض المساجد القريبة.</div><button class="primary-btn wide" data-action="locate">تحديد موقعي</button>`}<p class="muted">نتائج المساجد وساعات العمل يوفرها مزود الخرائط وقد تتغير؛ تحقق من بيانات المسجد قبل الذهاب.</p>`;
  if (key==="zakat") return `<div class="page-title"><h2>حاسبة الزكاة</h2><p>احسب 2.5% من المال الذي وجبت فيه الزكاة بعد تحقق النصاب والحول.</p></div><div class="settings"><label>المبلغ الخاضع للزكاة<input id="zakat-amount" type="number" min="0" placeholder="أدخل المبلغ"></label><button class="primary-btn wide" data-action="zakat">احسب</button><div class="stat-card"><small>المبلغ التقديري</small><b id="zakat-result">—</b></div><p class="muted">الحاسبة مساعدة حسابية وليست فتوى؛ مسائل الديون والذهب والتجارة والنصاب تحتاج مراعاة التفاصيل الشرعية.</p></div>`;
  const map={
    calendar:["التقويم الإسلامي","يعرض التاريخ الهجري المحسوب محليًا. قد يختلف أول الشهر حسب رؤية الهلال والبلد."],
    backup:["النسخ الاحتياطي","صدّر إعداداتك وعداد المسبحة والمفضلة والبيانات الشخصية."],
    privacy:["الخصوصية","لا يلزم إنشاء حساب. الموقع يُستخدم على الجهاز لحساب الصلاة والقبلة. يمكنك حذف بياناتك المحلية."],
    downloads:["إدارة التنزيلات","إدارة السور والتفاسير والتلاوات التي حفظتها محليًا."],
    about:["عن مواقيت الفاروق","نسخة 1.3 • واجهة عربية • تخزين محلي • حساب مواقيت وقبلة."]
  };
  const [title,desc]=map[key]||["القسم","هذه الصفحة ضمن هيكل التطبيق."];
  if (key==="downloads") return `<div class="page-title"><h2>إدارة التنزيلات</h2><p>المحتوى المحفوظ على هذا الجهاز.</p></div><div class="stat-card"><small>السور المحفوظة نصيًا</small><b id="dl-quran-count">جارٍ الفحص…</b></div><div class="stat-card"><small>التفاسير المحفوظة</small><b id="dl-tafsir-count">جارٍ الفحص…</b></div><div class="stat-card"><small>التلاوات المحفوظة</small><b id="dl-audio-count">جارٍ الفحص…</b></div><button class="secondary-btn wide" data-action="download-all-tafsir">تنزيل تفسير الميسر كاملًا</button><p id="tafsir-download-status" class="muted"></p><button class="secondary-btn wide" data-action="download-all-audio">تنزيل تلاوات السور الـ114</button><button class="danger-btn wide" data-action="cancel-audio-download">إيقاف تنزيل التلاوات</button><p id="audio-download-status" class="muted">تنزيل التلاوات قد يحتاج مساحة كبيرة واتصالًا مستقرًا. تُحفظ كل سورة فور اكتمالها.</p><button class="secondary-btn wide" data-action="refresh-downloads">تحديث الإحصائيات</button><p class="muted">يمكن تشغيل التلاوات المحفوظة دون إنترنت.</p>`;
  if (key==="backup") return `<div class="page-title"><h2>${title}</h2><p>${desc}</p></div><button class="primary-btn wide" data-action="export">تصدير نسخة احتياطية JSON</button><input type="file" id="import-file" accept="application/json" class="search"><button class="secondary-btn wide" data-action="import">استعادة نسخة احتياطية</button>`;
  return `<div class="page-title"><h2>${title}</h2><p>${desc}</p></div><div class="notice">بعض الخدمات تتطلب مصدر بيانات خارجيًا أو ملفات محتوى إضافية، لذلك لا تُعرض بيانات غير موثقة.</div>`;
}
function render() {
  const body=state.page==="home"?home():
    state.page==="quran"?quranPage():
    state.page==="hadith"?hadithPage():
    state.page==="azkar"?azkarPage():
    state.page==="qibla"?qiblaPage():
    state.page==="tasbeeh"?tasbeehPage():
    state.page==="settings"?settingsPage():
    state.page==="more"?morePage():genericPage(state.page);
  app.innerHTML=`<div class="shell">
    <header class="topbar"><div class="brand"><span>☾</span><b>مواقيت الفاروق</b></div><button class="top-settings" data-page="settings">⚙</button></header>
    <main class="main">${body}</main>
    <nav class="bottom-nav">${nav.map(([id,label,ico])=>`<button class="${state.page===id?"active":""}" data-page="${id}"><span>${ico}</span><small>${label}</small></button>`).join("")}</nav>
  </div>`;
  if (state.page==="downloads") {
    Promise.all([listContent("quran"),listContent("tafsir"),listContent("audio")]).then(([q,t,a])=>{
      if($("#dl-quran-count")) $("#dl-quran-count").textContent=q.length;
      if($("#dl-tafsir-count")) $("#dl-tafsir-count").textContent=t.length;
      if($("#dl-audio-count")) $("#dl-audio-count").textContent=a.length;
    }).catch(()=>{});
  }
  if (state.page==="settings") {
    $("#method").value=state.settings.method; $("#madhab").value=state.settings.madhab;
    $("#dark").value=String(state.settings.dark); $("#preAdhan").value=String(state.settings.preAdhan);
    read("farouq.adhanSaved",false).then(saved=>{if(saved && $("#adhan-status")) $("#adhan-status").textContent="ملف الأذان محفوظ على هذا الجهاز.";});
  }
}
function tick() {
  const el=$("#countdown"); if (!el||!state.next) return;
  let d=Math.max(0,state.next.date-Date.now());
  const h=Math.floor(d/3600000),m=Math.floor(d%3600000/60000),s=Math.floor(d%60000/1000);
  el.textContent=`متبقي ${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`;
}
async function buzz(){try{await Haptics.impact({style:ImpactStyle.Light});}catch{}}
function download(name, text, type="application/json") {
  const blob=new Blob([text],{type}); const url=URL.createObjectURL(blob);
  const a=document.createElement("a");a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);
}

async function saveAdhanBlob(blob){
  if(!blob || !blob.size) throw new Error("empty audio");
  const buffer=await blob.arrayBuffer(); const bytes=new Uint8Array(buffer); let binary="";
  const chunk=0x8000; for(let i=0;i<bytes.length;i+=chunk) binary+=String.fromCharCode(...bytes.subarray(i,i+chunk));
  const base64=btoa(binary);
  if(window.Capacitor?.isNativePlatform?.()) await AdhanScheduler.saveAudio({base64});
  else { const url=URL.createObjectURL(blob); sessionStorage.setItem("farouq.adhan.web",url); }
  await write("farouq.adhanSaved",true);
}
app.addEventListener("change",async e=>{
  if(e.target.id==="adhan-file"){
    const file=e.target.files?.[0]; if(!file)return;
    const status=$("#adhan-status");
    try{await saveAdhanBlob(file);if(status)status.textContent=`تم حفظ ${file.name} (${(file.size/1024/1024).toFixed(2)} MB) داخل التطبيق.`;}
    catch{if(status)status.textContent="تعذر حفظ الملف. جرّب MP3 أصغر حجمًا.";}
  }
});

app.addEventListener("click",async e=>{
  const page=e.target.closest("[data-page]"); if(page){state.page=page.dataset.page;render();return;}
  const action=e.target.closest("[data-action]")?.dataset.action;
  const surahNumber=e.target.closest("[data-surah-number]")?.dataset.surahNumber;
  const audioAyah=e.target.closest("[data-audio]")?.dataset.audio;
  const zikr=e.target.closest("[data-zikr]")?.dataset.zikr;
  const share=e.target.closest("[data-share]")?.dataset.share;
  const filter=e.target.closest("[data-filter]")?.dataset.filter;
  const hadithQuery=e.target.closest("[data-hadith-query]")?.dataset.hadithQuery;
  if(hadithQuery){const input=$("#hadith-search");if(input){input.value=hadithQuery;await searchHadith();}return;}
  if(surahNumber){state.lastRead=surahNames[Number(surahNumber)-1];await write("farouq.lastRead",state.lastRead);await openSurah(Number(surahNumber));return;}
  if(audioAyah){try{const r=await fetch(`https://api.alquran.cloud/v1/ayah/${audioAyah}/ar.alafasy`);const j=await r.json();const player=$("#quran-audio");if(player&&j.data?.audio){player.src=j.data.audio;await player.play();}}catch{alert("تعذر تشغيل التلاوة. تحقق من اتصال الإنترنت.");}return;}
  if(zikr!==undefined){const card=e.target.closest(".zikr-card");const b=card.querySelector(".count-btn b");let n=Number(b.textContent)+1;b.textContent=n;await buzz();return;}
  if(share){try{await Share.share({title:"مواقيت الفاروق",text:decodeURIComponent(share)});}catch{navigator.clipboard?.writeText(decodeURIComponent(share));}return;}
  if(filter){$("#azkar-list").querySelectorAll(".zikr-card").forEach(card=>card.hidden=filter!=="الكل"&&card.dataset.zikrCategory!==filter);return;}
  if(!action)return;
  if(action==="quran-back"){state.quranOpen=null;state.quranData=null;state.quranError=false;state.tafsirVisible=false;state.tafsirData=null;render();return;}
  if(action==="toggle-tafsir"){try{if(!state.tafsirData)await loadTafsir();state.tafsirVisible=!state.tafsirVisible;render();}catch{alert("تعذر تحميل تفسير الميسر. تحقق من الإنترنت.");}return;}
  if(action==="download-tafsir"){try{await loadTafsir();alert("تم حفظ تفسير السورة للعمل دون إنترنت.");}catch{alert("تعذر حفظ التفسير. حاول لاحقًا.");}return;}
  if(action==="play-surah"){try{await playWholeSurah();}catch{alert("تعذر تحميل التلاوة.");}return;}
  if(action==="download-surah-audio"){await downloadSurahAudio();return;}
  if(action==="refresh-downloads"){const [q,t,a]=await Promise.all([listContent("quran"),listContent("tafsir"),listContent("audio")]);$("#dl-quran-count").textContent=q.length;$("#dl-tafsir-count").textContent=t.length;$("#dl-audio-count").textContent=a.length;return;}
  if(action==="download-all-tafsir"){const status=$("#tafsir-download-status");try{for(let n=1;n<=114;n++){if(!(await readContent("tafsir",n))){const r=await fetch(`https://api.alquran.cloud/v1/surah/${n}/ar.muyassar`);if(!r.ok)throw new Error();const j=await r.json();if(j.code!==200)throw new Error();await writeContent("tafsir",n,j.data.ayahs);}if(status)status.textContent=`تم حفظ تفسير ${n} من 114 سورة…`;}if(status)status.textContent="اكتمل تنزيل تفسير الميسر للسور كلها.";alert("اكتمل تنزيل التفسير.");}catch{if(status)status.textContent="توقف التنزيل بسبب الاتصال. أعد المحاولة لإكمال السور المتبقية.";}return;}
  if(action==="search-hadith"){await searchHadith();return;}
  if(action==="download-quran"){await downloadQuranOffline();return;}
  if(action==="locate"){await locate();await refreshScheduledAdhan();render();}
  if(action==="resume"){state.page="quran";render();}
  if(action==="increment"){state.tasbeeh++;await write("farouq.tasbeeh",state.tasbeeh);$("#tasbeeh-value").textContent=state.tasbeeh;await buzz();}
  if(action==="reset-tasbeeh"){state.tasbeeh=0;await write("farouq.tasbeeh",0);render();}
  if(action==="save-settings"){
    state.settings={method:$("#method").value,madhab:$("#madhab").value,dark:$("#dark").value==="true",preAdhan:Number($("#preAdhan").value),reminders:true};
    await write("farouq.settings",state.settings);document.documentElement.classList.toggle("dark",state.settings.dark);
    await locate();await refreshScheduledAdhan();render();
  }
  if(action==="erase"&&confirm("سيتم حذف إعداداتك وبياناتك المحلية. هل تريد المتابعة؟")){await eraseLocalData();location.reload();}
  if(action==="zakat"){const amount=Number($("#zakat-amount").value||0);$("#zakat-result").textContent=(amount*.025).toLocaleString("ar-MA",{maximumFractionDigits:2});}
  if(action==="export"){const data=await exportData();download("Mawaqit-Al-Farouq-backup.json",JSON.stringify(data,null,2));}
  if(action==="import"){
    const file=$("#import-file").files[0];if(!file){alert("اختر ملف النسخة الاحتياطية أولًا.");return;}
    try{const data=JSON.parse(await file.text());for(const [k,v] of Object.entries(data.data||{}))if(v!==null)await write(k,v);alert("تمت الاستعادة. أعد فتح التطبيق.");}catch{alert("ملف النسخة الاحتياطية غير صالح.");}
  }
  if(action==="schedule"){
    try{
      if(!state.times || !state.coords){alert("حدد موقعك أولًا.");return;}
      const alarms=buildAlarmList();
      if(window.Capacitor?.isNativePlatform?.()){
        if(!(await read("farouq.adhanSaved",false))){alert("احفظ ملف الأذان من الإعدادات أولًا، ثم أعد الجدولة.");return;}
        const perm=await LocalNotifications.requestPermissions();
        if(perm.display!=="granted"){alert("اسمح بالإشعارات أولًا من إعدادات Android.");return;}
        await AdhanScheduler.exactAlarmPermission();
        const result=await AdhanScheduler.schedule({alarms});
        await write("farouq.adhanEnabled",true);
        alert(`تمت جدولة ${result.scheduled} موعدًا للأيام السبعة القادمة. ${result.exact?"المواعيد دقيقة.":"قد تتأخر بعض المواعيد لأن صلاحية المنبهات الدقيقة غير مفعّلة."} يجب حفظ ملف أذان من الإعدادات لتشغيل الصوت.`);
      } else {
        const perm=await LocalNotifications.requestPermissions();
        if(perm.display!=="granted"){alert("لم يتم منح إذن الإشعارات.");return;}
        const pending=await LocalNotifications.getPending(); if(pending.notifications?.length) await LocalNotifications.cancel({notifications:pending.notifications});
        await LocalNotifications.schedule({notifications:alarms.map(a=>({id:a.id,title:"مواقيت الفاروق",body:`حان وقت صلاة ${a.label}`,schedule:{at:new Date(a.at)}}))});
        await write("farouq.adhanEnabled",true);
        alert(`تمت جدولة ${alarms.length} إشعارًا. تشغيل الأذان الكامل يحتاج تطبيق Android الأصلي.`);
      }
    }catch(err){alert("تعذر إعداد الأذان. تحقق من الأذونات ثم أعد المحاولة.");}
    return;
  }
  if(action==="download-all-audio"){
    if(!confirm("تنزيل تلاوات 114 سورة قد يستهلك مئات الميغابايت. تابع فقط إذا كانت لديك مساحة كافية واتصال Wi‑Fi؟"))return;
    state.bulkAudioCancelled=false; const status=$("#audio-download-status");
    try{
      for(let n=1;n<=114;n++){
        if(state.bulkAudioCancelled)break;
        if(await readContent("audio",n)){if(status)status.textContent=`السورة ${n} محفوظة مسبقًا • ${n}/114`;continue;}
        const r=await fetch(`https://api.alquran.cloud/v1/surah/${n}/ar.alafasy`); if(!r.ok)throw new Error("api");
        const j=await r.json(); if(j.code!==200)throw new Error("api"); const blobs=[];
        for(let i=0;i<j.data.ayahs.length;i++){
          if(state.bulkAudioCancelled)break;
          const response=await fetch(j.data.ayahs[i].audio); if(!response.ok)throw new Error("audio");
          blobs.push(await response.blob());
          if(status)status.textContent=`تنزيل ${surahNames[n-1]}: ${i+1}/${j.data.ayahs.length} آية • السورة ${n}/114`;
        }
        if(state.bulkAudioCancelled)break;
        await writeContent("audio",n,blobs);
        if(status)status.textContent=`اكتمل حفظ ${surahNames[n-1]} • ${n}/114 سورة`;
      }
      if(status)status.textContent=state.bulkAudioCancelled?"أوقفت التنزيل. السور المكتملة محفوظة ويمكن متابعة التنزيل لاحقًا.":"اكتمل تنزيل تلاوات السور الـ114. يمكنك تشغيلها دون إنترنت.";
      if(!state.bulkAudioCancelled)alert("اكتمل تنزيل جميع التلاوات.");
    }catch(e){if(status)status.textContent="توقف التنزيل بسبب الاتصال أو مساحة التخزين. السور المكتملة محفوظة؛ أعد المحاولة للمتابعة.";}
    return;
  }
  if(action==="cancel-audio-download"){state.bulkAudioCancelled=true;const status=$("#audio-download-status");if(status)status.textContent="جارٍ إيقاف التنزيل بعد اكتمال الجزء الحالي…";return;}
  if(action==="download-default-adhan"){
    const status=$("#adhan-status");try{
      const response=await fetch("https://upload.wikimedia.org/wikipedia/commons/2/27/Call_to_prayer_by_Sabah_Fakhry.mp3");
      if(!response.ok)throw new Error("download"); const blob=await response.blob(); await saveAdhanBlob(blob);
      if(status)status.textContent="تم حفظ الأذان الافتراضي على الجهاز. المصدر: صباح فخري، Wikimedia Commons، Public Domain Mark.";
    }catch{if(status)status.textContent="تعذر التحميل التلقائي. اختر ملف MP3 من جهازك بدلًا من ذلك.";}
    return;
  }
  if(action==="test-adhan"){
    if(window.Capacitor?.isNativePlatform?.()) { try{ await AdhanScheduler.test(); }catch{alert("احفظ ملف أذان أولًا.");} }
    else alert("اختبار الأذان الكامل متاح في نسخة Android بعد حفظ ملف الصوت.");
    return;
  }

  if(action==="add-zikr"){
    const text=prompt("اكتب الذكر الذي تريد إضافته:");if(!text?.trim())return;
    state.customAzkar.push({category:"مخصص",text:text.trim(),count:1,source:"ذكر أضافه المستخدم"});
    await write("farouq.customAzkar",state.customAzkar);render();
  }
});

app.addEventListener("keydown",e=>{if(e.target.id==="hadith-search"&&e.key==="Enter")searchHadith();});
app.addEventListener("input",e=>{
  if(e.target.id==="surah-search"){const q=e.target.value.trim();$("#surah-list").querySelectorAll(".list-item").forEach(el=>el.hidden=!surahNames[Number(el.dataset.surahNumber)-1].includes(q));}
});
boot();
