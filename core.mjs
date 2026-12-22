export const TZ='America/Bogota';
export const CATEGORIES=['Administración','Cartera y cobros','Finanzas','Jurídico','Oficina','Servicios e inmuebles','Otros'];
// A stable visual category, independent of recurrence and execution status.
export const CATEGORY_COLORS=Object.freeze({'Administración':'category-admin','Cartera y cobros':'category-collections','Finanzas':'category-finance','Jurídico':'category-legal','Oficina':'category-office','Servicios e inmuebles':'category-property','Otros':'category-other'});
export function categoryColor(category){return Object.hasOwn(CATEGORY_COLORS,category)?CATEGORY_COLORS[category]:CATEGORY_COLORS.Otros}
// Empty selection means all categories; selecting individual chips is multi-select.
export function toggleCategorySelection(selected,category){
 if(category==='all')return [];
 const next=new Set((selected||[]).filter(c=>CATEGORIES.includes(c)));
 if(!CATEGORIES.includes(category))return [...next];
 if(next.has(category))next.delete(category);else next.add(category);
 return next.size===CATEGORIES.length?[]:CATEGORIES.filter(c=>next.has(c));
}
export function matchesCategorySelection(category,selected){
 return !selected?.length||selected.includes(CATEGORIES.includes(category)?category:'Otros');
}
export const FREQUENCIES={daily:'Diaria (laboral)',weekly:'Semanal',monthly:'Mensual',once:'Una vez',duration:'Duración predeterminada'};
export const dateKey=d=>d.toISOString().slice(0,10);
export const parseDate=s=>new Date(s+'T12:00:00Z');
export const addDays=(s,n)=>{const d=parseDate(s);d.setUTCDate(d.getUTCDate()+n);return dateKey(d)};
export const weekday=s=>parseDate(s).getUTCDay();
export const daysInMonth=(y,m)=>new Date(Date.UTC(y,m,0)).getUTCDate();
export const monthKey=s=>s.slice(0,7);
export const shiftMonth=(m,n)=>{let [y,mo]=m.split('-').map(Number);return dateKey(new Date(Date.UTC(y,mo-1+n,1))).slice(0,7)};
export const dateOf=(m,d)=>m+'-'+String(d).padStart(2,'0');
export function todayBogota(ms=Date.now()){return new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms))}
export const validDate=s=>typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseDate(s)) && dateKey(parseDate(s))===s;
export const validMonth=s=>typeof s==='string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
export const displayDate=s=>s?String(s).slice(0,10).split('-').reverse().join('/'):'—';
export const timeLabel=ms=>ms?new Intl.DateTimeFormat('es-CO',{timeZone:TZ,dateStyle:'short',timeStyle:'short'}).format(new Date(ms)):'—';
function easter(y){const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),n=Math.floor((h+l-7*m+114)/31),p=(h+l-7*m+114)%31+1;return dateOf(y+'-'+String(n).padStart(2,'0'),p)}
const monday=s=>addDays(s,(8-weekday(s))%7);
const cache=new Map();
export function holidays(y){
 if(cache.has(y))return cache.get(y);
 const h=new Map(),put=(s,n)=>h.set(s,h.has(s)?h.get(s)+' / '+n:n), fixed={'01-01':'Año Nuevo','05-01':'Día del Trabajo','07-20':'Independencia','08-07':'Batalla de Boyacá','12-08':'Inmaculada Concepción','12-25':'Navidad'}, moved={'01-06':'Reyes Magos','03-19':'San José','06-29':'San Pedro y San Pablo','08-15':'Asunción','10-12':'Día de la Diversidad Étnica y Cultural','11-01':'Todos los Santos','11-11':'Independencia de Cartagena'};
 for(const [k,v] of Object.entries(fixed))put(y+'-'+k,v);
 for(const [k,v] of Object.entries(moved))put(monday(y+'-'+k),v);
 const es=easter(y);put(addDays(es,-3),'Jueves Santo');put(addDays(es,-2),'Viernes Santo');put(addDays(es,43),'Ascensión');put(addDays(es,64),'Corpus Christi');put(addDays(es,71),'Sagrado Corazón');
 cache.set(y,h);return h
}
export function holidayName(s){return holidays(Number(s.slice(0,4))).get(s)||''}
export function isWorkday(s,extra=[]){return weekday(s)!==0&&!holidayName(s)&&!extra.includes(s)}
export function previousWorkday(s,extra=[]){let i=0;while(!isWorkday(s,extra)){s=addDays(s,-1);if(++i>370)throw Error('Calendario sin día laboral disponible')}return s}
export function nextWorkday(s,extra=[]){let i=0;while(!isWorkday(s,extra)){s=addDays(s,1);if(++i>370)throw Error('Calendario sin día laboral disponible')}return s}
export function workDelay(due,end,extra=[]){if(!due||!end||end<=due)return 0;let n=0;for(let d=addDays(due,1);d<=end;d=addDays(d,1))if(isWorkday(d,extra))n++;return n}
export function templateStartBoundary(t){
 const candidates=[t.startDate,validMonth(t.startMonth)?t.startMonth+'-01':'',t.frequency==='duration'?t.durationStart:''].filter(validDate).sort();
 return candidates.at(-1)||'';
}
// A bounded activity follows the standard advance rule, but never leaves its selected duration.
export function plannedDueDate(t,nominal,extra=[]){
 const due=previousWorkday(nominal,extra);
 if(t.frequency!=='duration'){const start=templateStartBoundary(t);return start&&nominal>=start&&due<start?nextWorkday(start,extra):due;}
 if(!validDate(t.durationStart)||!validDate(t.durationEnd)||nominal<t.durationStart||nominal>t.durationEnd)return null;
 const adjusted=due<t.durationStart?nextWorkday(t.durationStart,extra):due;
 return adjusted<=t.durationEnd?adjusted:null;
}
export function nominalDates(t,m,extra=[]){
 if(t.archived||!t.active||t.startMonth&&m<t.startMonth)return [];
 const [y,mo]=m.split('-').map(Number), n=daysInMonth(y,mo),boundary=templateStartBoundary(t);
 if(t.frequency==='once')return monthKey(t.date||'')===m&&(!boundary||t.date>=boundary)?[t.date]:[];
 if(t.frequency==='monthly'){const date=dateOf(m,Math.min(monthlyDayFor(t,m),n));return boundary&&date<boundary?[]:[date]}
 if(t.frequency==='duration'){
  if(!validDate(t.durationStart)||!validDate(t.durationEnd)||t.durationStart>t.durationEnd)return [];
  const first=dateOf(m,1),last=dateOf(m,n),start=t.durationStart>first?t.durationStart:first,end=t.durationEnd<last?t.durationEnd:last;
  if(start>end)return [];
  const mode=t.durationMode,anchor=addDays(t.durationStart,-((weekday(t.durationStart)+6)%7)),res=[];
  for(let date=start;date<=end;date=addDays(date,1)){
   const week=Math.floor((parseDate(date)-parseDate(anchor))/604800000);
   const matches=mode==='daily'?isWorkday(date,extra):mode==='weekly'?Array.isArray(t.weekdays)&&t.weekdays.includes(weekday(date))&&week%Number(t.weekInterval||1)===0:['dates','calendar'].includes(mode)&&Array.isArray(t.durationDates)&&t.durationDates.includes(date);
   if(matches&&plannedDueDate(t,date,extra))res.push(date);
  }
  return res;
 }
 const res=[];for(let d=1;d<=n;d++){const s=dateOf(m,d);if((!boundary||s>=boundary)&&(t.frequency==='daily'?isWorkday(s):t.weekdays.includes(weekday(s))))res.push(s)}return res
}
// Read-only schedule projection; does not generate or write Firestore records.
export function baseCalendarEntries(templates,month,extra=[]){
 if(!validMonth(month))return [];
 const end=dateOf(month,daysInMonth(Number(month.slice(0,4)),Number(month.slice(5)))),
  lastMonth=monthKey(nextWorkday(addDays(end,1),extra));
 const result=[];
 for(const t of templates){
  if(!t.active||t.archived)continue;
  const beginning=templateStartBoundary(t);
  const earliest=validDate(beginning)&&beginning<month+'-01'&&monthKey(nextWorkday(beginning,extra))===month?monthKey(beginning):month;
  for(let m=earliest;m<=lastMonth;m=shiftMonth(m,1)){
   for(const nominal of nominalDates(t,m,extra)){
    if(t.startDate&&nominal<t.startDate)continue;
    const dueDate=plannedDueDate(t,nominal,extra);
    if(dueDate&&monthKey(dueDate)===month)result.push({id:t.id+'_'+nominal,templateId:t.id,title:t.title,assigneeId:t.assigneeId,category:t.category,frequency:t.frequency,nominalDate:nominal,dueDate});
   }
  }
 }
 return result.sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.nominalDate.localeCompare(b.nominalDate)||a.title.localeCompare(b.title,'es'));
}
export function monthlyDayFor(t,month){return (t.monthlyDayHistory||[]).find(h=>month<=h.through)?.day||t.day}
export function moveMonthlySchedule(t,day,now,existing=[],extra=[]){
 if(!t||t.frequency!=='monthly'||!t.active||t.archived||!Number.isInteger(day)||day<1||day>31)throw Error('Solo se pueden mover tareas mensuales activas a un día del 1 al 31.');
 if(Number(t.day)===day)return t;
 const current=monthKey(now),prev=shiftMonth(current,-1),oldDay=monthlyDayFor(t,current);
 const oldNominal=nominalDates(t,current,extra)[0],candidate={...t,day,monthlyDayHistory:[]},newNominal=nominalDates(candidate,current,extra)[0];
 const immutable=existing.some(x=>x.period===current&&(x.manualCancelled||x.status!=='cancelled'&&(x.status!=='pending'||x.dueDate<now||x.history?.some(h=>['completed','undone','postponed'].includes(h.action)))));
 const defer=immutable||!!(oldNominal&&!newNominal)||!!(oldNominal&&plannedDueDate(t,oldNominal,extra)<now)||!!(newNominal&&plannedDueDate(candidate,newNominal,extra)<now)||(t.monthlyDayHistory||[]).some(h=>h.through>=current);
 const through=defer?current:prev,history=[...(t.monthlyDayHistory||[])];
 if(!history.length||history.at(-1).through<through)history.push({through,day:through===current?oldDay:t.day});
 return {...t,day,monthlyDayHistory:history,version:(t.version||1)+1};
}
// Configuration-only ordering; does not alter dates or execution records.
export function distributionReorder(order,templates,id,day,beforeId=''){
 const result=Object.fromEntries(Object.entries(order||{}).filter(([k,v])=>/^([1-9]|[12][0-9]|3[01])$/.test(k)&&Array.isArray(v)).map(([k,v])=>[k,v.filter(x=>x!==id)]));
 const source=templates.find(t=>t.id===id);
 if(!source||source.frequency!=='monthly'||!source.active||source.archived||!Number.isInteger(day)||day<1||day>31)throw Error('Solo se pueden ordenar tareas mensuales activas.');
 const ids=monthlyDistribution(templates,order).days[day-1].filter(t=>t.frequency==='monthly'&&t.templateId!==id).map(t=>t.templateId);
 const index=ids.indexOf(beforeId);ids.splice(index<0?ids.length:index,0,id);result[String(day)]=ids;return result;
}
// Nominal planning, independent of the selected month, year, start and holiday adjustments.
export function monthlyDistribution(templates,order={}){
 const days=Array.from({length:31},()=>[]),weekdays=Array.from({length:6},()=>[]);
 const add=(list,t,dates=[])=>list.push({templateId:t.id,title:t.title,assigneeId:t.assigneeId,category:t.category,frequency:t.frequency,dates,...(t.frequency==='duration'?{durationStart:t.durationStart,durationEnd:t.durationEnd,weekInterval:t.weekInterval||1}:{} )});
 for(const t of templates){
  if(!t.active||t.archived)continue;
  if(t.frequency==='monthly'&&Number.isInteger(Number(t.day))&&t.day>=1&&t.day<=31)add(days[Number(t.day)-1],t);
  else if(t.frequency==='once'&&validDate(t.date))add(days[Number(t.date.slice(-2))-1],t,[t.date]);
  else if(t.frequency==='duration'&&['dates','calendar'].includes(t.durationMode)){
   const grouped=new Map();
   for(const d of new Set(t.durationDates||[])){if(!validDate(d)||d<t.durationStart||d>t.durationEnd)continue;const n=Number(d.slice(-2));if(!grouped.has(n))grouped.set(n,[]);grouped.get(n).push(d)}
   for(const [n,dates] of grouped)add(days[n-1],t,dates.sort());
  }else if(t.frequency==='daily'||t.frequency==='duration'&&t.durationMode==='daily'){
   for(const day of weekdays)add(day,t);
  }else if(t.frequency==='weekly'||t.frequency==='duration'&&t.durationMode==='weekly'){
   for(const n of new Set(t.weekdays||[]))if(Number.isInteger(n)&&n>=1&&n<=6)add(weekdays[n-1],t);
  }
 }
 const alpha=(a,b)=>a.title.localeCompare(b.title,'es')||a.templateId.localeCompare(b.templateId);
 for(const [i,list] of days.entries()){const ranks=new Map((Array.isArray(order[String(i+1)])?order[String(i+1)]:[]).map((id,n)=>[id,n]));list.sort((a,b)=>Number(b.frequency==='monthly')-Number(a.frequency==='monthly')||(ranks.get(a.templateId)??Infinity)-(ranks.get(b.templateId)??Infinity)||alpha(a,b));}
 for(const list of weekdays)list.sort(alpha);
 return {days,weekdays};
}
// Reference month with all recurring workloads, no real calendar dates invented.
export function referenceMonthDistribution(templates,order={},firstWeekday=1){
 const {days,weekdays}=monthlyDistribution(templates,order);
 const first=Number.isInteger(firstWeekday)&&firstWeekday>=0&&firstWeekday<=6?firstWeekday:1;
 const offset=(first+6)%7;
 return days.map((fixed,i)=>{
  const weekday=(first+i)%7,week=Math.floor((offset+i)/7);
  const recurring=weekday===0?[]:weekdays[weekday-1].filter(t=>t.frequency!=='duration'||week%(t.weekInterval||1)===0);
  const items=[...fixed,...recurring.map(t=>({...t,referenceRoutine:true}))];
  const ranks=new Map((Array.isArray(order[String(i+1)])?order[String(i+1)]:[]).map((id,n)=>[id,n]));
  items.sort((a,b)=>(ranks.get(a.templateId)??Infinity)-(ranks.get(b.templateId)??Infinity));
  return {day:i+1,weekday,items};
 });
}
// Per-day display order of every card. Only a monthly base can cross days.
export function referenceReorder(order,templates,id,sourceDay,targetDay,beforeId='',firstWeekday=1){
 if(![sourceDay,targetDay].every(d=>Number.isInteger(d)&&d>=1&&d<=31)||!Number.isInteger(firstWeekday)||firstWeekday<0||firstWeekday>6)throw Error('Día de referencia inválido.');
 const source=templates.find(t=>t.id===id);
 const projection=referenceMonthDistribution(templates,order,firstWeekday);
 if(!source||!source.active||source.archived||!projection[sourceDay-1].items.some(t=>t.templateId===id))throw Error('La tarea no está en este día; actualiza la vista.');
 if(sourceDay!==targetDay&&source.frequency!=='monthly')throw Error('Solo las tareas mensuales pueden cambiar de día. Las demás se pueden ordenar dentro del mismo día.');
 const result=Object.fromEntries(Object.entries(order||{}).filter(([k,v])=>/^([1-9]|[12][0-9]|3[01])$/.test(k)&&Array.isArray(v)).map(([k,v])=>[k,[...new Set(v)]]));
 const target=projection[targetDay-1].items.map(x=>x.templateId).filter(x=>x!==id);
 if(beforeId&&beforeId!==id&&!target.includes(beforeId))throw Error('La posición cambió; actualiza la vista.');
 if(beforeId===id&&sourceDay===targetDay)return result;
 const index=target.indexOf(beforeId);target.splice(index<0?target.length:index,0,id);
 if(sourceDay!==targetDay)result[String(sourceDay)]=(result[String(sourceDay)]||[]).filter(x=>x!==id);
 // Keep saved positions of routines absent in the chosen weekday alignment.
 const hidden=(result[String(targetDay)]||[]).filter(x=>x!==id&&!target.includes(x));
 result[String(targetDay)]=[...target,...hidden];
 return result;
}
export function makeTask(t,nominal,extra=[]){
 return {id:t.id+'_'+nominal,templateId:t.id,period:monthKey(nominal),nominalDate:nominal,dueDate:plannedDueDate(t,nominal,extra),calendarExtra:[...extra],title:t.title,description:t.description,category:t.category,priority:t.priority,assigneeId:t.assigneeId,reviewRequired:t.reviewRequired,version:t.version||1,status:'pending',execution:null,review:null,history:[]};
}
export function taskStatus(t,now,extra=[]){
 if(t.status==='cancelled')return 'cancelled';
 if(t.status==='pending'||t.status==='returned')return t.dueDate<now&&workDelay(t.dueDate,now,extra)>0?'late':t.dueDate<=now?'due':'upcoming';
 if(t.status==='doneAdmin')return 'intervention';
 if(t.status==='awaitingReview')return 'review';
 return 'done'
}
// Status legend groups are shared by cards, counters and calendar detail filters.
export const CALENDAR_STATUS_FILTERS=Object.freeze(['due','late','review','done','upcoming']);
export function calendarStatusKey(t,now,extra=[]){
 const status=taskStatus(t,now,extra);return status==='intervention'?'late':status;
}
export function toggleCalendarStatus(selected,key){
 if(key==='all')return [];
 const next=new Set((selected||[]).filter(k=>CALENDAR_STATUS_FILTERS.includes(k)));
 if(!CALENDAR_STATUS_FILTERS.includes(key))return [...next];
 if(next.has(key))next.delete(key);else next.add(key);
 return next.size===CALENDAR_STATUS_FILTERS.length?[]:CALENDAR_STATUS_FILTERS.filter(k=>next.has(k));
}
export function matchesCalendarStatus(t,selected,now,extra=[]){
 return t.status!=='cancelled'&&(!selected?.length||selected.includes(calendarStatusKey(t,now,extra)));
}
export const openTask=t=>t.status==='pending'||t.status==='returned';
export const canReturnUnreviewed=t=>t.status==='doneWorker'&&!t.reviewRequired&&!t.review&&t.execution?.role==='worker';
export function executedEarly(t){return !!t.execution?.date&&t.execution.date<t.dueDate}
export const attentionDate=t=>openTask(t)&&validDate(t.postponedTo)&&t.postponedTo>t.dueDate?t.postponedTo:t.dueDate;
export function effectiveDate(t,now,extra=[]){const d=attentionDate(t);return openTask(t)&&d<now?nextWorkday(now,extra):d}
export const canUndoExecution=(t,a)=>!!t&&a?.active!==false&&a?.role==='worker'&&a.id===t.assigneeId&&t.execution?.actorId===a.id&&t.execution?.role==='worker'&&!t.review&&['awaitingReview','doneWorker'].includes(t.status);
export function undoStatus(t){return t.execution?.previousStatus==='returned'||(!t.execution?.previousStatus&&t.history?.at(-1)?.action==='returned')?'returned':'pending'}
export const canPostpone=(t,a)=>!!t&&!!a&&a.active!==false&&openTask(t)&&(a.role==='admin'||a.role==='worker'&&a.id===t.assigneeId);
export function postponeTask(original,a,ms,date,note='',extra=[]){
 if(!canPostpone(original,a))throw Error('No puedes posfechar esta actividad.');
 const day=todayBogota(ms);if(!validDate(date)||date<=day||date<=original.dueDate||!isWorkday(date,extra))throw Error('Elige un día hábil posterior a hoy y al vencimiento original.');
 if(date===original.postponedTo)throw Error('La actividad ya está posfechada para ese día.');
 note=String(note||'').trim();if(!note||note.length>3000)throw Error('Indica el motivo (máximo 3000 caracteres).');
 return {...structuredClone(original),postponedTo:date,history:[...(original.history||[]),{action:'postponed',actorId:a.id,actor:a.name,at:ms,note,from:attentionDate(original),to:date}]};
}
export function taskDelay(t,now,extra=[]){return openTask(t)?workDelay(t.dueDate,now,extra):t.execution?.delayDays||0}
export function validateTemplate(raw,assignees,now,id,version=1){
 const title=String(raw.title||'').trim(),description=String(raw.description||'').trim(),frequency=raw.frequency,day=Number(raw.day),date=String(raw.date||''),weekdays=[...new Set((Array.isArray(raw.weekdays)?raw.weekdays:[]).map(Number))].sort();
 if(!title||title.length>500||description.length>3000)throw Error('Nombre obligatorio (máximo 500 caracteres) / descripción máxima de 3000.');
 if(!Object.hasOwn(FREQUENCIES,frequency))throw Error('Frecuencia no válida.');
 if(!assignees.includes(raw.assigneeId))throw Error('El responsable no existe o no está activo.');
 if(!CATEGORIES.includes(raw.category))throw Error('Categoría no válida.');
 if(!['Normal','Alta','Urgente'].includes(raw.priority))throw Error('Prioridad inválida.');
 if(frequency==='monthly'&&(!Number.isInteger(day)||day<1||day>31))throw Error('Indique un día entre 1 y 31.');
 if(frequency==='weekly'&&(!weekdays.length||weekdays.some(d=>!Number.isInteger(d)||d<1||d>6)))throw Error('Seleccione de lunes a sábado.');
 if(frequency==='once'&&(!validDate(date)||date<now))throw Error('Indique una fecha actual o futura.');
 let duration={};
 if(frequency==='duration'){
  const durationStart=String(raw.durationStart||''),durationEnd=String(raw.durationEnd||''),durationMode=raw.durationMode,weekInterval=Number(raw.weekInterval??1),durationDates=[...new Set((Array.isArray(raw.durationDates)?raw.durationDates:[]).map(String))].sort();
  if(!validDate(durationStart)||!validDate(durationEnd)||durationEnd<durationStart)throw Error('Indique una fecha de inicio y fin válidas.');
  if(!['daily','weekly','dates','calendar'].includes(durationMode))throw Error('Seleccione cómo se repite dentro de la duración.');
  if(durationMode==='weekly'&&(!weekdays.length||weekdays.some(d=>!Number.isInteger(d)||d<1||d>6)||!Number.isInteger(weekInterval)||weekInterval<1||weekInterval>52))throw Error('Seleccione días de lunes a sábado y un intervalo de 1 a 52 semanas.');
  if(['dates','calendar'].includes(durationMode)&&(!durationDates.length||durationDates.length>366||durationDates.some(d=>!validDate(d)||d<durationStart||d>durationEnd)))throw Error('Seleccione entre 1 y 366 fechas válidas dentro de la duración.');
  duration={durationStart,durationEnd,durationMode,weekInterval:durationMode==='weekly'?weekInterval:1,durationDates:['dates','calendar'].includes(durationMode)?durationDates:[]};
  const probe={...duration,frequency:'duration',active:true,weekdays};
  let possible=durationMode==='daily'?nextWorkday(durationStart)<=durationEnd:['dates','calendar'].includes(durationMode)?durationDates.some(d=>plannedDueDate(probe,d)):false;
  if(durationMode==='weekly')for(let m=monthKey(durationStart),i=0;m<=monthKey(durationEnd)&&i<14&&!possible;m=shiftMonth(m,1),i++)possible=nominalDates(probe,m).length>0;
  if(!possible)throw Error('No hay días de ejecución hábiles dentro de esta duración. Ajusta las fechas o días seleccionados.');

 }
 return {id,title,description,category:raw.category,priority:raw.priority,assigneeId:raw.assigneeId,frequency,day:frequency==='monthly'?day:1,weekdays:frequency==='weekly'||frequency==='duration'&&duration.durationMode==='weekly'?weekdays:[],date:frequency==='once'?date:'',active:raw.active!==false,reviewRequired:raw.reviewRequired!==false,startMonth:monthKey(now),startDate:now,version,...duration}
}
// Explicit start date for recurring activities. Existing unchanged starts remain unchanged.
export function configureTemplateStart(value,raw,old,now){
 if(old?.frequency==='monthly'&&value.frequency==='monthly'&&old.monthlyDayHistory)value={...value,monthlyDayHistory:old.monthlyDayHistory};
 const oldShown=old?.startDate||(validMonth(old?.startMonth)?old.startMonth+'-01':'');
 const oldStart={startMonth:old?.startMonth||monthKey(now),startDate:old?.startDate||'',...(old?.startExplicit?{startExplicit:true}:{})};
 if(value.frequency==='duration'){
  const date=value.durationStart;
   if(date<now&&date!==old?.durationStart)throw Error('Seleccione una fecha de inicio actual o futura.');
  return {...value,startDate:date,startMonth:monthKey(date),startExplicit:true};
 }
 const chosen=String(raw.startDate||'');
 if(old&&oldShown===chosen&&old.frequency!=='duration'){if(value.frequency==='once'&&value.date<chosen)throw Error('La fecha de ejecución no puede ser anterior a la fecha de inicio.');return {...value,...oldStart};}
 if(!chosen){
  if(old)return {...value,...oldStart};
  const start=now;return {...value,startDate:start,startMonth:monthKey(start),startExplicit:true};
 }
 if(!validDate(chosen)||chosen<now)throw Error('Seleccione una fecha de inicio actual o futura.');
 if(value.frequency==='once'&&value.date<chosen)throw Error('La fecha de ejecución no puede ser anterior a la fecha de inicio.');
 return {...value,startDate:chosen,startMonth:monthKey(chosen),startExplicit:true};
}
// Correct generated, never-executed occurrences before the base's official start.
// Executed/reviewed/returned and manually cancelled tasks are deliberately untouched.
export function startBoundaryCorrection(base,task,extra=[]){
 const start=templateStartBoundary(base);
 if(base.workerOwned||!start||task.templateId!==base.id||task.status!=='pending'||task.manualCancelled||task.execution||(task.history||[]).some(e=>['completed','undone','postponed'].includes(e.action)||e.execution))return null;
 if(validDate(task.nominalDate)&&task.nominalDate<start)return {...task,status:'cancelled',history:[...(task.history||[]),{action:'cancelled',at:null,actor:'Sistema',note:'Retirada automática: fecha anterior al inicio de la tarea base ('+displayDate(start)+').'}]};
 if(validDate(task.nominalDate)&&validDate(task.dueDate)&&task.nominalDate>=start&&task.dueDate<start){
  const due=plannedDueDate(base,task.nominalDate,extra);
  if(due&&due>=start)return {...task,dueDate:due,history:[...(task.history||[]),{action:'templateUpdated',at:null,actor:'Sistema',note:'Vencimiento corregido para respetar el inicio de la tarea base.'}]};
 }
 return null;
}
// Update instructions even on overdue or returned occurrences, never on closed history.
export function repairOpenTask(base,task,extra=[]){
 const boundary=startBoundaryCorrection(base,task,extra),current=boundary||task;
 if(base.archived||current.templateId!==base.id||!openTask(current)||current.manualCancelled||typeof base.description!=='string'||(current.description??'')===base.description)return boundary;
 return {...current,description:base.description,history:[...(current.history||[]),{action:'instructionsUpdated',at:null,actor:'Sistema',note:'Instrucciones anteriores: '+(current.description||'Sin instrucciones adicionales')}]};
}
export function latestReturn(t){return [...(t.history||[])].reverse().find(e=>e.action==='returned')||null}
export function matchesTaskList(t,filter,day,extra=[],dates={}){
 if(t.status==='cancelled')return false;
 const {month='',from='',to=''}=dates;
 if(month&&(t.period||monthKey(t.nominalDate||t.dueDate))!==month)return false;
 if(from&&t.dueDate<from||to&&t.dueDate>to||from&&to&&from>to)return false;
 return filter==='all'?openTask(t)&&attentionDate(t)<=day:filter==='late'?openTask(t)&&taskDelay(t,day,extra)>0:filter==='future'?openTask(t)&&attentionDate(t)>day:filter==='returned'?t.status==='returned':filter==='review'?t.status==='awaitingReview':filter==='done'?['doneWorker','doneAdmin'].includes(t.status):filter==='doneWorker'?t.status==='doneWorker':true;
}
export function reconcileTemplate(t,months,existing,now,extra=[]){
 const initial=existing.map(x=>repairOpenTask(t,x,extra));
 const map=new Map(existing.map((x,i)=>[x.id,initial[i]||x])),changes=initial.filter(Boolean);
 existing=[...map.values()];
 for(const month of months){
  const expected=new Map(nominalDates(t,month,extra).map(n=>[t.id+'_'+n,makeTask(t,n,extra)]));
  for(const [id,fresh] of expected){
   if(t.startDate&&fresh.nominalDate<t.startDate&&!map.has(id))continue;
   const old=map.get(id);
   if(old?.assigneeOverride){fresh.assigneeId=old.assigneeId;fresh.assigneeOverride=true}
   if(!old){if(!t.workerOwned||!t.scheduleEffectiveDate||fresh.dueDate>=t.scheduleEffectiveDate)changes.push(fresh);continue}
   if(old.manualCancelled)continue;
   if((old.status==='pending'||old.status==='cancelled')&&(t.workerOwned?old.dueDate>now:old.dueDate>=now)&&old.version!==fresh.version&&!old.history.some(x=>['completed','undone','postponed'].includes(x.action))){
    changes.push({...fresh,history:[...old.history,{action:'templateUpdated',at:null,actor:'Sistema',...(old.assigneeId!==fresh.assigneeId?{fromAssigneeId:old.assigneeId,toAssigneeId:fresh.assigneeId,note:'Responsable actualizado en la tarea base'}:{})}]})
   }
  }
  for(const old of existing)if(old.period===month&&!expected.has(old.id)&&old.status==='pending'&&(t.workerOwned?old.dueDate>now:old.dueDate>=now)&&!old.history.some(x=>['completed','undone','postponed'].includes(x.action)))changes.push({...old,status:'cancelled',history:[...old.history,{action:'cancelled',at:null,actor:'Sistema'}]});
 }
 return [...new Map(changes.map(x=>[x.id,x])).values()];
}
export function applyAction(original,action,actor,ms,note='',extra=[]){
 const t=structuredClone(original),day=todayBogota(ms),admin=actor.role==='admin';
 if(actor.active===false)throw Error('Cuenta desactivada.');
 if(!admin&&actor.id!==t.assigneeId)throw Error('No tienes acceso a esta tarea.');
 if(!['complete','approve','return','cancel','undo'].includes(action))throw Error('Acción no válida.');
 note=String(note||'').trim();if(note.length>3000)throw Error('Observación demasiado larga.');
 const evt={action:'',actorId:actor.id,actor:actor.name,at:ms,note};
 if(action==='undo'){
  if(!canUndoExecution(t,actor))throw Error('Solo puedes desmarcar tu propia ejecución sin aprobación.');
  evt.action='undone';evt.execution={...t.execution};evt.note=note||'Marcación por error';t.status=undoStatus(t);t.execution=null;t.review=null;
 }else if(action==='cancel'){
  if(!admin)throw Error('Solo el administrador puede eliminar actividades.');
  if(!openTask(t))throw Error('Una actividad ejecutada o revisada no se puede eliminar.');
  if(!note)throw Error('Indique el motivo de eliminación.');
  t.status='cancelled';t.manualCancelled=true;evt.action='cancelled';
 }else if(action==='complete'){
  if(!openTask(t))throw Error('La tarea ya fue ejecutada o no está disponible.');
  t.execution={actorId:actor.id,actor:actor.name,role:actor.role,at:ms,date:day,delayDays:workDelay(t.dueDate,day,extra),note,...(t.status==='returned'?{previousStatus:'returned'}:{})};
  t.review=null;t.status=admin?'doneAdmin':t.reviewRequired?'awaitingReview':'doneWorker';evt.action='completed';evt.execution={...t.execution};
 }else{
  if(!admin)throw Error('Solo el administrador puede revisar.');
  if(t.status!=='awaitingReview'&&!(action==='return'&&canReturnUnreviewed(t)))throw Error('La tarea no admite esta revisión o devolución.');
  if(action==='return'&&!note)throw Error('Indique el motivo de devolución.');
  if(action==='approve'){t.status='doneWorker';t.review={actorId:actor.id,actor:actor.name,at:ms,note};evt.action='approved'}
  else{t.status='returned';t.review=null;t.execution=null;evt.action='returned'}
 }
 t.history.push(evt);return t;
}
export function archiveTemplate(template,tasks,actor,ms,note){
 if(actor.role!=='admin'||actor.active===false)throw Error('Solo el administrador puede eliminar tareas base.');
 if(!template||template.archived)throw Error('Tarea base inexistente o ya eliminada.');
 note=String(note||'').trim();if(!note||note.length>3000)throw Error('Indique el motivo de eliminación (máximo 3000 caracteres).');
 const base={...template,active:false,archived:true,archivedAt:ms,archivedBy:actor.id,archiveNote:note,version:(template.version||1)+1};
 const cancelled=tasks.filter(t=>t.templateId===template.id&&openTask(t)).map(t=>applyAction(t,'cancel',actor,ms,note));
 return {base,cancelled};
}
export function summary(tasks,now,extra=[]){
 let total=0,ontime=0,late=0,admin=0,pending=0,overdue=0,review=0,future=0;
 for(const t of tasks){if(t.status==='cancelled')continue;total++;if(t.status==='doneAdmin')admin++;else if(t.status==='doneWorker'){if(t.execution.delayDays>0)late++;else ontime++}else if(t.status==='awaitingReview')review++;else if(t.dueDate>now)future++;else{pending++;if(taskDelay(t,now,extra)>0)overdue++}}
 return {total,ontime,late,admin,pending,overdue,review,future,rate:total-future>0?Math.round(100*(ontime+late)/(total-future)):0}
}

