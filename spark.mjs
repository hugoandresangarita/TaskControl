import * as C from './core.mjs?v=3.0';
import {nativeAvailable,enableLocal,disableLocal,syncLocal,localEnabled} from './native-reminders.mjs?v=3.0';
export async function createSparkBackend(cfg,sdk=null){
 const ver='12.9.0',url='https://www.gstatic.com/firebasejs/'+ver+'/firebase-';
 const [fa,A,F]=sdk||await Promise.all([import(url+'app.js'),import(url+'auth.js'),import(url+'firestore.js')]);
 const app=fa.initializeApp(cfg),auth=A.getAuth(app),db=F.getFirestore(app);
 const root=F.doc(db,'companies','main'),members=F.collection(root,'members'),bases=F.collection(root,'templates'),tasks=F.collection(root,'tasks'),notices=F.collection(root,'workerNotices'),settings=F.doc(root,'config','settings');
 const doc=(col,id)=>F.doc(col,id),rows=s=>s.docs.map(d=>({...d.data(),id:d.id})),read=ref=>F.getDocFromServer(ref);
 const rquery=q=>F.getDocsFromServer(q),get=(col,id)=>read(doc(col,id)),stamp=(t)=>({...t,dueAt:F.Timestamp.fromMillis(C.dueStartMs(t.dueDate)),history:(t.history||[]).map(e=>e.at===null?{...e,at:Date.now()}:e)});
 const me=async()=>{if(!auth.currentUser)throw Object.assign(Error('Inicia sesión.'),{code:'unauthenticated'});const s=await get(members,auth.currentUser.uid);if(!s.exists()||!s.data().active)throw Object.assign(Error('Cuenta sin acceso.'),{code:'permission-denied'});return {...s.data(),id:s.id}};
 const mustAdmin=a=>{if(a.role!=='admin')throw Object.assign(Error('Solo el administrador.'),{code:'permission-denied'})};
 const cfgRead=async()=>{const s=await read(settings);if(!s.exists())throw Error('Falta inicializar la configuración de la empresa.');return s.data()};
 const hydrate=(t,extra)=>C.hydrateTask(t,extra);
 const range=(from,to)=>{const m=[];for(let x=from;x<=to;x=C.shiftMonth(x,1)){m.push(x);if(m.length>=12)break}return m};
 async function reconcile(id,months,day,extra,updated=null,move=null){
  const known=rows(await rquery(F.query(tasks,F.where('templateId','==',id)))).filter(t=>months.includes(t.period)||(updated&&C.startBoundaryCorrection(updated,t,extra)));
  await F.runTransaction(db,async tx=>{
   if(move)updated=null;
   const ref=doc(bases,id),[snap,lock]=await Promise.all([tx.get(ref),tx.get(settings)]);
   if(!snap.exists()&&!updated&&!move) return;
   const old=snap.exists()?{...snap.data(),id}:null;
   if(updated&&old?.archived)throw Error('La tarea base fue eliminada.');
   if(updated&&old&&updated.version!==(old.version||1)+1)throw Error('La tarea base cambió; vuelve a abrirla.');
   if(updated&&!old&&updated.version!==1)throw Error('Registro ya modificado.');
   if(move){
    if(!old||!old.active||old.archived||old.frequency!=='monthly'||(old.version||1)!==move.version)throw Error('La tarea cambió; actualiza antes de moverla.');
    const roster=move.templates.map(t=>t.id===id?old:t);
    const distributionOrder=move.sourceDay==null?C.distributionReorder(lock.data().distributionOrder||{},roster,id,move.day,move.beforeId):C.referenceReorder(lock.data().distributionOrder||{},roster,id,move.sourceDay,move.day,move.beforeId,move.firstWeekday);
    if(Number(old.day)===move.day){tx.update(settings,{distributionOrder});return}
    // Transaction will read the actual current occurrence before deciding when the change takes effect.
    updated={...old,day:move.day,version:(old.version||1)+1};move.order=distributionOrder;
   }
   let t=updated||old;
   const member=await tx.get(doc(members,t.assigneeId));
   if(t.active&&(!member.exists()||!member.data().active||member.data().role!=='worker'))throw Error('Responsable inactivo. Reasigna la tarea base.');
   const ids=new Set(known.map(x=>x.id));for(const month of months)for(const day of C.nominalDates(t,month,extra))ids.add(t.id+'_'+day);
   const docs=await Promise.all([...ids].map(k=>tx.get(doc(tasks,k))));
   const existing=docs.filter(d=>d.exists()).map(d=>hydrate({...d.data(),id:d.id},extra));
   if(move){t=C.moveMonthlySchedule(old,move.day,day,existing,extra);updated=t;}
   const changes=C.reconcileTemplate(t,months,existing,day,extra);
   if(changes.length>450)throw Error('Demasiadas ocurrencias en una operación.');
   if(updated)tx.set(ref,updated);
   for(const x of changes)tx.set(doc(tasks,x.id),stamp(x));
   if(updated||changes.length)tx.update(settings,{revision:(lock.data().revision||0)+1,...(move?{distributionOrder:move.order}:{})});
  });
 }
 // Repair legacy dates and open instructions when an administrator synchronizes, with transactional
 // rechecks to preserve executions that may have been registered in another session.
 async function repairOpenOccurrences(templates,activity,extra){
  const basesById=new Map(templates.map(t=>[t.id,t]));
  const candidates=activity.filter(t=>basesById.has(t.templateId)&&C.repairOpenTask(basesById.get(t.templateId),t,extra));
  const changes=new Map();
  for(let i=0;i<candidates.length;i+=100){
   const part=candidates.slice(i,i+100);
   const corrected=await F.runTransaction(db,async tx=>{
    const baseIds=[...new Set(part.map(t=>t.templateId))];
    const [baseSnaps,taskSnaps,lock]=await Promise.all([Promise.all(baseIds.map(id=>tx.get(doc(bases,id)))),Promise.all(part.map(t=>tx.get(doc(tasks,t.id)))),tx.get(settings)]);
    const current=new Map(baseSnaps.filter(s=>s.exists()).map(s=>[s.id,{...s.data(),id:s.id}]));
    const fixed=[];
    for(const snap of taskSnaps){if(!snap.exists())continue;const raw=hydrate({...snap.data(),id:snap.id},extra),base=current.get(raw.templateId);if(!base)continue;const next=C.repairOpenTask(base,raw,extra);if(next){const stamped=stamp(next);tx.set(doc(tasks,next.id),stamped);fixed.push(stamped)}}
    if(fixed.length)tx.update(settings,{revision:(lock.data().revision||0)+1});
    return fixed;
   });
   for(const next of corrected)changes.set(next.id,hydrate(next,extra));
  }
  return activity.map(t=>changes.get(t.id)||t);
 }
 async function ensure(a,config){
  if(a.role!=='admin')return;
  const day=C.todayBogota(),current=C.monthKey(day),through=C.shiftMonth(current,3);
  if(config.generatedThrough&&config.generatedThrough>=through)return;
  const first=config.generatedThrough?C.shiftMonth(config.generatedThrough,1):config.startMonth||current;
  const months=range(first,through);if(!months.length)return;
  const all=rows(await rquery(bases));
  for(let i=0;i<months.length;i+=4){
   const batch=months.slice(i,i+4);
   for(const t of all)await reconcile(t.id,batch,day,config.extra||[]);
   await F.runTransaction(db,async tx=>{const snap=await tx.get(settings);if(!snap.exists())throw Error('Configuración inexistente.');if(!snap.data().generatedThrough||snap.data().generatedThrough<batch.at(-1))tx.update(settings,{generatedThrough:batch.at(-1)})})
  }
 }
 // Worker-created templates are saved with an immutable supervision event before occurrence sync.
 async function ownBases(a){return rows(await rquery(F.query(bases,F.where('assigneeId','==',a.id)))).filter(t=>C.canGenerateOwnBase(t,a))}
 async function syncWorkerBase(a,base,config,activity=null){
  const day=C.todayBogota(),cur=C.monthKey(day),last=C.shiftMonth(cur,3),extra=config.extra||[];
  const own=(activity||rows(await rquery(F.query(tasks,F.where('assigneeId','==',a.id))))).filter(t=>t.templateId===base.id).map(t=>hydrate(t,extra));
  const changes=C.workerOccurrenceChanges(base,range(cur,last),own,day,extra);
  // Small transactions stay below Firestore's rule document-access limits.
  for(let i=0;i<changes.length;i+=4){const batch=changes.slice(i,i+4);
   await F.runTransaction(db,async tx=>{
    const snap=await tx.get(doc(bases,base.id)),lock=await tx.get(settings);
    if(!snap.exists()||!C.canGenerateOwnBase(snap.data(),a)||snap.data().version!==base.version)throw Error('La tarea cambió; actualiza los datos.');
    const docs=await Promise.all(batch.map(t=>tx.get(doc(tasks,t.id))));
    let changed=false;
    for(let j=0;j<batch.length;j++){
     const fresh=batch[j],d=docs[j];
     if(d.exists()||fresh.status!=='pending')continue;
     tx.set(doc(tasks,fresh.id),stamp(fresh));changed=true;
    }
    if(changed)tx.update(settings,{revision:(lock.data().revision||0)+1});
   });
  }
 }
 async function saveWorkerBase(actor,data){
  if(data.id)throw Error('Solo el administrador puede editar tareas base existentes.');
  const day=C.todayBogota(),id=actor.id+'~'+crypto.randomUUID(),ref=doc(bases,id);
  const value=await F.runTransaction(db,async tx=>{
   const [snap,lock]=await Promise.all([tx.get(ref),tx.get(settings)]);
   const old=snap.exists()?snap.data():null;
   if(old)throw Error('Identificador ya utilizado.');
   const next=C.workerBaseValue(data.raw,old,actor,day,id);
   const stampTime=F.serverTimestamp(),eventId=id+'~'+next.version;
   const saved={...next,createdAt:stampTime,updatedAt:stampTime};
   tx.set(ref,saved);
   tx.set(doc(notices,eventId),{id:eventId,templateId:id,version:next.version,action:'created',actorId:actor.id,actorName:actor.name,title:next.title,at:stampTime,seen:false,snapshot:saved});
   tx.update(settings,{revision:(lock.data().revision||0)+1});return saved;
  });
  try{await syncWorkerBase(actor,value,await cfgRead());return {id}}catch(err){return {id,generationPending:true,message:'Tarea base guardada. La generación quedó pendiente de sincronización.'}}
 }
 function localInbox(a,activity,extra){
  const key='tc-inbox-v12-'+a.id;let inbox=[];try{inbox=JSON.parse(localStorage.getItem(key)||'[]')}catch{}
  const day=C.todayBogota();for(const slot of C.reminderSlots(a,day,C.clockBogota(),extra)){
   if(inbox.some(r=>r.id===C.reminderKey(day,slot)))continue;
   const r=C.buildReminder(a,activity,day,slot,Date.now(),extra);if(r)inbox.push(r)
  }
  inbox=inbox.sort((a,b)=>b.scheduledAt-a.scheduledAt).slice(0,60);localStorage.setItem(key,JSON.stringify(inbox));return inbox;
 }
 const initial={login:(email,pwd)=>A.signInWithEmailAndPassword(auth,email,pwd),reset:email=>A.sendPasswordResetEmail(auth,email),logout:async()=>{await disableLocal().catch(()=>{});await A.signOut(auth)},onAuth:fn=>A.onAuthStateChanged(auth,fn),nativeAvailable,localEnabled,enableLocal,disableLocal,syncLocal};
 initial.watchNotices=fn=>F.onSnapshot(F.query(notices,F.where('seen','==',false)),s=>fn(rows(s)),()=>{});
 initial.call=async(name,data={})=>{
  const actor=await me();
  if(name==='getWorkspace'){
   const config=await cfgRead();await ensure(actor,config);
   let adminNotices=[];
   if(actor.role==='worker'){const own=await ownBases(actor);if(own.length){const activity=rows(await rquery(F.query(tasks,F.where('assigneeId','==',actor.id))));for(const base of own)if(!base.monthlyDayHistory?.length)await syncWorkerBase(actor,base,config,activity).catch(err=>{console.warn('Generación pendiente',err.code||err.message)})}}
   else {adminNotices=rows(await rquery(notices));const day=C.todayBogota(),cur=C.monthKey(day),last=C.shiftMonth(cur,3);for(const id of new Set(adminNotices.filter(n=>!n.seen).map(n=>n.templateId)))await reconcile(id,range(cur,last),day,config.extra||[])}
   const [r,b,t]=await Promise.all([actor.role==='admin'?rquery(members):Promise.resolve(null),actor.role==='admin'?rquery(bases):rquery(F.query(bases,F.where('assigneeId','==',actor.id))),rquery(actor.role==='admin'?tasks:F.query(tasks,F.where('assigneeId','==',actor.id)))]);
   const extra=config.extra||[];
   if(actor.role==='admin'){const legacy=t.docs.filter(d=>!d.data().dueAt);for(let i=0;i<legacy.length;i+=350){const batch=F.writeBatch(db);for(const d of legacy.slice(i,i+350))batch.update(d.ref,{dueAt:F.Timestamp.fromMillis(C.dueStartMs(d.data().dueDate)),calendarExtra:d.data().calendarExtra||extra});await batch.commit()}}
   let activity=rows(t).map(x=>hydrate(x,extra));
   if(actor.role==='admin')activity=await repairOpenOccurrences(b?rows(b):[],activity,extra);
   const latest=await me();
   if(latest.role!==actor.role)throw Error('Tu perfil cambió. Inicia sesión nuevamente.');
   return {actor:latest,model:{members:r?rows(r):[latest],templates:b?rows(b):[],notices:adminNotices,tasks:activity,extra,startMonth:config.startMonth||'',distributionOrder:config.distributionOrder||{},reminders:localInbox(latest,activity,extra)}};
  }
  if(name==='markReminderRead'){const key='tc-inbox-v12-'+actor.id;let r=JSON.parse(localStorage.getItem(key)||'[]');r=r.map(x=>x.id===data.id?{...x,readAt:x.readAt||Date.now()}:x);localStorage.setItem(key,JSON.stringify(r));return {ok:true}}
  if(name==='taskAction'){
   const config=await cfgRead(),ref=doc(tasks,data.id);
   await F.runTransaction(db,async tx=>{
    const [s,m,lock]=await Promise.all([tx.get(ref),tx.get(doc(members,actor.id)),tx.get(settings)]);if(!s.exists()||!m.exists()||!m.data().active)throw Error('Actividad inexistente o cuenta inactiva.');
    const a={...m.data(),id:m.id},old=hydrate({...s.data(),id:s.id},config.extra||[]),note=String(data.note||'').trim();
    if(note.length>3000)throw Error('Observación demasiado larga.');
    if(data.action==='complete'){
     if(!C.openTask(old))throw Error('Actividad no disponible.');
     if(a.role!=='admin'&&old.assigneeId!==a.id)throw Error('Actividad ajena.');
     const execution={actorId:a.id,actor:a.name,role:a.role,at:F.serverTimestamp(),note,...(old.status==='returned'?{previousStatus:'returned'}:{})};
     tx.update(ref,{status:a.role==='admin'?'doneAdmin':old.reviewRequired?'awaitingReview':'doneWorker',execution,review:null});
    }else if(data.action==='undo'){
     const raw=s.data(),next=C.applyAction(old,'undo',a,Date.now(),note,config.extra||[]);
     const event={...next.history.at(-1),execution:raw.execution};
     tx.update(ref,{status:C.undoStatus(raw),execution:null,review:null,history:[...(raw.history||[]),event]});
    }else if(data.action==='postpone'){
     const raw=s.data(),next=C.postponeTask(old,a,Date.now(),data.date,note,config.extra||[]);
     tx.update(ref,{postponedTo:next.postponedTo,history:[...(raw.history||[]),next.history.at(-1)]});
    }else{
     mustAdmin(a);if(data.action==='cancel')tx.update(settings,{revision:(lock.data().revision||0)+1});if(data.action==='return'){const assigned=await tx.get(doc(members,old.assigneeId));if(!assigned.exists()||!assigned.data().active)throw Error('Reactiva al responsable antes de devolver la actividad.');tx.update(settings,{revision:(lock.data().revision||0)+1})}tx.set(ref,stamp(C.applyAction(old,data.action,a,Date.now(),note,config.extra||[])))
    }
   });return {ok:true};
  }
  if(name==='saveTemplate'&&actor.role==='worker')return saveWorkerBase(actor,data);
  if(name==='ackNotice'){mustAdmin(actor);await F.runTransaction(db,async tx=>{const ref=doc(notices,data.id),snap=await tx.get(ref);if(snap.exists()&&!snap.data().seen)tx.update(ref,{seen:true,seenAt:F.serverTimestamp(),seenBy:actor.id})});return {ok:true}}
  mustAdmin(actor);
  if(name==='saveMember'){
   if(data.id){
    const ref=doc(members,data.id);let member;
    await F.runTransaction(db,async tx=>{const s=await tx.get(ref);if(!s.exists())throw Error('Usuario inexistente.');const old={...s.data(),id:s.id};member={...old,...C.validateMember(data.raw,old)};tx.update(ref,{name:member.name,email:member.email,reminders:member.reminders})});
    return {member,created:false};
   }
   const value=C.validateMember(data.raw),secondary=fa.initializeApp(cfg,'provision-'+crypto.randomUUID()),secondaryAuth=A.getAuth(secondary);
   try{
    await A.setPersistence(secondaryAuth,A.inMemoryPersistence);
    const secret=Array.from(crypto.getRandomValues(new Uint8Array(32))).map(n=>n.toString(16).padStart(2,'0')).join('')+'Aa1!';
    const user=(await A.createUserWithEmailAndPassword(secondaryAuth,value.email,secret)).user;
    const member={...value,id:user.uid};
    try{await F.setDoc(doc(members,user.uid),member)}catch(e){await A.deleteUser(user).catch(()=>{});throw e}
    return {member,created:true};
   }finally{await A.signOut(secondaryAuth).catch(()=>{});await fa.deleteApp(secondary)}
  }
  if(name==='archiveTemplate'){
   const cfg=await cfgRead(),ref=doc(bases,data.id);
   const known=rows(await rquery(F.query(tasks,F.where('templateId','==',data.id)))).filter(C.openTask);
   if(known.length>450)throw Error('Hay más de 450 pendientes. Elimina algunas ocurrencias antes de eliminar la tarea base.');
   await F.runTransaction(db,async tx=>{
    const [snap,lock,m]=await Promise.all([tx.get(ref),tx.get(settings),tx.get(doc(members,actor.id))]);
    if(!snap.exists()||!m.exists()||!m.data().active)throw Error('Tarea base o cuenta inexistente.');
    if((lock.data().revision||0)!==(cfg.revision||0))throw Error('Las actividades cambiaron. Actualiza e intenta nuevamente.');
    const a={...m.data(),id:m.id};mustAdmin(a);
    const fresh=await Promise.all(known.map(t=>tx.get(doc(tasks,t.id))));
    const plan=C.archiveTemplate({...snap.data(),id:snap.id},fresh.filter(d=>d.exists()).map(d=>hydrate({...d.data(),id:d.id},cfg.extra||[])),a,Date.now(),data.note);
    tx.set(ref,plan.base);for(const t of plan.cancelled)tx.set(doc(tasks,t.id),stamp(t));
    tx.update(settings,{revision:(lock.data().revision||0)+1});
   });return {ok:true};
  }
  if(name==='reorderReferenceDay'){
   const templates=rows(await rquery(bases)),id=String(data.id||''),day=Number(data.day),first=Number(data.firstWeekday),beforeId=String(data.beforeId||'');
   await F.runTransaction(db,async tx=>{
    const [snap,lock]=await Promise.all([tx.get(doc(bases,id)),tx.get(settings)]);
    if(!snap.exists()||(snap.data().version||1)!==Number(data.version))throw Error('La tarea cambió; actualiza antes de moverla.');
    const current={...snap.data(),id},roster=templates.map(t=>t.id===id?current:t);
    const distributionOrder=C.referenceReorder(lock.data().distributionOrder||{},roster,id,day,day,beforeId,first);
    tx.update(settings,{distributionOrder});
   });return {ok:true};
  }
  if(name==='moveMonthlyTemplate'){
   const config=await cfgRead(),day=C.todayBogota(),cur=C.monthKey(day),last=config.generatedThrough&&config.generatedThrough>C.shiftMonth(cur,3)?config.generatedThrough:C.shiftMonth(cur,3);
   const templates=rows(await rquery(bases));
   await reconcile(data.id,range(cur,last),day,config.extra||[],null,{day:Number(data.day),beforeId:String(data.beforeId||''),version:Number(data.version),templates,sourceDay:data.sourceDay==null?null:Number(data.sourceDay),firstWeekday:data.firstWeekday==null?1:Number(data.firstWeekday)});
   return {ok:true};
  }
  if(name==='saveTemplate'){
   const config=await cfgRead(),day=C.todayBogota(),cur=C.monthKey(day),last=config.generatedThrough&&config.generatedThrough>C.shiftMonth(cur,3)?config.generatedThrough:C.shiftMonth(cur,3);
   const id=data.id||F.doc(bases).id,oldSnap=data.id?await get(bases,id):null,old=oldSnap?.exists()?oldSnap.data():null;
   const member=await get(members,data.raw.assigneeId);if(!member.exists()||!member.data().active||member.data().role!=='worker')throw Error('Responsable inválido.');
   const value=C.configureTemplateStart(C.validateTemplate(data.raw,[member.id],day,id,(old?.version||0)+1),data.raw,old,day);
   if(old?.workerOwned)Object.assign(value,{workerOwned:true,createdBy:old.createdBy,createdByName:old.createdByName,createdAt:old.createdAt,updatedBy:actor.id,updatedAt:F.serverTimestamp(),scheduleEffectiveDate:C.addDays(day,1)});
   await reconcile(id,range(cur,last),day,config.extra||[],value);return {id};
  }
  if(name==='importSeed'){
   const config=await cfgRead(),day=C.todayBogota(),cur=C.monthKey(day),last=C.shiftMonth(cur,3);
   const target=await get(members,data.assigneeId);if(!target.exists()||!target.data().active||target.data().role!=='worker')throw Error('Responsable inválido.');
   if(!Array.isArray(data.raw)||data.raw.length>100)throw Error('Archivo inicial inválido.');
   const seen=new Set();let count=0;
   for(const raw of data.raw){
    if(!/^[a-zA-Z0-9_-]{1,80}$/.test(raw.id)||seen.has(raw.id))throw Error('Identificador duplicado o inválido.');seen.add(raw.id);
    const id='seed-'+raw.id;
    const s=await get(bases,id);if(s.exists()){await reconcile(id,range(cur,last),day,config.extra||[]);continue}
    const value=C.validateTemplate({...raw,assigneeId:target.id},[target.id],day,id,1);
    if(raw.startDate||raw.frequency==='duration'){Object.assign(value,C.configureTemplateStart(value,raw,null,day));}else{value.startMonth=config.startMonth&&config.startMonth>cur?config.startMonth:cur;value.startDate='';}
    await reconcile(id,range(cur,last),day,config.extra||[],value);count++;
   }return {count};
  }
  if(name==='reassignActivity'){
   const config=await cfgRead(),ref=doc(tasks,data.id);
   await F.runTransaction(db,async tx=>{const [s,target,lock]=await Promise.all([tx.get(ref),tx.get(doc(members,data.toId)),tx.get(settings)]);if(!s.exists()||!target.exists())throw Error('Actividad o responsable inexistente.');tx.set(ref,stamp(C.reassignTask(hydrate({...s.data(),id:s.id},config.extra||[]),{...target.data(),id:target.id},actor,Date.now())));tx.update(settings,{revision:(lock.data().revision||0)+1})});
   return {ok:true};
  }
  if(name==='setMemberActive'||name==='transferAssignments'){
   const fromId=data.id||data.fromId,config=await cfgRead(),fromRef=doc(members,fromId);
   const [b,t]=await Promise.all([rquery(F.query(bases,F.where('assigneeId','==',fromId))),rquery(F.query(tasks,F.where('assigneeId','==',fromId)))]);
   const relevantBases=b.docs.filter(d=>d.data().active),relevantTasks=t.docs.filter(d=>C.openTask(d.data()));
   if(relevantBases.length+relevantTasks.length>450)throw Error('Demasiadas obligaciones; reasigna algunas individualmente.');
   return F.runTransaction(db,async tx=>{
    const [from,lock]=await Promise.all([tx.get(fromRef),tx.get(settings)]);if((lock.data().revision||0)!==(config.revision||0))throw Error('Las asignaciones han cambiado. Actualiza e intenta de nuevo.');if(!from.exists()||from.data().role!=='worker')throw Error('Solo colaboradores.');
    const [bs,ts]=await Promise.all([Promise.all(relevantBases.map(d=>tx.get(d.ref))),Promise.all(relevantTasks.map(d=>tx.get(d.ref)))]);
    const base=bs.filter(d=>d.exists()).map(d=>({...d.data(),id:d.id})),activity=ts.filter(d=>d.exists()).map(d=>hydrate({...d.data(),id:d.id},config.extra||[]));
    if(name==='setMemberActive'){
     const blockers=C.blockingAssignments(fromId,base,activity);if(!data.active&&(blockers.bases||blockers.pending))throw Error('Reasigna primero sus obligaciones.');
     tx.update(fromRef,{active:!!data.active});tx.update(settings,{revision:(lock.data().revision||0)+1});return {active:!!data.active};
    }
    const target=await tx.get(doc(members,data.toId));if(!target.exists())throw Error('Colaborador destino inexistente.');
    const plan=C.planTransfer({...from.data(),id:from.id},{...target.data(),id:target.id},actor,base,activity,Date.now());
    for(const x of plan.bases)tx.set(doc(bases,x.id),x);
    for(const x of plan.pending)tx.set(doc(tasks,x.id),stamp(x));
    tx.update(settings,{revision:(lock.data().revision||0)+1});
    return {bases:plan.bases.length,pending:plan.pending.length};
   });
  }
  throw Error('Operación desconocida.');
 };
 return initial;
}
