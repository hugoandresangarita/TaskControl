import {localReminderPlan} from './core.mjs?v=1.3';
const plugin=()=>globalThis.TC_LOCAL_NOTIFICATIONS||globalThis.Capacitor?.Plugins?.LocalNotifications;
const native=()=>!!plugin()&&!!globalThis.Capacitor?.isNativePlatform?.();
export function nativeAvailable(){return native()}
const KEY='tc-local-reminder-owner-v12';
function record(){try{return JSON.parse(localStorage.getItem(KEY)||'null')}catch{return null}}
export function localEnabled(uid){return record()?.uid===uid}
let queue=Promise.resolve();
function serialize(fn){const next=queue.catch(()=>{}).then(fn);queue=next;return next}
export async function disableLocal(){return serialize(async()=>{
 const p=plugin();if(!native())return;
 const pending=(await p.getPending()).notifications||[];
 if(pending.length)await p.cancel({notifications:pending.map(x=>({id:x.id}))});
 localStorage.removeItem(KEY);
})}
export async function enableLocal(actor,tasks,extra){
 if(!native())throw Error('Los avisos cerrados requieren la aplicación nativa Android o iOS.');
 let state=await plugin().checkPermissions();if(state.display!=='granted')state=await plugin().requestPermissions();
 if(state.display!=='granted')throw Error('Permite las notificaciones en los ajustes del dispositivo.');
 localStorage.setItem(KEY,JSON.stringify({uid:actor.id}));await syncLocal(actor,tasks,extra);
}
export async function syncLocal(actor,tasks,extra){return serialize(async()=>{
 if(!native())return;const rec=record(),p=plugin();
 if(!rec||rec.uid!==actor?.id||!actor?.active){
  const pending=(await p.getPending()).notifications||[];
  if(pending.length)await p.cancel({notifications:pending.map(x=>({id:x.id}))});
  if(rec?.uid!==actor?.id||!actor?.active)localStorage.removeItem(KEY);
  return;
 }
 if((await p.checkPermissions()).display!=='granted')return;
 const plan=localReminderPlan(actor,tasks,Date.now(),extra),pending=(await p.getPending()).notifications||[];
 const wanted=new Map(plan.map(x=>[x.id,x])),existing=new Set(pending.map(x=>x.id));
 const remove=pending.filter(x=>!wanted.has(x.id));if(remove.length)await p.cancel({notifications:remove.map(x=>({id:x.id}))});
 const add=plan.filter(x=>!existing.has(x.id));
 if(add.length)await p.schedule({notifications:add.map(x=>({id:x.id,title:'TaskControl Pro',body:'Es hora de consultar tus actividades y recordatorios.',schedule:{at:new Date(x.at),allowWhileIdle:true},extra:{taskcontrol:true}}))});
})}