// Individual reminders and user administration. Roles are deliberately not editable from the client.
export const REMINDER_TIMES=Array.from({length:96},(_,i)=>String(Math.floor(i/4)).padStart(2,'0')+':'+String((i%4)*15).padStart(2,'0'));
export function defaultReminders(role='worker'){
 return {enabled:true,times:['08:00','14:00'],due:role==='worker',overdue:role==='worker',upcoming:role==='worker',leadDays:1,review:role==='admin'};
}
export function validReminderTime(s){return typeof s==='string'&&REMINDER_TIMES.includes(s)}
export function normalizeReminders(raw,role='worker'){
 const defaults=defaultReminders(role);
 if(!raw||typeof raw!=='object')return defaults;
 const times=Array.isArray(raw.times)?[...new Set(raw.times.filter(validReminderTime))].sort().slice(0,4):defaults.times;
 const lead=Number(raw.leadDays);
 return {enabled:typeof raw.enabled==='boolean'?raw.enabled:defaults.enabled,times:times.length?times:defaults.times,due:typeof raw.due==='boolean'?raw.due:defaults.due,overdue:typeof raw.overdue==='boolean'?raw.overdue:defaults.overdue,upcoming:typeof raw.upcoming==='boolean'?raw.upcoming:defaults.upcoming,leadDays:Number.isInteger(lead)&&lead>=1&&lead<=7?lead:defaults.leadDays,review:role==='admin'&& (typeof raw.review==='boolean'?raw.review:defaults.review)}
}
export function validateReminders(raw,role='worker'){
 if(!raw||typeof raw!=='object')throw Error('Configura los recordatorios.');
 if(typeof raw.enabled!=='boolean'||!Array.isArray(raw.times)||raw.times.length<1||raw.times.length>4||raw.times.some(t=>!validReminderTime(t))||new Set(raw.times).size!==raw.times.length)throw Error('Elige de uno a cuatro horarios distintos en intervalos de 15 minutos.');
 if(!Number.isInteger(Number(raw.leadDays))||Number(raw.leadDays)<1||Number(raw.leadDays)>7)throw Error('La anticipación debe ser de 1 a 7 días laborales.');
 for(const key of ['due','overdue','upcoming','review'])if(typeof raw[key]!=='boolean')throw Error('Configuración de avisos inválida.');
 const settings=normalizeReminders(raw,role);
 if(settings.enabled&&!(settings.due||settings.overdue||settings.upcoming||settings.review))throw Error('Selecciona al menos un tipo de recordatorio.');
 return settings;
}
export function validateMember(raw,existing=null){
 const name=String(raw?.name||'').trim(),email=String(existing?.email||raw?.email||'').trim().toLowerCase(),role=existing?.role||'worker';
 if(!name||name.length>100)throw Error('Escribe un nombre de hasta 100 caracteres.');
 if(!['admin','worker'].includes(role))throw Error('Rol inválido.');
 if((!existing||email)&&(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254))throw Error('Escribe un correo electrónico válido.');
 if(existing?.email&&raw.email&&String(raw.email).trim().toLowerCase()!==email)throw Error('El correo de acceso no se modifica desde este formulario.');
 return {name,email,role,active:existing?existing.active===true:true,reminders:validateReminders(raw.reminders,role)};
}
export const clockBogota=(ms=Date.now())=>new Intl.DateTimeFormat('en-GB',{timeZone:TZ,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(ms));
export const reminderKey=(day,time)=>day+'_'+time.replace(':','');
export const reminderSlot=(ms=Date.now())=>{const [h,m]=clockBogota(ms).split(':').map(Number);return String(h).padStart(2,'0')+':'+String(Math.floor(m/15)*15).padStart(2,'0')};
export function reminderSummary(member,tasks,day,extra=[]){
 const settings=normalizeReminders(member.reminders,member.role);
 const counts={due:0,overdue:0,upcoming:0,review:0};
 if(!member.active||!settings.enabled||!isWorkday(day,extra))return counts;
 for(const t of tasks){
  if(member.role!=='admin'&&t.assigneeId!==member.id)continue;
  if(t.status==='awaitingReview'){if(settings.review&&member.role==='admin')counts.review++;continue}
  if(!openTask(t))continue;
  if(t.postponedTo&&attentionDate(t)>day)continue;
  if(t.dueDate===day&&settings.due)counts.due++;
  else if(t.dueDate<day&&settings.overdue)counts.overdue++;
  else if(t.postponedTo===day&&settings.due)counts.due++;
  else if(t.dueDate>day&&settings.upcoming&&workDelay(day,t.dueDate,extra)<=settings.leadDays)counts.upcoming++;
 }
 return counts;
}
export function reminderSlots(member,day,until,extra=[]){
 const p=normalizeReminders(member.reminders,member.role);
 if(!p.enabled||!member.active||!isWorkday(day,extra))return [];
 return p.times.filter(time=>time<=until)
}
export function buildReminder(member,tasks,day,time,at,extra=[]){
 if(!validReminderTime(time)||!reminderSlots(member,day,time,extra).includes(time))return null;
 const counts=reminderSummary(member,tasks,day,extra),total=Object.values(counts).reduce((a,b)=>a+b,0);
 return total?{id:reminderKey(day,time),memberId:member.id,day,time,scheduledAt:Date.parse(day+'T'+time+':00-05:00'),createdAt:at,counts,total,readAt:null}:null;
}
export function reassignTask(task,target,actor,at,templateVersion=task.version){
 if(actor.role!=='admin'||!actor.active)throw Error('Solo el administrador puede reasignar actividades.');
 if(!target||target.role!=='worker'||!target.active)throw Error('Selecciona un colaborador activo.');
 if(!openTask(task))throw Error('Solo se pueden reasignar actividades pendientes o devueltas.');
 if(task.assigneeId===target.id)return structuredClone(task);
 const old=task.assigneeId;
 return {...structuredClone(task),assigneeId:target.id,assigneeOverride:true,version:templateVersion,history:[...task.history,{action:'reassigned',actorId:actor.id,actor:actor.name,at,fromAssigneeId:old,toAssigneeId:target.id,note:'Reasignada a '+target.name}]};
}
export function planTransfer(from,target,actor,templates,tasks,at){
 if(actor.role!=='admin'||!actor.active)throw Error('Solo el administrador puede reasignar.');
 if(!from||from.role!=='worker'||!target||target.role!=='worker'||!target.active||from.id===target.id)throw Error('Selecciona un colaborador de destino activo y diferente.');
 const bases=templates.filter(t=>t.assigneeId===from.id&&t.active).map(t=>({...t,assigneeId:target.id,version:(t.version||1)+1,updatedAt:at,updatedBy:actor.id}));
 const versions=new Map(bases.map(t=>[t.id,t.version]));
 const pending=tasks.filter(t=>t.assigneeId===from.id&&openTask(t)).map(t=>({...reassignTask(t,target,actor,at,versions.get(t.templateId)??t.version),assigneeOverride:!versions.has(t.templateId)}));
 return {bases,pending}
}
export function blockingAssignments(memberId,templates,tasks){
 return {bases:templates.filter(t=>t.assigneeId===memberId&&t.active).length,pending:tasks.filter(t=>t.assigneeId===memberId&&openTask(t)).length}
}

// Spark: worker completion uses the verified server timestamp, not a user-provided date.
export function hydrateTask(raw,extra=[]){
 const t={...raw,history:[]};
 const normalize=e=>{if(!e)return e;const at=typeof e.at==='number'?e.at:e.at?.toMillis?.();if(!Number.isFinite(at))return e;const date=e.date||todayBogota(at);return {...e,at,date,delayDays:Number.isInteger(e.delayDays)?e.delayDays:workDelay(t.dueDate,date,t.calendarExtra||extra)}};
 const addCompletion=e=>{if(e&&Number.isFinite(e.at)&&!t.history.some(h=>h.action==='completed'&&h.execution?.at===e.at&&h.actorId===e.actorId))t.history.push({action:'completed',actorId:e.actorId,actor:e.actor,at:e.at,note:e.note||'',execution:{...e}})};
 for(const h of raw.history||[]){const e=h.execution?normalize(h.execution):null;if(h.action==='undone')addCompletion(e);t.history.push(e?{...h,execution:e}:h)}
 if(t.execution){t.execution=normalize(t.execution);addCompletion(t.execution)}
 return t;
}
export const dueStartMs=day=>Date.parse(day+'T00:00:00-05:00');
export function localReminderPlan(member,tasks,instant=Date.now(),extra=[],limit=60){
 if(!member?.active)return [];
 const p=normalizeReminders(member.reminders,member.role);
 if(!p.enabled)return [];
 const start=todayBogota(instant),result=[];
 for(let i=0;i<45&&result.length<limit;i++){
  const day=addDays(start,i);if(!isWorkday(day,extra))continue;
  for(const slot of p.times){
   const at=Date.parse(day+'T'+slot+':00-05:00');
   if(at<=instant)continue;
   const count=reminderSummary(member,tasks,day,extra);
   if(!Object.values(count).some(n=>n>0))continue;
   const number=Number(day.replaceAll('-',''))*100+Number(slot.slice(0,2))*4+Number(slot.slice(3))/15;
   // Deterministic signed 31-bit identifier; YYYYMMDD*100 remains within 2.1 billion until 2147.
   result.push({id:number,at,day,time:slot});if(result.length>=limit)break;
  }
 }
 return result;
}

// Only administrators may change an existing base. Workers may generate their own new occurrences.
export const canEditBase=(t,actor)=>!!t&&!t.archived&&actor?.role==='admin';
export const canGenerateOwnBase=(t,actor)=>!!t&&t.active&&!t.archived&&t.workerOwned===true&&actor?.role==='worker'&&actor.active&&t.createdBy===actor.id&&t.assigneeId===actor.id;
export function workerBaseValue(raw,old,actor,day,id){
 if(actor?.role!=='worker'||!actor.active||old)throw Error('Solo el administrador puede editar tareas base existentes.');
 const value=configureTemplateStart(validateTemplate({...raw,assigneeId:actor.id,active:true,reviewRequired:true},[actor.id],day,id,1),raw,null,day);
 return {...value,active:true,reviewRequired:true,createdBy:actor.id,createdByName:actor.name,createdAt:null,updatedBy:actor.id,updatedAt:null,workerOwned:true,scheduleEffectiveDate:day};
}
export function workerOccurrenceChanges(base,months,existing,day,extra=[]){
 const ids=new Set(existing.map(t=>t.id));
 return reconcileTemplate(base,months,existing,day,extra).filter(t=>!ids.has(t.id)&&t.status==='pending'&&t.dueDate>=day);
}
