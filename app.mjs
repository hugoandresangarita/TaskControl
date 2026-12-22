import * as C from './core.mjs?v=3.0';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const app=$('#app'),dlg=$('#dialog');let model={members:[],templates:[],tasks:[],extra:[],reminders:[]},actor=null,mode='demo',backend=null,nav='dashboard',filter=['all'],query='',catFilter='',baseCategories=[],personFilter='',reportPeriod='all',reportPerson='',calendarMonth=C.monthKey(C.todayBogota()),selectedDay=C.todayBogota(),reportMonth=calendarMonth,showArchived=false,calendarPerson='',calendarStatuses=[],baseView='list',baseCalendarMonth=calendarMonth,baseSelectedDay=selectedDay,distributionDay=1,distributionFirstWeekday=1,refreshing=null,authEpoch=0,busy=false,installPrompt=null,toastTimer;
const now=()=>C.todayBogota(), admin=()=>actor?.role==='admin', extra=()=>model.extra||[], person=id=>model.members.find(x=>x.id===id)?.name||'Colaborador';
const DEKEY='taskcontrol-pro-demo-v1';
const tabs=[['dashboard','⌂','Inicio'],['tasks','✓','Mis tareas'],['calendar','▦','Calendario'],['templates','↻','Tareas base'],['members','♙','Colaboradores'],['review','☑','Supervisión'],['reminders','◉','Recordatorios'],['reports','▤','Reportes'],['history','◷','Historial']];
const adminTabs=['review','members'];
const availableBases=()=>model.templates.filter(t=>admin()||t.assigneeId===actor?.id);
const editableBase=t=>C.canEditBase(t,actor);
const unreadSupervision=()=>admin()?(model.notices||[]).filter(n=>!n.seen).length:0;
let stopNoticeWatch=null;
let taskMonth='',taskFrom='',taskTo='';
const monthBounds=m=>[m+'-01',C.dateOf(m,C.daysInMonth(Number(m.slice(0,4)),Number(m.slice(5))))];
function setTaskMonth(m){taskMonth=m;[taskFrom,taskTo]=m?monthBounds(m):['','']}
function taskDateSelection(){
 const full=taskMonth&&[taskFrom,taskTo].every((d,i)=>d===monthBounds(taskMonth)[i]);
 return {month:taskMonth,from:full?'':taskFrom,to:full?'':taskTo};
}
const taskFilters=[['all','Hoy y arrastradas'],['any','Todas'],['late','Vencidas'],['future','Próximas'],['returned','Devueltas'],['review','Por revisar'],['done','Ejecutadas'],['doneWorker','Cumplidas por colaborador']];
function toggleTaskFilter(id){
 if(!taskFilters.some(([key])=>key===id))return;
 if(id==='any'){filter=['any'];return}
 const selected=filter.filter(k=>k!=='any');
 filter=selected.includes(id)?selected.filter(k=>k!==id):[...selected,id];
 if(!filter.length)filter=['any'];
}
function resetTaskDates(){taskMonth='';taskFrom='';taskTo=''}
const WEB_KEY='tc-web-notifications-v12';
const myReminders=()=>mode==='demo'?(model.inbox||[]).filter(r=>r.memberId===actor?.id):model.reminders||[];
const unread=()=>myReminders().filter(r=>!r.readAt).length;
const available=()=>model.members.filter(m=>m.active);
const workers=()=>model.members.filter(m=>m.role==='worker'&&m.active);
const demoMembers=[{id:'hugo',name:'Hugo',email:'',role:'admin',active:true,reminders:C.defaultReminders('admin')},{id:'albeiro',name:'Albeiro',email:'',role:'worker',active:true,reminders:C.defaultReminders('worker')}];
function toast(msg,error=false){const el=$('#toast');el.textContent=msg;el.className='show'+(error?' error':'');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.className='',4500)}
function saveDemo(){localStorage.setItem(DEKEY,JSON.stringify(model))}
function syncDemoReminders(){
 model.inbox=Array.isArray(model.inbox)?model.inbox:[];const day=now(),clock=C.clockBogota();
 for(const m of model.members){m.reminders=C.normalizeReminders(m.reminders,m.role);for(const slot of C.reminderSlots(m,day,clock,extra())){if(model.inbox.some(r=>r.memberId===m.id&&r.id===C.reminderKey(day,slot)))continue;const r=C.buildReminder(m,model.tasks,day,slot,Date.now(),extra());if(r)model.inbox.push(r)}}
 model.inbox=model.members.flatMap(m=>model.inbox.filter(r=>r.memberId===m.id).sort((a,b)=>b.scheduledAt-a.scheduledAt).slice(0,60));
}
function demoSync(){
 const current=C.monthKey(now()), next=C.shiftMonth(current,3);
 const from=model.lastPeriod||current;
 let months=[];for(let m=from;m<=next;m=C.shiftMonth(m,1)){months.push(m);if(months.length>120)break}
 if(!months.includes(current))months.push(current);if(!months.includes(next))months.push(next);
 const map=new Map(model.tasks.map(t=>[t.id,t]));
 for(const t of model.templates){const existing=[...map.values()].filter(x=>x.templateId===t.id);for(const item of C.reconcileTemplate(t,months,existing,now(),extra()))map.set(item.id,item)}
 model.tasks=[...map.values()];model.lastPeriod=current;syncDemoReminders();saveDemo()
}
async function startDemo(){
 mode='demo';let cached=null;try{cached=JSON.parse(localStorage.getItem(DEKEY)||'null')}catch{}
 if(cached?.templates&&cached?.tasks)model=cached;else{
  let seed=window.TASKCONTROL_DEMO_SEED||null;
  if(!seed){try{const r=await fetch('./demo-data.json',{cache:'no-store'});if(r.ok)seed=await r.json()}catch{}}
  if(!seed)seed=[{id:'sample-001',title:'Revisar actividades pendientes',description:'Ejemplo de demostración. Sin datos de la empresa.',category:'Administración',priority:'Normal',assigneeId:'albeiro',frequency:'daily',day:1,weekdays:[],date:'',active:true,reviewRequired:true,startMonth:''}];
  model={members:demoMembers,templates:seed.map(t=>({...t,startMonth:C.monthKey(now()),version:1})),tasks:[],extra:[]}
 }
 demoSync();actor=model.members.find(x=>x.active&&x.id===(sessionStorage.getItem('tc-role')||'hugo'))||available().find(x=>x.role==='admin');render()
}
async function loadCloud(){
 const cfg=window.TASKCONTROL_FIREBASE;if(!cfg?.apiKey||!cfg?.projectId){return startDemo()}
 mode='cloud';app.innerHTML='<div class="loading">Conectando con Firebase Spark…</div>';
 const {createSparkBackend}=await import('./spark.mjs?v=3.0');backend=await createSparkBackend(cfg);
 backend.onAuth(async u=>{const epoch=++authEpoch;if(!u){stopNoticeWatch?.();stopNoticeWatch=null;await backend.disableLocal().catch(()=>{});actor=null;model={members:[],templates:[],tasks:[],extra:[],reminders:[]};nav='dashboard';renderLogin();return}try{await refresh();if(epoch!==authEpoch||actor?.id!==u.uid)return;render();stopNoticeWatch?.();stopNoticeWatch=null;if(admin())stopNoticeWatch=backend.watchNotices(incoming=>{if(!admin()||epoch!==authEpoch)return;const seen=(model.notices||[]).filter(x=>x.seen);model.notices=[...incoming,...seen];if(!busy&&!dlg.open){render()}else{document.querySelectorAll('[data-supervision-count]').forEach(el=>{el.textContent=incoming.length;el.hidden=!incoming.length})}})}catch(err){if(epoch!==authEpoch)return;actor=null;model={members:[],templates:[],tasks:[],extra:[],reminders:[]};if(['permission-denied','unauthenticated'].includes(err.code)){renderLogin('Tu cuenta no tiene acceso.');await backend.logout().catch(()=>{})}else{app.innerHTML='<div class="login"><div class="login-card"><h1>Sin conexión o configuración pendiente</h1><p>'+esc(err.message||'Conecta el dispositivo a Internet.')+'</p><button class="button" onclick="location.reload()">Reintentar</button><button class="button" data-action="logout">Cerrar sesión</button></div></div>'}}})
}
function renderLogin(error=''){
 app.innerHTML='<div class="login"><div class="login-card"><div class="logo" style="color:#193b30;padding:0"><b>✓</b><span>TaskControl Pro</span></div><h1>Iniciar sesión</h1><p>Ingresa con la cuenta asignada por tu administrador.</p>'+(error?'<p style="color:#a33">'+esc(error)+'</p>':'')+'<form id="loginForm"><div class="field"><label for="email">Correo electrónico</label><input id="email" name="email" type="email" required autocomplete="username"></div><div class="field"><label for="password">Contraseña</label><input id="password" name="password" type="password" required autocomplete="current-password"></div><button type="submit" class="button primary">Ingresar</button><button type="button" class="button" id="resetPassword">Olvidé mi contraseña / crear contraseña</button></form></div></div>';
 $('#loginForm').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;try{await backend.login(e.target.email.value,e.target.password.value)}catch(err){toast('No fue posible iniciar sesión. Verifica tus credenciales.',true);b.disabled=false}}
 $('#resetPassword').onclick=async()=>{const email=$('#email').value.trim();if(!email||!$('#email').checkValidity()){toast('Escribe tu correo de acceso.',true);return}try{await backend.reset(email);toast('Si tu correo está habilitado, recibirás un enlace para configurar tu contraseña.')}catch(err){toast('No fue posible solicitar el correo. Intenta más tarde.',true)}}
}
async function refresh(){if(refreshing){await refreshing.catch(()=>{});return refresh()}const epoch=authEpoch;const op=(async()=>{if(mode==='cloud'){const data=await backend.call('getWorkspace');if(epoch!==authEpoch)return;model=data.model;actor=data.actor;await backend.syncLocal(actor,model.tasks,model.extra).catch(()=>{});showWebReminder()}else{const cached=JSON.parse(localStorage.getItem(DEKEY)||'null');if(cached)model=cached;demoSync();actor=available().find(m=>m.id===actor?.id)||available().find(m=>m.role==='admin')}})();refreshing=op;try{await op}catch(err){if(mode==='cloud'&&epoch===authEpoch&&['functions/permission-denied','functions/unauthenticated','permission-denied','unauthenticated'].includes(err.code)){model={members:[],templates:[],tasks:[],extra:[],reminders:[]};actor=null;renderLogin('Tu cuenta ya no tiene acceso.');backend.logout().catch(()=>{})}throw err}finally{if(refreshing===op)refreshing=null}}
const visible=()=>model.tasks.filter(t=>(admin()||t.assigneeId===actor.id));
const live=()=>visible().filter(t=>t.status!=='cancelled');
const sortTasks=arr=>[...arr].sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.title.localeCompare(b.title,'es'));
const pageName=()=>({dashboard:'Panel de control',tasks:admin()?'Actividades':'Mis tareas',calendar:'Calendario',templates:'Tareas base',members:'Colaboradores',review:'Supervisión',reminders:'Recordatorios',reports:'Reportes de cumplimiento',history:'Historial'}[nav]);
const dateText=d=>new Intl.DateTimeFormat('es-CO',{dateStyle:'full',timeZone:'UTC'}).format(C.parseDate(d));
const monthText=m=>new Intl.DateTimeFormat('es-CO',{month:'long',year:'numeric',timeZone:'UTC'}).format(C.parseDate(m+'-01'));
function navHTML(mobile=false){
 const allowed=tabs.filter(([id])=>admin()||!adminTabs.includes(id));
 const items=mobile?allowed.filter(([id])=>['dashboard','tasks','calendar','reminders'].includes(id)):allowed;
 return items.map(([id,sym,label])=>'<button class="'+(nav===id?'active':'')+'" data-nav="'+id+'"><span class="symbol">'+sym+'</span><span>'+esc(mobile&&id==='reminders'?'Avisos':label)+(id==='reminders'&&unread()?'<b class="nav-count">'+unread()+'</b>':'')+(id==='review'?'<b class="nav-count supervision-count" data-supervision-count '+(unreadSupervision()?'':'hidden')+'>'+unreadSupervision()+'</b>':'')+'</span></button>').join('')+(mobile?'<button class="'+(!items.some(([id])=>id===nav)?'active':'')+'" data-action="mobile-menu"><span class="symbol">⋯</span><span>Más'+(admin()?'<b class="nav-count supervision-count" data-supervision-count '+(unreadSupervision()?'':'hidden')+'>'+unreadSupervision()+'</b>':'')+'</span></button>':'')
}
function render(){
 if(!actor)return;let menu='<aside class="sidebar"><div class="logo"><b>✓</b><span>TaskControl<span style="color:#dff277"> Pro</span><small>Gestión empresarial</small></span></div><nav class="nav">'+navHTML()+'</nav><div class="sidebar-foot"><div class="user"><span class="avatar">'+esc(actor.name.slice(0,1))+'</span><div><strong>'+esc(actor.name)+'</strong>'+(admin()?'Administrador':'Colaborador')+'</div></div>'+(mode==='demo'?'<label>Simular usuario<select id="role">'+available().map(x=>'<option value="'+esc(x.id)+'" '+(x.id===actor.id?'selected':'')+'>'+esc(x.name)+' · '+(x.role==='admin'?'Admin':'Colaborador')+'</option>').join('')+'</select></label>':'<button class="smallbtn" data-action="logout">Cerrar sesión</button>')+'</div></aside>';
 app.innerHTML='<div class="layout">'+menu+'<main class="main"><header class="top"><div><p class="eyebrow">TaskControl Pro V3.0 · Spark</p><h1>'+esc(pageName())+'</h1><p class="subtitle">'+esc(dateText(now()))+'</p></div><div class="top-actions"><span class="statusline"><span class="dot '+(mode==='demo'?'demo':'')+'"></span>'+(mode==='demo'?'Demostración local':'Firebase')+'</span><button class="button" data-action="refresh" title="Actualizar datos">↻ Actualizar</button><button class="button mobile-only" data-action="account">Cuenta</button></div></header><div id="view"></div></main><nav class="mobile-nav">'+navHTML(true)+'</nav></div>';
 if($('#role'))$('#role').onchange=e=>{actor=model.members.find(x=>x.id===e.target.value);sessionStorage.setItem('tc-role',actor.id);nav='dashboard';baseView='list';showArchived=false;filter=['all'];resetTaskDates();query='';catFilter='';baseCategories=[];personFilter='';render()};
 renderView()
}
function renderView(){
 const v=$('#view');if(!v)return;v.innerHTML=({dashboard:dashboard,tasks:tasksView,calendar:calendar,templates:templatesView,members:membersView,review:reviewView,reminders:remindersView,reports:reportsView,history:historyView}[nav]||dashboard)();
 if(['tasks','templates','history','review'].includes(nav)){
 const s=$('#search');if(s){s.value=query;s.oninput=e=>{query=e.target.value;updateList()}}
 const fs=$('#categoryFilter');if(fs)fs.onchange=e=>{catFilter=e.target.value;updateList()};const pf=$('#personFilter');if(pf)pf.onchange=e=>{personFilter=e.target.value;updateList()};
 }
 if(nav==='tasks'){
  const monthEl=$('#taskMonth');
  if(monthEl)monthEl.onchange=e=>{const v=e.target.value;if(v&&!C.validMonth(v))return;setTaskMonth(v);renderView()};
  for(const [id,set] of [['taskFrom',v=>taskFrom=v],['taskTo',v=>taskTo=v]]){
   const el=$('#'+id);if(el)el.onchange=e=>{const v=e.target.value;if(v&&!C.validDate(v))return;set(v);if(taskMonth&&v&&C.monthKey(v)!==taskMonth)taskMonth='';renderView()};
  }
 }
 if(nav==='calendar'){const p=$('#calendarPerson');if(p)p.onchange=e=>{calendarPerson=e.target.value;renderView()};const m=$('#calendarMonth');if(m)m.onchange=e=>{if(C.validMonth(e.target.value)){calendarMonth=e.target.value;selectedDay=calendarMonth+'-01';renderView()}}}
 if(nav==='templates'&&baseView==='distribution'){const first=$('#distributionFirstWeekday');if(first)first.onchange=e=>{const n=Number(e.target.value);if(Number.isInteger(n)&&n>=0&&n<=6){distributionFirstWeekday=n;renderView()}}}
 if(nav==='templates'&&baseView==='calendar'){const m=$('#baseCalendarMonth');if(m)m.onchange=e=>{if(C.validMonth(e.target.value)){baseCalendarMonth=e.target.value;baseSelectedDay=baseCalendarMonth+'-01';renderView()}}}
 if(nav==='reports'){const m=$('#reportMonth');if(m)m.onchange=e=>{reportMonth=e.target.value;renderView()};const p=$('#reportPeriod');if(p)p.onchange=e=>{reportPeriod=e.target.value;renderView()};const r=$('#reportPerson');if(r)r.onchange=e=>{reportPerson=e.target.value;renderView()}}
}
function updateList(){const list=$('#list');if(list)list.innerHTML=nav==='templates'?(baseView==='calendar'?baseCalendarGrid():baseView==='distribution'?distributionGrid():templateRows()):nav==='history'?historyRows():nav==='review'?reviewRows():taskRows(filteredTasks())}
function badge(t){if(t.status==='returned'){const d=C.taskDelay(t,now(),extra());return ['returned','Devuelta'+(d?' · '+d+' d de retraso':'')]}const st=C.taskStatus(t,now(),extra()),d=C.taskDelay(t,now(),extra());return {late:['red',d+' d de retraso'],due:['amber',t.status==='returned'?'Devuelta':'Pendiente'],upcoming:['gray','Programada'],review:['blue','Por revisar'],intervention:['red','Hecha por '+(t.execution?.actor||'administración')],done:['green',d>0?'Cumplida · '+d+' d':'Cumplida'],cancelled:['gray',t.manualCancelled?'Eliminada':'Desactivada']}[st]||['gray','—']}
function pill(t){let [co,tx]=badge(t);return '<span class="pill '+co+'">'+esc(tx)+'</span>'}
function taskRows(arr,empty='No hay actividades en esta vista.'){if(!arr.length)return '<div class="empty"><strong>Todo despejado</strong>'+esc(empty)+'</div>';return sortTasks(arr).map(t=>{
 let button='';if(C.openTask(t))button='<button class="button small primary" data-action="complete" data-id="'+esc(t.id)+'">Ejecutar</button>';else if(t.status==='awaitingReview'&&admin())button='<button class="button small primary" data-action="approve" data-id="'+esc(t.id)+'">Revisar</button>';else if(admin()&&C.canReturnUnreviewed(t))button='<button class="button small danger" data-action="return" data-id="'+esc(t.id)+'">Devolver</button>';
 if(C.canUndoExecution(t,actor))button+='<button class="button small" data-action="undo" data-id="'+esc(t.id)+'">Desmarcar</button>';
 if(C.canPostpone(t,actor))button+='<button class="button small" data-action="postpone" data-id="'+esc(t.id)+'">Posfechar</button>';
 const d=C.taskDelay(t,now(),extra()), eff=C.effectiveDate(t,now(),extra());
 return '<article class="task-row'+(t.status==='returned'?' task-returned':'')+'"><div><div class="task-title">'+esc(t.title)+'</div><div class="task-meta">'+esc(t.category)+' · '+esc(person(t.assigneeId))+(t.execution?' · Ejecutó '+esc(t.execution.actor):'')+(t.priority!=='Normal'?' · '+esc(t.priority):'')+(t.status==='returned'?' · Devuelta para corrección':'')+'</div></div><div class="task-date">'+C.displayDate(t.dueDate)+(t.nominalDate!==t.dueDate?'<small>Original '+C.displayDate(t.nominalDate)+'</small>':'')+(C.openTask(t)&&t.postponedTo?'<small>Posfechada al '+C.displayDate(t.postponedTo)+'</small>':C.openTask(t)&&eff!==t.dueDate?'<small>Arrastre '+C.displayDate(eff)+'</small>':t.execution?'<small>'+(C.executedEarly(t)?'Adelantada ':'Hecha ')+C.displayDate(t.execution.date)+'</small>':'')+'</div><div class="task-state">'+pill(t)+'</div><div class="task-actions">'+button+(admin()&&C.openTask(t)?'<button class="button small danger" data-action="delete-task" data-id="'+esc(t.id)+'">Eliminar</button>':'')+'<button class="button small" data-action="detail" data-id="'+esc(t.id)+'">Detalle</button></div></article>'}).join('')}
function stat(label,value,hint,target=''){return target?'<button type="button" class="stat stat-link" data-task-shortcut="'+esc(target)+'" aria-label="'+esc(label+', '+value+', ver actividades')+'"><span class="label">'+esc(label)+'</span><span class="value">'+esc(value)+'</span><small>'+esc(hint)+'</small></button>':'<div class="stat"><div class="label">'+esc(label)+'</div><div class="value">'+esc(value)+'</div><small>'+esc(hint)+'</small></div>'}
function panel(title,sub,content,action=''){return '<section class="panel"><div class="panel-head"><div><h2>'+esc(title)+'</h2>'+(sub?'<p>'+esc(sub)+'</p>':'')+'</div>'+action+'</div>'+content+'</section>'}
function dashboard(){
 const tasks=live(),month=C.monthKey(now()),m=tasks.filter(t=>t.period===month),s=C.summary(m,now(),extra()),todayTasks=tasks.filter(t=>C.openTask(t)&&C.attentionDate(t)<=now()),reviewTasks=tasks.filter(t=>t.status==='awaitingReview');
 const delay=tasks.filter(t=>C.openTask(t)&&C.taskDelay(t,now(),extra())>0).length,returned=actor.role==='worker'?tasks.filter(t=>t.status==='returned'&&t.assigneeId===actor.id):[];
 return '<section class="hero"><div><div class="date">'+esc(monthText(month))+'</div><h2>Hola, '+esc(actor.name)+'.</h2><p>'+todayTasks.length+' actividades por ejecutar'+(delay?' · '+delay+' con retraso':'')+(admin()?' · '+reviewTasks.length+' esperando revisión':'')+'.</p></div><div class="hero-actions"><button class="button" data-task-shortcut="all">Ver actividades de hoy</button><button class="button" data-nav="calendar">Ver calendario</button></div></section><div class="stats">'+stat('Por ejecutar',todayTasks.length,'Incluye pendientes de meses previos','all')+stat('Con retraso',delay,'Días laborales transcurridos','late')+stat('Por revisar',reviewTasks.length,'Ejecución registrada','review')+stat('Cumplidas en el mes',s.ontime+s.late,'Por el colaborador y validadas','doneWorker')+'</div>'+
 (returned.length?'<button type="button" class="returned-dashboard" data-task-shortcut="returned"><strong>'+returned.length+' '+(returned.length===1?'actividad devuelta':'actividades devueltas')+' para corrección</strong><span>Ver correcciones →</span></button>':'')+
 (mode==='demo'?'<p class="note"><strong>Modo demostración.</strong> Los registros se almacenan en este navegador. Puedes cambiar entre Hugo y Albeiro para probar la ejecución y la revisión. No hay sincronización ni seguridad real entre personas todavía.</p>':'')+
 '<div class="section-grid">'+panel('Actividades de hoy','Incluye las que se arrastraron de días anteriores.',taskRows(todayTasks.slice().sort((a,b)=>a.dueDate.localeCompare(b.dueDate)).slice(0,8)), '<button class="linklike" data-task-shortcut="all">Ver todas</button>')+panel('Cumplimiento mensual','Periodo nominal: '+monthText(month),'<div class="panel-content"><div class="metric-row"><strong>Cumplimiento validado</strong><b>'+s.rate+'%</b></div><div class="progress"><span style="width:'+s.rate+'%"></span></div>'+[['A tiempo',s.ontime],['Con retraso',s.late],['Ejecutó administración',s.admin],['Por revisar',s.review],['Pendientes vencidas / hoy',s.pending],['Futuras',s.future]].map(([k,n])=>'<div class="metric-row"><span>'+k+'</span><b>'+n+'</b></div>').join('')+'<button class="button" data-nav="reports" style="width:100%;margin-top:10px">Abrir reportes</button></div>')+'</div>'
}
function searchToolbar(){return '<div class="toolbar"><input class="search" id="search" type="search" placeholder="Buscar actividad…" aria-label="Buscar actividad" value="'+esc(query)+'">'+(nav==='templates'?'':'<select id="categoryFilter" aria-label="Categoría"><option value="">Todas las categorías</option>'+C.CATEGORIES.map(c=>'<option '+(catFilter===c?'selected':'')+'>'+esc(c)+'</option>').join('')+'</select>')+(admin()?'<select id="personFilter" aria-label="Responsable"><option value="">Todos los responsables</option>'+model.members.filter(x=>x.role==='worker').map(m=>'<option value="'+esc(m.id)+'" '+(personFilter===m.id?'selected':'')+'>'+esc(m.name)+'</option>').join('')+'</select>':'')+'</div>'}
function match(t){return (!personFilter||t.assigneeId===personFilter)&&(nav==='templates'?C.matchesCategorySelection(t.category,baseCategories):(!catFilter||t.category===catFilter))&&(!query||[t.title,t.description,t.category,person(t.assigneeId)].join(' ').toLocaleLowerCase('es').includes(query.toLocaleLowerCase('es')))}
function filteredTasks(){return live().filter(t=>match(t)&&filter.some(key=>C.matchesTaskList(t,key,now(),extra(),taskDateSelection())))}
function taskDateToolbar(){
 const invalid=taskFrom&&taskTo&&taskFrom>taskTo;
 return '<div class="toolbar task-dates"><label>Mes programado<input type="month" id="taskMonth" value="'+esc(taskMonth)+'" aria-label="Mes programado"></label><label>Fecha de inicio<input type="date" id="taskFrom" value="'+esc(taskFrom)+'" aria-label="Fecha de inicio"></label><label>Fecha de fin<input type="date" id="taskTo" value="'+esc(taskTo)+'" aria-label="Fecha de fin"></label><button type="button" class="button small" data-action="clear-task-dates">Limpiar fechas</button></div>'+(invalid?'<p class="note" role="alert">La fecha de inicio no puede ser posterior a la fecha de fin.</p>':'');
}
function tasksView(){return '<div class="toolbar task-view-switch"><button class="chip active" data-nav="tasks">☷ Lista</button><button class="chip" data-nav="calendar">▦ Calendario</button></div>'+searchToolbar()+taskDateToolbar()+'<div class="filterbar">'+taskFilters.map(([id,l])=>'<button type="button" class="chip '+(filter.includes(id)?'active':'')+'" aria-pressed="'+filter.includes(id)+'" data-filter="'+id+'">'+l+'</button>').join('')+'</div><section class="panel"><div id="list">'+taskRows(filteredTasks())+'</div></section>'}
const calendarStatusStyles={due:['amber','Pendiente'],late:['red','Retraso / intervención'],review:['blue','Por revisar'],done:['green','Cumplida'],upcoming:['gray','Programada']};
function calendarStatusLegend(){
 const chip=(key,color,label)=>{const active=key==='all'?!calendarStatuses.length:calendarStatuses.includes(key);return '<button type="button" class="base-key calendar-status-chip '+(key==='all'?'category-filter-all':'status-'+color)+(active?' selected':'')+'" aria-pressed="'+active+'" data-calendar-status="'+key+'">'+(active?'<span aria-hidden="true">✓</span> ':'')+esc(label)+'</button>'};
 return '<div class="cal-legend category-legend" role="group" aria-label="Filtrar estados">'+chip('all','','Todos')+C.CALENDAR_STATUS_FILTERS.map(key=>chip(key,...calendarStatusStyles[key])).join('')+'</div>';
}
function calendarTaskCard(t,carry){
 const [color,label]=badge(t);
 return '<button type="button" class="base-cal-entry base-edit-entry task-calendar-entry status-'+color+'" data-action="detail" data-id="'+esc(t.id)+'" aria-label="Ver detalle de '+esc(t.title)+'"><span class="base-cal-name">'+esc(t.title)+'</span><span class="base-cal-meta">'+esc(person(t.assigneeId))+' · '+esc(label)+'</span>'+(carry?'<span class="calendar-carry-label">'+(t.postponedTo?'Posfechada desde ':'Arrastrada del ')+C.displayDate(t.dueDate)+'</span>':C.openTask(t)&&t.postponedTo?'<span class="calendar-carry-label">Posfechada al '+C.displayDate(t.postponedTo)+'</span>':'')+'</button>';
}
function calendar(){
 const [y,m]=calendarMonth.split('-').map(Number),n=C.daysInMonth(y,m),first=(C.weekday(calendarMonth+'-01')+6)%7,today=now();
 const all=live().filter(t=>(!calendarPerson||t.assigneeId===calendarPerson)&&C.matchesCalendarStatus(t,calendarStatuses,today,extra())),byDay=new Map(),carried=new Map();
 for(const t of all){
  if(!byDay.has(t.dueDate))byDay.set(t.dueDate,[]);byDay.get(t.dueDate).push(t);
  if(C.openTask(t)&&C.effectiveDate(t,today,extra())!==t.dueDate){const day=C.effectiveDate(t,today,extra());if(!carried.has(day))carried.set(day,[]);carried.get(day).push(t)}
 }
 const scheduled=byDay.get(selectedDay)||[],carry=carried.get(selectedDay)||[];
 let cells=Array(first).fill('<div class="base-cal-spacer" aria-hidden="true"></div>').join('');
 for(let d=1;d<=n;d++){
  const date=C.dateOf(calendarMonth,d),items=sortTasks(byDay.get(date)||[]),late=sortTasks(carried.get(date)||[]),holiday=C.holidayName(date),work=C.isWorkday(date,extra()),entries=[...items.map(t=>({t,carry:false})),...late.map(t=>({t,carry:true}))];
  cells+='<div class="day-cell base-day-cell task-calendar-cell '+(!work?'nonwork ':'')+(date===selectedDay?'selected ':'')+(date===today?'today':'')+'" data-day="'+date+'"><button type="button" class="base-day-header base-day-hit" data-day="'+date+'" aria-label="'+esc(dateText(date)+', '+entries.length+' actividades')+'"><b>'+d+'</b><span class="count">'+entries.length+'</span></button>'+(!work?'<small>'+esc(holiday||'No laboral')+'</small>':'')+(late.length?'<span class="late-count">'+late.length+' arrastradas</span>':'')+entries.map(({t,carry})=>calendarTaskCard(t,carry)).join('')+'</div>';
 }
 const selector=admin()?'<select id="calendarPerson" aria-label="Responsable"><option value="">Todos los colaboradores</option>'+model.members.filter(x=>x.role==='worker').map(x=>'<option value="'+esc(x.id)+'" '+(calendarPerson===x.id?'selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select>':'';
 const detail=[...new Map([...scheduled,...carry].map(t=>[t.id,t])).values()];
 return '<div class="toolbar task-view-switch"><button class="chip" data-nav="tasks">☷ Lista</button><button class="chip active" data-nav="calendar">▦ Calendario</button>'+selector+'</div><section class="panel" id="calendar-top"><div class="panel-content base-calendar-content"><div class="calendar-title"><button class="button small" data-action="prev-month" aria-label="Mes anterior">‹</button><h2 style="text-transform:capitalize">'+esc(monthText(calendarMonth))+'</h2><button class="button small" data-action="next-month" aria-label="Mes siguiente">›</button><button class="button small" data-action="today">Hoy</button><input type="month" id="calendarMonth" aria-label="Ir a mes" value="'+calendarMonth+'"></div>'+calendarStatusLegend()+'<div class="base-calendar-scroll" tabindex="0" aria-label="Calendario de actividades; desplaza horizontalmente si es necesario"><div class="calendar base-calendar task-calendar">'+['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(d=>'<div class="dow">'+d+'</div>').join('')+cells+'</div></div></div></section><div class="calendar-detail" id="calendar-day-details" tabindex="-1">'+panel('Actividades del '+C.displayDate(selectedDay),detail.length+' actividades visibles'+(!C.isWorkday(selectedDay,extra())?' · Día no laboral.':''),taskRows(detail),'<button class="linklike" data-action="calendar-back">↑ Volver al calendario</button>')+'</div>';
}
function freq(t){
 const days=(t.weekdays||[]).map(x=>['','Lun','Mar','Mié','Jue','Vie','Sáb'][x]).join(', ');
 if(t.frequency==='duration'){const cadence=t.durationMode==='daily'?'Diaria hábil':['dates','calendar'].includes(t.durationMode)?(t.durationDates||[]).length+' fechas específicas':days+' · cada '+(t.weekInterval||1)+' semana(s)';return C.displayDate(t.durationStart)+' – '+C.displayDate(t.durationEnd)+' · '+cadence}
 return t.frequency==='monthly'?'Día '+t.day+' de cada mes':t.frequency==='weekly'?'Cada '+days:t.frequency==='once'?C.displayDate(t.date):'Lunes a sábado (hábiles)';
}
function templateRows(){const arr=availableBases().filter(t=>match(t)&&(showArchived?!!t.archived:!t.archived)).sort((a,b)=>a.frequency.localeCompare(b.frequency)||a.day-b.day||a.title.localeCompare(b.title,'es'));return arr.length?arr.map((t,i)=>'<article class="template-row"><span class="seq">'+String(i+1).padStart(2,'0')+'</span><div><div class="task-title">'+esc(t.title)+'</div><div class="task-meta"><span class="category-tag '+C.categoryColor(t.category)+'">'+esc(t.category||'Otros')+'</span> · '+esc(person(t.assigneeId))+(t.archived?' · Motivo: '+esc(t.archiveNote||'—'):'')+'</div></div><div class="template-period task-date">'+esc(freq(t))+(t.frequency!=='duration'&&(t.startDate||t.startMonth)?'<small>Inicio: '+C.displayDate(t.startDate||t.startMonth+'-01')+'</small>':'')+'</div><div class="template-state"><span class="pill '+(t.active&&!(t.frequency==='duration'&&t.durationEnd<now())?'green':'gray')+'">'+(t.archived?'Eliminada':t.active&&t.frequency==='duration'&&t.durationEnd<now()?'Finalizada':t.active?'Activa':'Inactiva')+'</span></div><div class="template-actions">'+(t.archived?'<span class="muted">Archivada</span>':(editableBase(t)?'<button class="button small" data-action="edit-template" data-id="'+esc(t.id)+'">Editar</button>':'<span class="muted">Solo lectura</span>')+(admin()?'<button class="button small danger" data-action="delete-template" data-id="'+esc(t.id)+'">Eliminar</button>':''))+'</div></article>').join(''):'<div class="empty">No se encontraron tareas base.</div>'}
function categoryLegend(){
 const all=!baseCategories.length;
 const chip=(c,label)=>{const active=c==='all'?all:baseCategories.includes(c);return '<button type="button" class="base-key category-filter-chip '+(c==='all'?'category-filter-all':C.categoryColor(c))+(active?' selected':'')+'" data-base-category="'+esc(c)+'" aria-pressed="'+active+'">'+(active?'<span class="category-filter-check" aria-hidden="true">✓</span> ':'')+esc(label)+'</button>'};
 return '<div class="cal-legend category-legend" role="group" aria-label="Filtrar categorías">'+chip('all','Todos')+C.CATEGORIES.map(c=>chip(c,c)).join('')+'</div>';
}
function baseEditEntry(t,meta='',movable=false){
 if(!editableBase(model.templates.find(x=>x.id===t.templateId)))return '<div class="base-cal-entry '+C.categoryColor(t.category)+'"><span class="base-cal-name">'+esc(t.title)+'</span><span class="base-cal-meta">Solo lectura · '+esc(t.category)+'</span></div>';
 return '<button type="button" class="base-cal-entry base-edit-entry '+C.categoryColor(t.category)+(movable?' reference-draggable':'')+'" '+(movable?'draggable="true" data-reference-drag="'+esc(t.templateId)+'" title="'+(t.frequency==='monthly'?'Arrastra para cambiar el día o el orden':'Arrastra arriba o abajo dentro del mismo día')+'; toca para editar" ':'')+'data-action="edit-template" data-id="'+esc(t.templateId)+'" aria-label="Editar '+esc(t.title)+'"><span class="base-cal-name">'+(movable?'<span class="reference-grip" aria-hidden="true">⠿</span> ':'')+esc(t.title)+'</span><span class="base-cal-meta">'+esc(person(t.assigneeId))+' · '+esc(t.category||'Otros')+' · '+esc(C.FREQUENCIES[t.frequency]||'')+(meta?' · '+esc(meta):'')+'</span></button>';
}
function distributionMeta(t){
 if(t.dates?.length)return t.dates.map(C.displayDate).join(', ');
 if(t.frequency==='duration')return C.displayDate(t.durationStart)+' – '+C.displayDate(t.durationEnd)+(t.weekInterval>1?' · cada '+t.weekInterval+' semanas':'');
 return '';
}
function distributionGrid(){
 const days=C.referenceMonthDistribution(availableBases().filter(match),model.distributionOrder||{},distributionFirstWeekday),names=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
 const total=days.reduce((n,d)=>n+d.items.length,0),busyDays=days.filter(d=>d.items.length).length;
 const count=items=>items.length;
 const selected=days[distributionDay-1]||{weekday:distributionFirstWeekday,items:[]};
 const offset=(distributionFirstWeekday+6)%7;
 const cells=Array(offset).fill('<div class="base-cal-spacer" aria-hidden="true"></div>').join('')+days.map(({day,weekday,items})=>'<div class="day-cell base-day-cell distribution-cell '+(weekday===0?'nonwork ':'')+(distributionDay===day?'selected':'')+'" data-distribution-day="'+day+'"><button type="button" class="base-day-header base-day-hit" data-distribution-day="'+day+'" aria-label="Ver tareas del '+names[weekday]+' '+day+'"><b>'+day+' <span class="distribution-weekday-name">'+names[weekday]+'</span></b><span class="count">'+count(items)+'</span></button>'+items.map(t=>baseEditEntry(t,distributionMeta(t),admin())).join('')+(!items.length?'<span class="distribution-empty">'+(weekday===0?'Día no laboral':'Sin tareas de referencia')+'</span>':'')+'</div>').join('');
 const details=selected.items.length?selected.items.map(t=>'<article class="task-row base-calendar-detail-row"><div><div class="task-title">'+esc(t.title)+'</div><div class="task-meta">'+esc(person(t.assigneeId))+' · '+esc(t.category)+' · '+esc(C.FREQUENCIES[t.frequency])+'</div></div><div class="task-date">'+esc(distributionMeta(t)||(t.referenceRoutine?names[selected.weekday]+' de referencia':'Día '+distributionDay+' de cada mes'))+'</div><div class="task-actions">'+(editableBase(model.templates.find(x=>x.id===t.templateId))?'<button class="button small" data-action="edit-template" data-id="'+esc(t.templateId)+'">Editar tarea base</button>':'<span class="muted">Solo lectura</span>')+'</div></article>').join(''):'<div class="empty">No hay tareas de referencia para este día.</div>';
 return '<div class="distribution-summary"><span><b>'+total+'</b> tareas en la vista</span><span><b>'+busyDays+'</b> días con tareas</span><span><b>'+(31-busyDays)+'</b> días sin tareas</span></div><section class="panel" id="distribution-top"><div class="panel-content base-calendar-content"><div class="base-calendar-scroll" tabindex="0" aria-label="Mes de referencia del 1 al 31"><div class="calendar base-calendar distribution-calendar">'+['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(d=>'<div class="dow">'+d+'</div>').join('')+cells+'</div></div></div></section><div class="calendar-detail" id="distribution-day-details" tabindex="-1">'+panel('Tareas del '+names[selected.weekday].toLowerCase()+' '+distributionDay,count(selected.items)+' tareas de referencia',details,'<button class="linklike" data-action="distribution-back">↑ Volver a la distribución</button>')+'</div>';
}
function baseCalendarGrid(){
 const entries=C.baseCalendarEntries(availableBases().filter(match),baseCalendarMonth,extra()),[y,m]=baseCalendarMonth.split('-').map(Number),n=C.daysInMonth(y,m),first=(C.weekday(baseCalendarMonth+'-01')+6)%7;
 const byDay=new Map();for(const t of entries){if(!byDay.has(t.dueDate))byDay.set(t.dueDate,[]);byDay.get(t.dueDate).push(t)}
 let cells=Array(first).fill('<div class="base-cal-spacer"></div>').join('');
 for(let d=1;d<=n;d++){const date=C.dateOf(baseCalendarMonth,d),items=byDay.get(date)||[],work=C.isWorkday(date,extra());
  cells+='<div class="day-cell base-day-cell '+(!work?'nonwork ':'')+(date===baseSelectedDay?'selected ':'')+(date===now()?'today':'')+'" data-base-day="'+date+'"><button type="button" class="base-day-header base-day-hit" data-base-day="'+date+'" aria-label="'+esc(dateText(date)+', '+items.length+' actividades')+'"><b>'+d+'</b><span class="count">'+items.length+'</span></button>'+(!work?'<small>'+esc(C.holidayName(date)||'No laboral')+'</small>':'')+items.map(t=>baseEditEntry(t,t.nominalDate!==t.dueDate?'Orig. '+C.displayDate(t.nominalDate):'')).join('')+'</div>';
 }
 const selected=byDay.get(baseSelectedDay)||[];
 const details=selected.length?selected.map(t=>'<article class="task-row base-calendar-detail-row"><div><div class="task-title">'+esc(t.title)+'</div><div class="task-meta">'+esc(person(t.assigneeId))+' · '+esc(t.category)+' · '+esc(C.FREQUENCIES[t.frequency])+'</div></div><div class="task-date">'+C.displayDate(t.dueDate)+(t.nominalDate!==t.dueDate?'<small>Original '+C.displayDate(t.nominalDate)+'</small>':'')+'</div><div class="task-actions">'+(editableBase(model.templates.find(x=>x.id===t.templateId))?'<button class="button small" data-action="edit-template" data-id="'+esc(t.templateId)+'">Editar tarea base</button>':'<span class="muted">Solo lectura</span>')+'</div></article>').join(''):'<div class="empty">No hay tareas base programadas para este día.</div>';
 return '<section class="panel" id="base-calendar-top"><div class="panel-content base-calendar-content"><div class="base-calendar-scroll" tabindex="0" aria-label="Calendario mensual; desplaza horizontalmente si es necesario"><div class="calendar base-calendar">'+['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(d=>'<div class="dow">'+d+'</div>').join('')+cells+'</div></div></div></section><div class="calendar-detail" id="base-calendar-day-details" tabindex="-1">'+panel('Tareas base del '+C.displayDate(baseSelectedDay),selected.length+' actividades programadas',details,'<button class="linklike" data-action="base-calendar-back">↑ Volver al calendario</button>')+'</div>';
}
function templatesView(){

 const toolbar='<div class="toolbar"><button class="button primary" data-action="new-template">+ Nueva tarea base</button>'+(admin()&&mode==='cloud'?'<button class="button" data-action="import-seed">Importar archivo inicial</button>':'')+'<span class="base-count">'+availableBases().filter(t=>t.active&&!t.archived).length+' activas</span></div><div class="toolbar task-view-switch"><button class="chip '+(baseView==='list'?'active':'')+'" data-action="base-list">☷ Lista</button><button class="chip '+(baseView==='calendar'?'active':'')+'" data-action="base-calendar">▦ Calendario</button><button class="chip '+(baseView==='distribution'?'active':'')+'" data-action="base-distribution">Distribución mensual</button>'+(admin()&&baseView==='list'?'<button class="chip '+(showArchived?'active':'')+'" data-action="toggle-archived">'+(showArchived?'Ver vigentes':'Eliminadas ('+model.templates.filter(t=>t.archived).length+')')+'</button>':'')+'</div>';
 if(baseView==='distribution')return toolbar+searchToolbar()+'<div class="toolbar distribution-reference-toolbar"><label for="distributionFirstWeekday">El día 1 cae en:</label><select id="distributionFirstWeekday">'+[[1,'Lunes'],[2,'Martes'],[3,'Miércoles'],[4,'Jueves'],[5,'Viernes'],[6,'Sábado'],[0,'Domingo']].map(([n,name])=>'<option value="'+n+'" '+(n===distributionFirstWeekday?'selected':'')+'>'+name+'</option>').join('')+'</select></div>'+categoryLegend()+'<p class="muted base-cal-note">Mes de referencia de 31 días: muestra juntos los días fijos y las rutinas diarias y semanales. No aplica festivos ni fechas de inicio; las rutinas temporales muestran su intervalo y las fechas únicas o específicas llevan su fecha real. Las semanas alternas se cuentan desde la primera semana de referencia. '+(admin()?'Arrastra cualquier tarea arriba o abajo para ordenar el día. Solo las mensuales pueden pasar a otro día.':'Puedes consultar todas tus tareas base; solo el administrador puede editarlas.')+' Toca el recuadro para ver el detalle.</p><div id="list">'+distributionGrid()+'</div>';
 if(baseView==='calendar')return toolbar+searchToolbar()+'<div class="toolbar base-calendar-toolbar"><button class="button small" data-action="base-prev-month" aria-label="Mes anterior">‹</button><h2>'+esc(monthText(baseCalendarMonth))+'</h2><button class="button small" data-action="base-next-month" aria-label="Mes siguiente">›</button><button class="button small" data-action="base-today">Hoy</button><input type="month" id="baseCalendarMonth" aria-label="Ir a mes" value="'+baseCalendarMonth+'"></div>'+categoryLegend()+'<p class="muted base-cal-note">Previsión de las tareas base activas según el calendario laboral. Para ver estados reales, entra en Mis tareas → Calendario.</p><div id="list">'+baseCalendarGrid()+'</div>';
 return toolbar+'<p class="note">'+(admin()?'Eliminar una tarea base detiene su repetición y retira sus pendientes. Las ejecuciones y el historial se conservan.':'Puedes crear tareas y ejecutarlas. Solo el administrador puede editar o eliminar tareas base.')+'</p>'+searchToolbar()+categoryLegend()+'<section class="panel"><div id="list">'+templateRows()+'</div></section>';
}
function scrollCalendarTo(id){
 const el=document.getElementById(id);if(!el)return;
 const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 el.scrollIntoView({behavior:reduced?'auto':'smooth',block:'start'});
 if(id.endsWith('-details'))el.focus({preventScroll:true});
}
function reviewRows(){return taskRows(live().filter(t=>t.status==='awaitingReview'&&match(t)),'No hay actividades esperando tu revisión.')}
function supervisionNotices(){
 const all=(model.notices||[]).sort((a,b)=>(b.at?.toMillis?.()||b.at||0)-(a.at?.toMillis?.()||a.at||0)),notices=all.filter(n=>!n.seen),seen=all.filter(n=>n.seen);
 const item=n=>'<article class="supervision-notice '+(n.seen?'notice-seen':'')+'"><div><span class="pill '+(n.seen?'gray':'red')+'">'+(n.action==='created'?'Tarea creada':'Tarea editada')+'</span><div class="task-title">'+esc(n.title)+'</div><div class="task-meta">'+esc(n.actorName)+' · '+esc(C.timeLabel(n.at?.toMillis?.()||n.at))+(n.snapshot?' · '+esc(freq(n.snapshot))+' · Inicio '+esc(C.displayDate(n.snapshot.startDate)):'')+'</div></div><div class="task-actions"><button class="button small" data-action="inspect-notice" data-id="'+esc(n.templateId)+'">Ver tarea</button>'+(!n.seen?'<button class="button small" data-action="ack-notice" data-id="'+esc(n.id)+'">Marcar como vista</button>':'')+'</div></article>';
 return '<section class="panel supervision-panel"><div class="panel-head"><h3>Nuevas tareas de colaboradores <span class="pill red">'+notices.length+'</span></h3></div>'+(notices.length?notices.map(item).join(''):'<div class="empty">No hay avisos nuevos.</div>')+(seen.length?'<details class="panel-content"><summary>Historial de avisos vistos ('+seen.length+')</summary>'+seen.map(item).join('')+'</details>':'')+'</section>';
}
function reviewView(){return supervisionNotices()+'<p class="note">Si el colaborador ejecuta primero, aquí puedes aprobar o devolver. Si ejecutas tú primero, esa actividad queda registrada a tu nombre y el colaborador no puede marcarla.</p>'+searchToolbar()+'<section class="panel"><div id="list">'+reviewRows()+'</div></section>'}
function historyRows(){return taskRows(visible().filter(t=>!C.openTask(t)&&(t.status!=='cancelled'||t.manualCancelled)&&match(t)),'Aún no hay actividades ejecutadas.')}
function historyView(){return searchToolbar()+'<section class="panel"><div id="list">'+historyRows()+'</div></section>'}
function reportTasks(){return live().filter(t=>t.period===reportMonth&&(!reportPerson||t.assigneeId===reportPerson)&&(reportPeriod==='all'||(reportPeriod==='first'?Number(t.nominalDate.slice(-2))<=15:Number(t.nominalDate.slice(-2))>15)))}
function reportsView(){const arr=reportTasks(),s=C.summary(arr,now(),extra()),rows=[['Ejecutadas a tiempo',s.ontime,'#377d55'],['Ejecutadas con retraso',s.late,'#d09b39'],['Ejecutadas por administración',s.admin,'#b34c43'],['Pendientes de revisión',s.review,'#597fa1'],['Por ejecutar',s.pending,'#a96d35'],['Programadas futuras',s.future,'#879b8d']];
 return '<div class="toolbar"><label for="reportMonth">Periodo</label><input type="month" id="reportMonth" value="'+reportMonth+'"><select id="reportPeriod"><option value="all" '+(reportPeriod==='all'?'selected':'')+'>Mes completo</option><option value="first" '+(reportPeriod==='first'?'selected':'')+'>Primera quincena</option><option value="second" '+(reportPeriod==='second'?'selected':'')+'>Segunda quincena</option></select>'+(admin()?'<select id="reportPerson"><option value="">Todos los colaboradores</option>'+model.members.filter(m=>m.role==='worker').map(m=>'<option value="'+esc(m.id)+'" '+(reportPerson===m.id?'selected':'')+'>'+esc(m.name)+'</option>').join('')+'</select>':'')+'<button class="button" data-action="export">Exportar CSV</button></div><div class="stats">'+stat('Tareas del periodo',s.total,'Según mes original')+stat('Ejecutó administración',s.admin,'No cuenta como cumplimiento')+stat('Por revisar',s.review,'No se contabilizan hasta aprobación')+stat('Cumplimiento validado',s.rate+'%','Excluye actividades futuras')+'</div>'+panel('Distribución de actividades','Corte por fecha nominal. Cada actividad cuenta una vez.','<div class="panel-content">'+rows.map(([k,n,color])=>'<div class="metric-row"><span>'+esc(k)+'</span><b>'+n+'</b></div><div class="progress"><span style="background:'+color+';width:'+(s.total?100*n/s.total:0)+'%"></span></div>').join('')+'</div>')+panel('Detalle del periodo','Incluye fecha original, efectiva y autor.',taskRows(arr))
}
function showDialog(title,content,footer=''){dlg.innerHTML='<div class="dialog-title"><h2>'+esc(title)+'</h2><button type="button" data-action="close-dialog" aria-label="Cerrar">×</button></div>'+content+(footer?'<div class="dialog-footer">'+footer+'</div>':'');if(!dlg.open)dlg.showModal()}
function correctionBlock(t){
 const correction=C.latestReturn(t);
 return '<section class="task-correction" role="note"><h3>⚠ Devuelta para corrección</h3><div class="correction-text">'+esc(correction?.note||'No se registró un motivo de devolución.')+'</div>'+(correction?'<small>'+esc(correction.actor||'Administración')+' · '+esc(C.timeLabel(correction.at))+'</small>':'')+'</section>';
}
function taskInstructions(t){
 const text=String(t.description??'').trim();
 return '<section class="task-instructions'+(text?' has-instructions':'')+'" aria-label="Instrucciones"><h3>Instrucciones</h3><div class="task-instructions-text'+(text?'':' muted')+'">'+esc(text||'Sin instrucciones adicionales')+'</div></section>';
}
function taskDetail(t){const events={undone:'Ejecución desmarcada',postponed:'Actividad posfechada',completed:'Ejecución registrada',approved:'Revisión aprobada',returned:'Devuelta para corrección',templateUpdated:'Plantilla actualizada',instructionsUpdated:'Instrucciones actualizadas',cancelled:t.manualCancelled?'Actividad eliminada':'Ocurrencia desactivada',reassigned:'Responsable reasignado'};showDialog(t.title,'<div style="margin-top:12px">'+pill(t)+'</div>'+(t.status==='returned'?correctionBlock(t):'')+taskInstructions(t)+(t.postponedTo?'<p class="note"><strong>Posfechada al '+C.displayDate(t.postponedTo)+'</strong> · Se conserva la fecha límite original.</p>':'')+(C.executedEarly(t)?'<p class="note">Ejecutada anticipadamente. Se conserva la fecha programada.</p>':'')+'<div class="detail"><div><span>Responsable</span>'+esc(person(t.assigneeId))+'</div><div><span>Categoría</span>'+esc(t.category)+'</div><div><span>Fecha nominal</span>'+C.displayDate(t.nominalDate)+'</div><div><span>Fecha límite</span>'+C.displayDate(t.dueDate)+'</div><div><span>Retraso laboral</span>'+C.taskDelay(t,now(),extra())+' días</div><div><span>Ejecutó</span>'+esc(t.execution?.actor||'—')+'</div><div><span>Fecha y hora de ejecución</span>'+esc(C.timeLabel(t.execution?.at))+'</div><div><span>Revisó</span>'+esc(t.review?.actor||'—')+'</div></div><h3 style="font-size:15px">Bitácora de actividad</h3>'+(t.history.length?'<div class="timeline">'+[...t.history].reverse().map(e=>'<div class="event"><strong>'+esc(events[e.action]||e.action)+'</strong><small>'+esc(e.actor)+' · '+esc(C.timeLabel(e.at))+(e.execution?' · '+e.execution.delayDays+' días de retraso':'')+'</small>'+(e.action==='postponed'?'<p>'+C.displayDate(e.from)+' → '+C.displayDate(e.to)+'</p>':'')+(e.note?'<p>'+esc(e.note)+'</p>':'')+'</div>').join('')+'</div>':'<p class="muted">Todavía no hay actuaciones registradas.</p>'),'<button class="button" data-action="close-dialog">Cerrar</button>'+(admin()&&C.openTask(t)?'<button class="button danger" data-action="delete-task" data-id="'+esc(t.id)+'">Eliminar</button>':'')+(admin()&&C.openTask(t)&&workers().some(w=>w.id!==t.assigneeId)?'<button class="button" data-action="reassign-task" data-id="'+esc(t.id)+'">Reasignar</button>':'')+(C.openTask(t)?'<button class="button primary" data-action="complete" data-id="'+esc(t.id)+'">Ejecutar</button>':t.status==='awaitingReview'&&admin()?'<button class="button primary" data-action="approve" data-id="'+esc(t.id)+'">Revisar</button>':admin()&&C.canReturnUnreviewed(t)?'<button class="button danger" data-action="return" data-id="'+esc(t.id)+'">Devolver</button>':'')+(C.canUndoExecution(t,actor)?'<button class="button" data-action="undo" data-id="'+esc(t.id)+'">Desmarcar</button>':'')+(C.canPostpone(t,actor)?'<button class="button" data-action="postpone" data-id="'+esc(t.id)+'">Posfechar</button>':''))
}
function undoDialog(t){
 if(!C.canUndoExecution(t,actor))return;
 showDialog('Desmarcar actividad cumplida','<p><strong>'+esc(t.title)+'</strong></p><p class="note">Volverá a estar pendiente (o devuelta si tenía una corrección). Se conserva el vencimiento y la ejecución anterior queda en la bitácora.</p><form id="undoForm"><div class="field"><label>Motivo (opcional)</label><textarea name="note" maxlength="3000" placeholder="Marcación por error"></textarea></div><div class="dialog-footer"><button type="button" class="button" data-action="close-dialog">Cancelar</button><button class="button primary" type="submit">Confirmar desmarcado</button></div></form>');
 $('#undoForm').onsubmit=async e=>{e.preventDefault();await execute(t.id,'undo',e.target.note.value.trim()||'Marcación por error')};
}
function postponeDialog(t){
 if(!C.canPostpone(t,actor))return;
 const min=C.nextWorkday(C.addDays(t.dueDate>now()?t.dueDate:now(),1),extra()),initial=t.postponedTo&&t.postponedTo>=min?t.postponedTo:min;
 showDialog('Posfechar actividad','<p><strong>'+esc(t.title)+'</strong></p><p class="note">Fecha límite original: <strong>'+C.displayDate(t.dueDate)+'</strong>. Se mantienen el retraso y la recurrencia del próximo mes. Elige un día hábil.</p><form id="postponeForm"><div class="field"><label>Nueva fecha de atención</label><input type="date" name="date" required min="'+min+'" value="'+initial+'"></div><div class="field"><label>Motivo</label><textarea name="note" required maxlength="3000" placeholder="¿Por qué se posfecha?"></textarea></div><div class="dialog-footer"><button type="button" class="button" data-action="close-dialog">Cancelar</button><button type="submit" class="button primary">Confirmar posfecha</button></div></form>');
 $('#postponeForm').onsubmit=async e=>{e.preventDefault();await execute(t.id,'postpone',e.target.note.value.trim(),e.target.date.value)};
}
function returnCompletedDialog(t){
 if(!admin()||!C.canReturnUnreviewed(t))return;
 showDialog('Devolver actividad ejecutada','<p><strong>'+esc(t.title)+'</strong></p><p class="note">La ejecución de '+esc(t.execution.actor)+' del '+C.displayDate(t.execution.date)+' quedará en la bitácora. Esta actividad volverá a estar pendiente de corrección con su fecha límite original.</p><form id="returnCompletedForm"><div class="field"><label for="returnNote">Motivo de devolución</label><textarea id="returnNote" name="note" required maxlength="3000" placeholder="Indica qué debe corregir…"></textarea></div><div class="dialog-footer"><button class="button" type="button" data-action="close-dialog">Cancelar</button><button class="button danger" type="submit">Confirmar devolución</button></div></form>');
 $('#returnCompletedForm').onsubmit=async e=>{e.preventDefault();const note=e.target.note.value.trim();if(!note)return toast('Escribe el motivo de devolución.',true);await execute(t.id,'return',note)};
}
function actionDialog(t,action,correctionConfirmed=false){
 if(action==='complete'&&t.status==='returned'&&!correctionConfirmed){
  showDialog('Revisar corrección','<p><strong>'+esc(t.title)+'</strong></p>'+correctionBlock(t),'<button type="button" class="button" data-action="close-dialog">Cancelar</button><button type="button" class="button primary" data-action="continue-returned" data-id="'+esc(t.id)+'">Continuar a ejecución</button>');
  return;
 }
 const reviewing=action==='approve';showDialog(reviewing?'Revisar actividad':'Registrar ejecución','<p style="line-height:1.4">'+esc(t.title)+'</p>'+(!reviewing&&t.status==='returned'?correctionBlock(t):'')+taskInstructions(t)+'<p class="note">'+(reviewing?'Ejecutada por '+esc(t.execution.actor)+' el '+C.displayDate(t.execution.date)+'. Al aprobar, se contabiliza el cumplimiento de esa persona.':admin()?'Vas a registrar que tú ejecutaste esta tarea, no el colaborador asignado. Se bloqueará la ejecución por ese colaborador.':'Quedará registrada a tu nombre y '+(t.reviewRequired?'pendiente de revisión.':'completada.'))+'</p>'+(!reviewing&&t.dueDate>now()?'<p class="note">Ejecución anticipada: programada para '+C.displayDate(t.dueDate)+'. Se mantendrá la fecha original y se registrará la ejecución de hoy, sin retraso.</p>':'')+'<form id="actionForm"><div class="field"><label for="note">'+(reviewing?'Observación / motivo de devolución':'Observaciones de ejecución (opcional)')+'</label><textarea id="note" name="note" maxlength="3000" placeholder="Escribe una observación o referencia del soporte…"></textarea></div><div class="dialog-footer"><button class="button" type="button" data-action="close-dialog">Cancelar</button>'+(reviewing?'<button class="button danger" type="submit" name="decision" value="return">Devolver</button>':'')+'<button class="button primary" type="submit" name="decision" value="'+action+'">'+(reviewing?'Aprobar':'Confirmar ejecución')+'</button></div></form>');
 $('#actionForm').onsubmit=async e=>{e.preventDefault();const decision=e.submitter?.value||action,note=e.target.note.value;if(decision==='return'&&!note.trim()){toast('Escribe el motivo de devolución.',true);return}await execute(t.id,decision,note)}
}
async function execute(id,action,note,date){
 if(busy)return;busy=true;dlg.querySelectorAll('button').forEach(b=>b.disabled=true);
 try{if(mode==='demo'){const cached=JSON.parse(localStorage.getItem(DEKEY)||'null');if(cached)model=cached;let index=model.tasks.findIndex(t=>t.id===id);if(index<0)throw Error('Actividad no encontrada.');model.tasks[index]=action==='postpone'?C.postponeTask(model.tasks[index],actor,Date.now(),date,note,extra()):C.applyAction(model.tasks[index],action,actor,Date.now(),note,extra());saveDemo()}else{await backend.call('taskAction',{id,action,note,date});await refresh()}dlg.close();render();toast(action==='undo'?'Ejecución desmarcada.':action==='postpone'?'Actividad posfechada.':action==='cancel'?'Actividad eliminada.':action==='return'?'Actividad devuelta.':action==='approve'?'Revisión aprobada.':'Ejecución registrada.')}
 catch(e){toast(e.message||'No fue posible actualizar.',true);if(mode==='cloud')await refresh().catch(()=>{});renderView()}finally{busy=false;dlg.querySelectorAll('button').forEach(b=>b.disabled=false)}
}
function deleteDialog(t,isBase=false){
 if(!admin()||!t||(!isBase&&!C.openTask(t))||(isBase&&t.archived))return;
 const count=isBase?model.tasks.filter(x=>x.templateId===t.id&&C.openTask(x)).length:1;
 showDialog(isBase?'Eliminar tarea base':'Eliminar actividad','<p><strong>'+esc(t.title)+'</strong></p><p class="note">'+(isBase?'Se detendrá la generación de nuevas actividades y se retirarán '+count+' pendientes o devueltas. Las actividades ejecutadas y revisadas se conservan.':'Solo se elimina esta ocurrencia; las próximas repeticiones no se modificarán.')+' El registro de eliminación se conservará en el historial.</p><form id="deleteForm"><div class="field"><label>Motivo de eliminación</label><textarea name="note" required maxlength="3000" placeholder="Ej. Tarea duplicada o ya no corresponde"></textarea></div><div class="dialog-footer"><button type="button" class="button" data-action="close-dialog">Cancelar</button><button type="submit" class="button danger">Confirmar eliminación</button></div></form>');
 $('#deleteForm').onsubmit=async e=>{e.preventDefault();const note=String(new FormData(e.target).get('note')||'').trim();if(!note){toast('Indica el motivo de eliminación.',true);return}if(!isBase){await execute(t.id,'cancel',note);return}if(busy)return;busy=true;const btn=e.target.querySelector('[type=submit]');btn.disabled=true;try{
  if(mode==='demo'){const cached=JSON.parse(localStorage.getItem(DEKEY)||'null');if(cached)model=cached;const plan=C.archiveTemplate(model.templates.find(x=>x.id===t.id),model.tasks,actor,Date.now(),note);model.templates=model.templates.map(x=>x.id===t.id?plan.base:x);const map=new Map(plan.cancelled.map(x=>[x.id,x]));model.tasks=model.tasks.map(x=>map.get(x.id)||x);demoSync()}else{await backend.call('archiveTemplate',{id:t.id,note});await refresh()}
  dlg.close();render();toast('Tarea base eliminada.');
 }catch(err){toast(err.message||'No fue posible eliminar.',true)}finally{busy=false;btn.disabled=false}}
}
function templateDialog(id){if(id&&!editableBase(model.templates.find(x=>x.id===id)))return toast('No puedes editar esta tarea.',true);const t=model.templates.find(x=>x.id===id)||{title:'',description:'',category:'Administración',priority:'Normal',assigneeId:admin()?(model.members.find(x=>x.role==='worker'&&x.active)?.id||''):actor.id,frequency:'daily',day:1,weekdays:[1],date:now(),active:true,reviewRequired:true};
 const formStart=t.startDate||(t.startMonth?t.startMonth+'-01':now());
 const options=(a,sel)=>a.map(x=>'<option '+(x===sel?'selected':'')+'>'+esc(x)+'</option>').join('');
 showDialog(id?'Editar tarea base':'Nueva tarea base','<form id="templateForm"><div class="field"><label for="title">Actividad</label><textarea id="title" name="title" maxlength="500" required style="min-height:60px">'+esc(t.title)+'</textarea></div><div class="field"><label for="desc">Instrucciones</label><textarea id="desc" name="description" maxlength="3000">'+esc(t.description)+'</textarea></div><div class="form-grid"><div class="field"><label>Responsable</label><select name="assigneeId" required>'+model.members.filter(x=>x.role==='worker'&&x.active&&(admin()||x.id===actor.id)).map(x=>'<option value="'+esc(x.id)+'" '+(x.id===t.assigneeId?'selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select></div><div class="field"><label>Categoría</label><select name="category">'+options(C.CATEGORIES,t.category)+'</select></div><div class="field"><label>Prioridad</label><select name="priority">'+options(['Normal','Alta','Urgente'],t.priority)+'</select></div><div class="field"><label>Frecuencia</label><select name="frequency" id="freq">'+Object.entries(C.FREQUENCIES).map(([k,v])=>'<option value="'+k+'" '+(k===t.frequency?'selected':'')+'>'+v+'</option>').join('')+'</select></div><div class="field" id="generalStartField"><label for="taskStart">Fecha de inicio</label><input type="date" id="taskStart" name="startDate" required value="'+esc(formStart)+'" '+(!id?'min="'+now()+'"':'')+'><small>Las tareas se programan a partir de esta fecha.</small></div></div><div id="freqFields"></div><div class="field"><label class="check"><input type="checkbox" name="reviewRequired" '+(t.reviewRequired||!admin()?'checked':'')+' '+(!admin()?'disabled':'')+'> Requiere revisión del administrador</label><label class="check"><input type="checkbox" name="active" '+(t.active||!admin()?'checked':'')+' '+(!admin()?'disabled':'')+'> Actividad activa</label></div><p class="note">Si la fecha cae en domingo o festivo, se traslada al día hábil anterior sin quedar antes del inicio; en ese caso se usa el siguiente día hábil. Para meses cortos, el día 29, 30 o 31 se ajusta al último día del mes antes de adelantarlo.</p><div class="dialog-footer template-dialog-footer">'+(id&&!t.archived&&admin()?'<button type="button" class="button danger" data-action="delete-template" data-id="'+esc(id)+'">Eliminar tarea base</button>':'')+'<button type="button" class="button" data-action="close-dialog">Cancelar</button><button type="submit" class="button primary">Guardar actividad</button></div></form>');
 const dayChoices=(chosen)=>['Lun','Mar','Mié','Jue','Vie','Sáb'].map((n,i)=>'<label><input type="checkbox" name="weekdays" value="'+(i+1)+'" '+(chosen.includes(i+1)?'checked':'')+'>'+n+'</label>').join('');
 let durationDates=[...(t.durationDates||[])];
 function freqFields(){
  const f=$('#freq').value,fields=$('#freqFields');$('#generalStartField').hidden=f==='duration';$('#taskStart').disabled=f==='duration';
  if(f==='monthly')fields.innerHTML='<div class="field"><label>Día del mes (1–31)</label><input name="day" type="number" min="1" max="31" required value="'+(t.day||1)+'"></div>';
  else if(f==='weekly')fields.innerHTML='<div class="field"><label>Días de ejecución</label><div class="weekdays">'+dayChoices(t.weekdays?.length?t.weekdays:[1])+'</div></div>';
  else if(f==='once'){const min=[now(),$('#taskStart').value||now()].sort().at(-1);fields.innerHTML='<div class="field"><label>Fecha de ejecución</label><input id="onceDate" name="date" type="date" min="'+min+'" required value="'+esc(t.date&&t.date>=min?t.date:min)+'"></div>';}
  else if(f==='duration'){
   const start=t.durationStart||$('#taskStart').value||formStart,end=t.durationEnd||C.addDays(start,30),mode=t.durationMode||'daily';
   fields.innerHTML='<div class="duration-box"><div class="form-grid"><div class="field"><label for="durationStart">Fecha de inicio</label><input type="date" id="durationStart" name="durationStart" required value="'+esc(start)+'" '+(!id?'min="'+now()+'"':'')+'></div><div class="field"><label for="durationEnd">Fecha de finalización</label><input type="date" id="durationEnd" name="durationEnd" required value="'+esc(end)+'" min="'+esc(start)+'"></div></div><div class="field"><label for="durationMode">Ejecutar dentro de esta duración</label><select name="durationMode" id="durationMode">'+[['daily','Todos los días hábiles'],['weekly','Días de la semana / intervalo de semanas'],['dates','Fechas específicas'],['calendar','Selecciona los días que se repetirá (calendario)']].map(([k,label])=>'<option value="'+k+'" '+(mode===k?'selected':'')+'>'+label+'</option>').join('')+'</select></div><div id="durationWeekly"><div class="field"><label>Días de ejecución</label><div class="weekdays">'+dayChoices(t.weekdays?.length?t.weekdays:[1])+'</div></div><div class="field"><label for="weekInterval">Repetir cada cuántas semanas</label><input type="number" id="weekInterval" name="weekInterval" min="1" max="52" value="'+(t.weekInterval||1)+'" required><small>1 = cada semana; 2 = cada dos semanas; etc.</small></div></div><div id="durationSpecific"><div class="field"><label for="specificDate">Seleccionar fechas de ejecución</label><div class="toolbar"><input type="date" id="specificDate" min="'+esc(start)+'" max="'+esc(end)+'" value="'+esc(start)+'"><button type="button" id="addSpecificDate" class="button small">+ Añadir fecha</button></div></div></div><div id="durationCalendar"><div id="durationPicker"></div></div><div id="durationDateList"><div id="specificDates"></div></div><p class="muted duration-hint">No se crean tareas fuera del intervalo. Los días no laborales se ajustan a un día hábil dentro del periodo. Las pendientes vencidas se conservan.</p></div>';
   let pickerMonth=C.monthKey(durationDates[0]||start);
   const updateDates=()=>{const list=$('#specificDates'),kind=$('#durationMode').value;list.innerHTML=durationDates.length?durationDates.map(d=>'<span class="selected-date"><input type="hidden" name="durationDates" value="'+esc(d)+'" '+(!['dates','calendar'].includes(kind)?'disabled':'')+'>'+C.displayDate(d)+' <button type="button" class="remove-specific" aria-label="Quitar '+C.displayDate(d)+'" data-date="'+esc(d)+'">×</button></span>').join(''):'<span class="muted">No hay fechas seleccionadas.</span>';list.querySelectorAll('button').forEach(b=>b.onclick=()=>{durationDates=durationDates.filter(x=>x!==b.dataset.date);updateDates();drawPicker()})};
   function drawPicker(){
    if($('#durationMode').value!=='calendar')return;
    const a=$('#durationStart').value||start,b=$('#durationEnd').value||end,picker=$('#durationPicker');if(!C.validDate(a)||!C.validDate(b)||a>b){picker.innerHTML='<p class="muted">Selecciona un intervalo válido.</p>';return}
    const min=C.monthKey(a),max=C.monthKey(b);if(pickerMonth<min)pickerMonth=min;if(pickerMonth>max)pickerMonth=max;
    const [y,m]=pickerMonth.split('-').map(Number);let cells=Array((C.weekday(pickerMonth+'-01')+6)%7).fill('<span></span>').join('');
    for(let n=1;n<=C.daysInMonth(y,m);n++){const d=C.dateOf(pickerMonth,n),sel=durationDates.includes(d),off=d<a||d>b;cells+='<button type="button" class="picker-day '+(sel?'selected ':'')+(!C.isWorkday(d,extra())?'nonwork':'')+'" data-pick-date="'+d+'" aria-label="'+C.displayDate(d)+'" aria-pressed="'+sel+'" '+(off?'disabled':'')+'>'+n+'</button>'}
    picker.innerHTML='<div class="picker-nav"><button type="button" class="button small" data-pick-month="-1" aria-label="Mes anterior" '+(pickerMonth===min?'disabled':'')+'>‹</button><strong>'+esc(monthText(pickerMonth))+'</strong><button type="button" class="button small" data-pick-month="1" aria-label="Mes siguiente" '+(pickerMonth===max?'disabled':'')+'>›</button></div><div class="picker-grid">'+['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(d=>'<span class="picker-dow">'+d+'</span>').join('')+cells+'</div><p class="muted picker-summary">'+durationDates.length+' fechas seleccionadas. Toca un día para seleccionar o quitarlo.</p>';
    picker.querySelectorAll('[data-pick-month]').forEach(btn=>btn.onclick=()=>{pickerMonth=C.shiftMonth(pickerMonth,Number(btn.dataset.pickMonth));drawPicker()});
    picker.querySelectorAll('[data-pick-date]').forEach(btn=>btn.onclick=()=>{const d=btn.dataset.pickDate;if(d<a||d>b)return;if(durationDates.includes(d))durationDates=durationDates.filter(x=>x!==d);else{if(durationDates.length>=366){toast('Máximo 366 fechas específicas.',true);return}durationDates=[...durationDates,d].sort()}updateDates();drawPicker()});
   }
   const toggle=()=>{const weekly=$('#durationWeekly'),specific=$('#durationSpecific'),kind=$('#durationMode').value;weekly.hidden=kind!=='weekly';specific.hidden=kind!=='dates';$('#durationCalendar').hidden=kind!=='calendar';$('#durationDateList').hidden=!['dates','calendar'].includes(kind);weekly.querySelectorAll('input').forEach(x=>x.disabled=weekly.hidden);specific.querySelectorAll('input,button').forEach(x=>x.disabled=specific.hidden);updateDates();drawPicker()};
   const bounds=()=>{const a=$('#durationStart').value,b=$('#durationEnd').value;$('#durationEnd').min=a;$('#specificDate').min=a;$('#specificDate').max=b;if(C.validDate(a)&&C.validDate(b)&&a<=b){const count=durationDates.length;durationDates=durationDates.filter(d=>d>=a&&d<=b);if(count!==durationDates.length)toast('Se retiraron las fechas fuera del nuevo intervalo.')}updateDates();drawPicker()};
   $('#durationStart').onchange=bounds;$('#durationEnd').onchange=bounds;
   $('#addSpecificDate').onclick=()=>{const d=$('#specificDate').value;if(!C.validDate(d)||d<$('#durationStart').value||d>$('#durationEnd').value){toast('Elige una fecha dentro del intervalo.',true);return}if(durationDates.length>=366&&!durationDates.includes(d)){toast('Máximo 366 fechas específicas.',true);return}durationDates=[...new Set([...durationDates,d])].sort();updateDates();drawPicker()};
   $('#durationMode').onchange=toggle;toggle();
  }else fields.innerHTML='';
 }
 $('#taskStart').onchange=()=>{if($('#freq').value==='once'){const d=$('#onceDate'),min=[now(),$('#taskStart').value||now()].sort().at(-1);d.min=min;if(d.value<min)d.value=min}};$('#freq').onchange=freqFields;freqFields();
 $('#templateForm').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;let form=new FormData(e.target),raw=Object.fromEntries(form);raw.weekdays=form.getAll('weekdays');raw.durationDates=form.getAll('durationDates');raw.active=form.has('active');raw.reviewRequired=form.has('reviewRequired');raw.expectedVersion=t.version||0;if(!admin()){raw.active=true;raw.reviewRequired=true;raw.assigneeId=actor.id}const btn=e.target.querySelector('[type=submit]');btn.disabled=true;
 try{if(mode==='demo'){const existing=model.templates.find(x=>x.id===id);let value=admin()?C.configureTemplateStart(C.validateTemplate(raw,model.members.filter(x=>x.role==='worker'&&x.active).map(x=>x.id),now(),id||crypto.randomUUID(),(existing?.version||0)+1),raw,existing,now()):C.workerBaseValue(raw,existing,actor,now(),id||actor.id+'~'+crypto.randomUUID());if(!admin()){value.createdAt=existing?.createdAt||Date.now();value.updatedAt=Date.now();model.notices=[...(model.notices||[]),{id:value.id+'~'+value.version,templateId:value.id,version:value.version,action:'created',actorId:actor.id,actorName:actor.name,title:value.title,at:Date.now(),seen:false,snapshot:{...value}}]}else if(existing?.workerOwned)Object.assign(value,{workerOwned:true,createdBy:existing.createdBy,createdByName:existing.createdByName,createdAt:existing.createdAt,updatedBy:actor.id,updatedAt:Date.now(),scheduleEffectiveDate:C.addDays(now(),1)});if(existing){model.templates=model.templates.map(x=>x.id===id?value:x)}else model.templates.push(value);demoSync()}else{const saved=await backend.call('saveTemplate',{id:id||null,raw});await refresh();if(saved.generationPending){dlg.close();render();toast(saved.message,true);return}}dlg.close();render();toast('Tarea base guardada.')}catch(err){toast(err.message||'No fue posible guardar.',true)}finally{busy=false;btn.disabled=false}}
}
function exportCSV(){const arr=sortTasks(reportTasks());const columns=['Actividad','Categoría','Responsable','Periodo','Fecha nominal','Fecha límite','Estado','Ejecutó','Fecha ejecución','Hora ejecución','Días de retraso','Revisó','Fecha revisión','Observación'];
 const csvCell=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
 const rows=arr.map(t=>[t.title,t.category,person(t.assigneeId),t.period,C.displayDate(t.nominalDate),C.displayDate(t.dueDate),badge(t)[1],t.execution?.actor||'',C.displayDate(t.execution?.date),C.timeLabel(t.execution?.at),C.taskDelay(t,now(),extra()),t.review?.actor||'',C.timeLabel(t.review?.at),t.execution?.note||'']);const content='\ufeff'+[columns,...rows].map(row=>row.map(csvCell).join(';')).join('\r\n'),link=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));link.href=url;link.download='TaskControl_'+reportMonth+'_'+reportPeriod+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),5000)
}
// All displayed cards may be ordered within their day; only monthly cards may cross days.
let monthlyDrag=null,dropMark=null,ignoreDragClick=0,touchDrag=null;
const canMoveMonthly=()=>admin()&&nav==='templates'&&baseView==='distribution'&&!busy&&!dlg.open;
function dropPosition(target,y,drag){
 const cell=target?.closest?.('.distribution-cell');if(!cell||!drag)return null;
 const day=Number(cell.dataset.distributionDay);
 if(day!==drag.sourceDay&&drag.frequency!=='monthly')return null;
 // Use the drop Y coordinate rather than the event target. Gaps and nested text are valid drop points.
 const cards=[...cell.querySelectorAll('[data-reference-drag]')].filter(c=>c.dataset.referenceDrag!==drag.id);
 const next=cards.find(c=>{const r=c.getBoundingClientRect();return y<r.top+r.height/2});
 return {day,beforeId:next?.dataset.referenceDrag||'',cell,marker:next||cards.at(-1)||null,after:!next};
}
function clearDrop(){
 if(dropMark){dropMark.cell?.classList.remove('monthly-drop-target');dropMark.marker?.classList.remove('drop-before','drop-after');dropMark=null}
}
function showDrop(pos){clearDrop();if(!pos)return;dropMark=pos;pos.cell.classList.add('monthly-drop-target');pos.marker?.classList.add(pos.after?'drop-after':'drop-before')}
function resetDrag(){clearDrop();monthlyDrag?.element?.classList.remove('is-dragging');monthlyDrag=null}
async function moveReference(d,pos){
 if(!pos||!canMoveMonthly())return;
 const {id,version:expectedVersion,sourceDay,firstWeekday}=d,t=model.templates.find(t=>t.id===id);
 if(!t||!t.active||t.archived||pos.day!==sourceDay&&t.frequency!=='monthly')return;
 busy=true;
 try{
  if(mode==='demo'){
   const stored=JSON.parse(localStorage.getItem(DEKEY)||'null');if(stored)model=stored;
   const old=model.templates.find(x=>x.id===id);if(!old||(old.version||1)!==expectedVersion)throw Error('La tarea cambió; actualiza antes de moverla.');
   model.distributionOrder=C.referenceReorder(model.distributionOrder||{},model.templates,id,sourceDay,pos.day,pos.beforeId,firstWeekday);
   if(sourceDay!==pos.day){const next=C.moveMonthlySchedule(old,pos.day,now(),model.tasks.filter(x=>x.templateId===id),extra());model.templates=model.templates.map(x=>x.id===id?next:x);demoSync()}else saveDemo();
  }else{
   await backend.call(sourceDay===pos.day?'reorderReferenceDay':'moveMonthlyTemplate',{id,sourceDay,day:pos.day,beforeId:pos.beforeId,version:expectedVersion,firstWeekday});await refresh();
  }
  distributionDay=pos.day;renderView();const saved=model.templates.find(x=>x.id===id);const deferred=saved&&C.monthlyDayFor(saved,C.monthKey(now()))!==pos.day;toast(sourceDay===pos.day?'Orden guardado.':deferred?'Día mensual cambiado al '+pos.day+'. Se aplica desde el próximo mes; se conserva el mes actual.':'Día mensual cambiado al '+pos.day+'. Las ejecuciones y vencidas se conservan.');
 }catch(err){toast(err.message||'No se pudo guardar el cambio.',true);if(mode==='cloud')await refresh().catch(()=>{});renderView()}finally{busy=false}
}
function beginMonthlyDrag(card){
 if(!canMoveMonthly()||!card)return false;
 const t=model.templates.find(x=>x.id===card.dataset.referenceDrag),cell=card.closest('.distribution-cell');
 if(!t||!t.active||t.archived||!cell)return false;
 monthlyDrag={id:t.id,frequency:t.frequency,version:t.version||1,sourceDay:Number(cell.dataset.distributionDay),firstWeekday:distributionFirstWeekday,element:card};
 card.classList.add('is-dragging');return true;
}
document.addEventListener('dragstart',e=>{const card=e.target.closest?.('[data-reference-drag]');if(!card)return;if(!beginMonthlyDrag(card)){e.preventDefault();return}if(e.dataTransfer){e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',monthlyDrag.id)}});
document.addEventListener('dragover',e=>{if(!monthlyDrag)return;const pos=dropPosition(e.target,e.clientY,monthlyDrag);if(pos){e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='move'}else if(e.dataTransfer)e.dataTransfer.dropEffect='none';showDrop(pos)});
document.addEventListener('drop',e=>{if(!monthlyDrag)return;const pos=dropPosition(e.target,e.clientY,monthlyDrag);if(!pos){resetDrag();return}e.preventDefault();const d=monthlyDrag;resetDrag();ignoreDragClick=Date.now()+350;moveReference(d,pos)});
document.addEventListener('dragend',()=>{if(monthlyDrag)resetDrag()});
document.addEventListener('touchstart',e=>{const card=e.target.closest?.('[data-reference-drag]');if(!card||!canMoveMonthly()||e.touches.length!==1)return;const p=e.touches[0];touchDrag={card,x:p.clientX,y:p.clientY,active:false,timer:setTimeout(()=>{if(touchDrag?.card===card&&beginMonthlyDrag(card)){touchDrag.active=true;ignoreDragClick=Date.now()+1000}},380)}},{passive:true});
document.addEventListener('touchmove',e=>{if(!touchDrag)return;const p=e.touches[0];if(!p)return;if(!touchDrag.active){if(Math.hypot(p.clientX-touchDrag.x,p.clientY-touchDrag.y)>10){clearTimeout(touchDrag.timer);touchDrag=null}return}if(!monthlyDrag)return;if(e.cancelable)e.preventDefault();const target=document.elementFromPoint(p.clientX,p.clientY);showDrop(dropPosition(target,p.clientY,monthlyDrag));const scroller=monthlyDrag.element.closest('.base-calendar-scroll');if(scroller){const r=scroller.getBoundingClientRect();if(p.clientX<r.left+28)scroller.scrollLeft-=20;else if(p.clientX>r.right-28)scroller.scrollLeft+=20}if(p.clientY<70)window.scrollBy(0,-18);else if(p.clientY>window.innerHeight-70)window.scrollBy(0,18)},{passive:false});
document.addEventListener('touchend',e=>{if(!touchDrag)return;clearTimeout(touchDrag.timer);const active=touchDrag.active;touchDrag=null;if(!active||!monthlyDrag)return;if(e.cancelable)e.preventDefault();const p=e.changedTouches[0],d=monthlyDrag,pos=p?dropPosition(document.elementFromPoint(p.clientX,p.clientY),p.clientY,d):null;resetDrag();ignoreDragClick=Date.now()+500;moveReference(d,pos)},{passive:false});
document.addEventListener('touchcancel',()=>{if(touchDrag){clearTimeout(touchDrag.timer);touchDrag=null}resetDrag()});
document.addEventListener('click',async e=>{
 if(Date.now()<ignoreDragClick&&e.target.closest?.('.distribution-calendar')){e.preventDefault();return}
 const btn=e.target.closest('button')||e.target.closest('[data-day],[data-base-day],[data-distribution-day]');if(!btn)return;
 if(btn.dataset.nav){if(!tabs.some(x=>x[0]===btn.dataset.nav)||(!admin()&&adminTabs.includes(btn.dataset.nav)))return;if(dlg.open)dlg.close();nav=btn.dataset.nav;if(nav==='templates'&&!admin())showArchived=false;if(nav==='calendar'){calendarPerson='';calendarStatuses=[];const current=C.monthKey(now()),items=live();if(!items.some(t=>t.dueDate.startsWith(current))){const first=items.filter(t=>t.dueDate>=now()).sort((a,b)=>a.dueDate.localeCompare(b.dueDate))[0];if(first){calendarMonth=C.monthKey(first.dueDate);selectedDay=first.dueDate}}}filter=nav==='tasks'?['any']:['all'];resetTaskDates();if(nav==='tasks')setTaskMonth(C.monthKey(now()));query='';catFilter='';baseCategories=[];personFilter='';render();window.scrollTo(0,0);return}
 if(btn.dataset.baseCategory&&nav==='templates'){
  const category=btn.dataset.baseCategory;if(category!=='all'&&!C.CATEGORIES.includes(category))return;
  baseCategories=C.toggleCategorySelection(baseCategories,category);
  renderView();
  const focused=[...document.querySelectorAll('[data-base-category]')].find(x=>x.dataset.baseCategory===category);focused?.focus({preventScroll:true});
  return;
 }
 if(btn.dataset.calendarStatus&&nav==='calendar'){
  const key=btn.dataset.calendarStatus;if(key!=='all'&&!C.CALENDAR_STATUS_FILTERS.includes(key))return;
  calendarStatuses=C.toggleCalendarStatus(calendarStatuses,key);renderView();
  const focused=[...document.querySelectorAll('[data-calendar-status]')].find(x=>x.dataset.calendarStatus===key);focused?.focus({preventScroll:true});return;
 }
 if(btn.dataset.taskShortcut){const target=btn.dataset.taskShortcut;if(!['all','late','review','doneWorker','returned'].includes(target))return;nav='tasks';filter=[target];resetTaskDates();if(target==='doneWorker')setTaskMonth(C.monthKey(now()));query='';catFilter='';personFilter='';render();window.scrollTo(0,0);return}
 if(btn.dataset.filter&&nav==='tasks'){const key=btn.dataset.filter;toggleTaskFilter(key);renderView();[...document.querySelectorAll('[data-filter]')].find(el=>el.dataset.filter===key)?.focus({preventScroll:true});return}
 if(btn.dataset.day&&nav==='calendar'){selectedDay=btn.dataset.day;renderView();scrollCalendarTo('calendar-day-details');return}
 if(btn.dataset.baseDay&&nav==='templates'&&baseView==='calendar'){baseSelectedDay=btn.dataset.baseDay;renderView();scrollCalendarTo('base-calendar-day-details');return}
 if(btn.dataset.distributionDay&&nav==='templates'&&baseView==='distribution'){distributionDay=Number(btn.dataset.distributionDay);renderView();scrollCalendarTo('distribution-day-details');return}
 const action=btn.dataset.action,id=btn.dataset.id,t=model.tasks.find(x=>x.id===id);if(!action)return;
 if(action==='close-dialog'){dlg.close();return}
 if(action==='clear-task-dates'&&nav==='tasks'){resetTaskDates();renderView()}
 else if(action==='continue-returned'&&t&&t.status==='returned'&&(admin()||t.assigneeId===actor.id))actionDialog(t,'complete',true);
 else if(action==='import-seed'&&admin()&&mode==='cloud')importSeedDialog();
 else if(action==='refresh'){try{btn.disabled=true;await refresh();render();toast('Datos actualizados.')}catch(err){toast(err.message,true)}finally{btn.disabled=false}}
 else if(action==='logout'){if(dlg.open)dlg.close();await disablePush(false);await backend.logout();}
 else if(action==='detail'&&t)taskDetail(t);
 else if(action==='delete-task'&&admin()&&t)deleteDialog(t);
 else if(action==='delete-template'&&admin())deleteDialog(model.templates.find(x=>x.id===id),true);
 else if(action==='toggle-archived'&&admin()){baseView='list';showArchived=!showArchived;renderView()}
 else if(action==='base-list'){baseView='list';renderView()}
 else if(action==='base-distribution'){baseView='distribution';showArchived=false;renderView()}
 else if(action==='distribution-back')scrollCalendarTo('distribution-top');
 else if(action==='base-calendar'){baseView='calendar';showArchived=false;const current=C.monthKey(now()),active=model.templates.filter(t=>t.active&&!t.archived);if(baseCalendarMonth===current&&active.length&&active.every(t=>t.startMonth&&t.startMonth>current)){baseCalendarMonth=active.map(t=>t.startMonth).sort()[0];baseSelectedDay=baseCalendarMonth+'-01'}renderView()}
 else if(['base-prev-month','base-next-month','base-today'].includes(action)){baseCalendarMonth=action==='base-today'?C.monthKey(now()):C.shiftMonth(baseCalendarMonth,action==='base-prev-month'?-1:1);baseSelectedDay=action==='base-today'?now():baseCalendarMonth+'-01';renderView()}
 else if(action==='calendar-back')scrollCalendarTo('calendar-top');
 else if(action==='base-calendar-back')scrollCalendarTo('base-calendar-top');
 else if(['complete','approve'].includes(action)&&t)actionDialog(t,action);
 else if(action==='return'&&t&&admin())returnCompletedDialog(t);
 else if(action==='undo'&&t)undoDialog(t);
 else if(action==='postpone'&&t)postponeDialog(t);
 else if(action==='new-member'&&admin())memberDialog(null);
 else if(action==='edit-member'&&admin())memberDialog(id);
 else if(action==='member-active'&&admin())memberActiveDialog(id);
 else if(action==='transfer-member'&&admin())transferDialog(id);
 else if(action==='invite-member'&&admin())await inviteMember(id);
 else if(action==='reassign-task'&&admin()&&t)reassignDialog(t);
 else if(action==='read-reminder')await readReminder(id);
 else if(action==='enable-push')await enablePush();
 else if(action==='disable-push')await disablePush(true);
 else if(action==='mobile-menu')showDialog('Más opciones','<div class="mobile-menu-list">'+tabs.filter(([k])=>(admin()||!adminTabs.includes(k))&&!['dashboard','tasks','calendar','reminders'].includes(k)).map(([k,s,l])=>'<button class="button" data-nav="'+k+'">'+esc(s)+' '+esc(l)+'</button>').join('')+'</div>');
 else if(action==='new-template'&&(admin()||actor?.role==='worker'))templateDialog(null);
 else if(action==='edit-template'&&editableBase(model.templates.find(t=>t.id===id)))templateDialog(id);
 else if(action==='inspect-notice'&&admin()){try{await refresh();render();if(model.templates.some(t=>t.id===id&&!t.archived))templateDialog(id);else toast('La tarea ya no está activa.')}catch(err){toast(err.message,true)}}
 else if(action==='ack-notice'&&admin()){try{if(mode==='demo'){const n=(model.notices||[]).find(x=>x.id===id);if(n){n.seen=true;n.seenBy=actor.id;n.seenAt=Date.now();saveDemo()}}else await backend.call('ackNotice',{id});await refresh();render()}catch(err){toast(err.message,true)}}
 else if(action==='prev-month'||action==='next-month'){calendarMonth=C.shiftMonth(calendarMonth,action==='prev-month'?-1:1);selectedDay=calendarMonth+'-01';renderView()}
 else if(action==='today'){calendarMonth=C.monthKey(now());selectedDay=now();renderView()}
 else if(action==='export')exportCSV();
 else if(action==='account'){showDialog('Mi cuenta','<p><strong>'+esc(actor.name)+'</strong> · '+(admin()?'Administrador':'Colaborador')+'</p>'+(mode==='demo'?'<div class="field"><label>Simular usuario</label><select id="mobileRole">'+available().map(x=>'<option value="'+esc(x.id)+'" '+(x.id===actor.id?'selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select></div>':'')+(installPrompt?'<button class="button" data-action="install">Instalar aplicación</button>':''),'<button class="button" data-action="close-dialog">Cerrar</button>'+(mode==='cloud'?'<button class="button" data-action="logout">Cerrar sesión</button>':''));const s=$('#mobileRole');if(s)s.onchange=e=>{actor=model.members.find(x=>x.id===e.target.value);sessionStorage.setItem('tc-role',actor.id);dlg.close();nav='dashboard';baseView='list';showArchived=false;filter=['all'];resetTaskDates();query='';catFilter='';baseCategories=[];personFilter='';render()}}
 else if(action==='install'&&installPrompt){installPrompt.prompt();await installPrompt.userChoice;installPrompt=null}
});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e});
window.addEventListener('storage',e=>{if(mode==='demo'&&e.key===DEKEY&&actor&&!dlg.open){refresh().then(render).catch(()=>{})}});
setInterval(()=>{if(actor&&!document.hidden&&!dlg.open&&!busy)refresh().then(render).catch(()=>{})},1800000);
window.addEventListener('focus',()=>{if(actor&&mode==='cloud'&&!dlg.open&&!busy)refresh().then(render).catch(()=>{})});
if('serviceWorker' in navigator&&location.protocol!=='file:'&&!window.TASKCONTROL_STANDALONE){
 const sw=navigator.serviceWorker;let hadController=!!sw.controller;
 sw.addEventListener('controllerchange',()=>{if(hadController){if(!dlg.open&&!busy)location.reload();else toast('Nueva versión disponible. Actualiza la página al terminar.')}hadController=true});
 sw.register('./sw.js',{updateViaCache:'none'}).then(r=>r.update()).catch(()=>{});
}
loadCloud().catch(e=>{app.innerHTML='<div class="login"><div class="login-card"><h1>No se pudo conectar</h1><p>'+esc(e.message)+'</p><button class="button" onclick="location.reload()">Reintentar</button></div></div>'});

// Administration and reminder inbox (the demo deliberately simulates roles only).
function memberBlockers(id){return C.blockingAssignments(id,model.templates,model.tasks)}
function reminderDescription(p,role){const r=C.normalizeReminders(p,role);if(!r.enabled)return 'Desactivados';return r.times.join(' · ')}
function membersView(){
 if(!admin())return '<div class="empty">Acceso restringido.</div>';
 const roster=[...model.members].sort((a,b)=>a.role.localeCompare(b.role)||a.name.localeCompare(b.name,'es'));
 const active=roster.filter(m=>m.active&&m.role==='worker').length, enabled=roster.filter(m=>m.active&&C.normalizeReminders(m.reminders,m.role).enabled).length;
 const content=roster.map(m=>{
  const b=memberBlockers(m.id),adminAccount=m.role==='admin',canTransfer=!adminAccount&&(b.bases+b.pending)>0&&workers().some(w=>w.id!==m.id);
  return '<article class="member-row"><div class="member-identity"><span class="member-avatar">'+esc(m.name.slice(0,1).toUpperCase())+'</span><div><strong>'+esc(m.name)+'</strong><div class="task-meta">'+esc(m.email||'Correo sin registrar')+'</div><div class="member-tags"><span class="pill '+(adminAccount?'blue':'gray')+'">'+(adminAccount?'Administrador':'Colaborador')+'</span><span class="pill '+(m.active?'green':'gray')+'">'+(m.active?'Activo':'Inactivo')+'</span></div></div></div><div><div class="member-caption">Responsabilidades</div><strong>'+b.bases+' tareas base · '+b.pending+' pendientes</strong></div><div><div class="member-caption">Horarios de aviso</div><strong>'+esc(reminderDescription(m.reminders,m.role))+'</strong></div><div class="member-actions"><button class="button small primary" data-action="edit-member" data-id="'+esc(m.id)+'">Editar</button>'+(!adminAccount&&mode==='cloud'&&m.email&&m.active?'<button class="button small" data-action="invite-member" data-id="'+esc(m.id)+'">Enviar acceso</button>':'')+(canTransfer?'<button class="button small" data-action="transfer-member" data-id="'+esc(m.id)+'">Reasignar</button>':'')+(!adminAccount?'<button class="button small '+(m.active?'danger':'')+'" data-action="member-active" data-id="'+esc(m.id)+'">'+(m.active?'Desactivar':'Activar')+'</button>':'')+'</div></article>';
 }).join('');
 return '<div class="toolbar"><button class="button primary" data-action="new-member">+ Nuevo colaborador</button><span class="base-count">Cuentas y recordatorios individuales</span></div><div class="stats member-stats">'+stat('Colaboradores activos',active,'Con acceso a sus tareas')+stat('Colaboradores inactivos',roster.filter(m=>!m.active&&m.role==='worker').length,'Historial conservado')+stat('Avisos habilitados',enabled,'Horarios individuales')+'</div>'+(mode==='demo'?'<p class="note">Demostración local: puedes crear y simular colaboradores. No se envían correos ni notificaciones reales. En Firebase, cada cuenta ingresa con su propio correo y contraseña.</p>':'')+panel('Equipo','Solo el administrador puede crear cuentas, editar sus recordatorios y reasignar actividades.',content);
}
function reminderFields(m){
 const pref=C.normalizeReminders(m.reminders,m.role);
 const options=(value,required)=>'<option value="">'+(required?'Selecciona un horario':'Sin horario adicional')+'</option>'+C.REMINDER_TIMES.map(time=>'<option value="'+time+'" '+(value===time?'selected':'')+'>'+time+'</option>').join('');
 return '<div class="field"><label class="check"><input type="checkbox" name="enabled" '+(pref.enabled?'checked':'')+'> Activar recordatorios automáticos</label></div><div class="form-grid">'+Array.from({length:4},(_,i)=>'<div class="field"><label>Horario '+(i+1)+'</label><select name="time'+i+'" '+(i===0?'required':'')+'>'+options(pref.times[i],i===0)+'</select></div>').join('')+'</div><div class="field"><label>Tipos de recordatorio</label><label class="check"><input type="checkbox" name="due" '+(pref.due?'checked':'')+'> Actividades con vencimiento hoy</label><label class="check"><input type="checkbox" name="overdue" '+(pref.overdue?'checked':'')+'> Actividades pendientes de días anteriores</label><label class="check"><input type="checkbox" name="upcoming" '+(pref.upcoming?'checked':'')+'> Actividades próximas a vencer</label>'+(m.role==='admin'?'<label class="check"><input type="checkbox" name="review" '+(pref.review?'checked':'')+'> Actividades pendientes de revisión</label>':'')+'</div><div class="field"><label>Anticipación (días laborales)</label><input type="number" name="leadDays" min="1" max="7" required value="'+pref.leadDays+'"></div><p class="note">Los avisos se agrupan por horario en hora de Colombia. No se generan los domingos ni festivos. Las actividades ya completadas no vuelven a recordarse.</p>';
}
function memberDialog(id){
 if(!admin())return;const existing=id?model.members.find(m=>m.id===id):null;
 if(id&&!existing)return;
 const m=existing||{name:'',email:'',role:'worker',active:true,reminders:C.defaultReminders('worker')};
 showDialog(existing?'Editar colaborador':'Nuevo colaborador','<form id="memberForm"><div class="form-grid"><div class="field"><label>Nombre completo</label><input name="name" value="'+esc(m.name)+'" maxlength="100" required autocomplete="off"></div><div class="field"><label>Correo de acceso</label><input name="email" type="email" value="'+esc(m.email||'')+'" maxlength="254" '+(existing?(mode==='cloud'||m.email?'readonly':''):'required')+' autocomplete="off"></div></div><div class="field"><label>Permiso de acceso</label><input value="'+(m.role==='admin'?'Administrador: supervisa todo':'Colaborador: solo sus actividades')+'" readonly></div><h3 class="form-subtitle">Recordatorios individuales</h3>'+reminderFields(m)+(existing?'':'<p class="note">'+(mode==='cloud'?'Al guardar, se creará una cuenta única y se solicitará el correo para que la persona defina su propia contraseña.':'Modo demo: se simulará una nueva cuenta. No se enviará ningún correo.')+'</p>')+'<div class="dialog-footer"><button class="button" type="button" data-action="close-dialog">Cancelar</button><button class="button primary" type="submit">Guardar colaborador</button></div></form>');
 $('#memberForm').onsubmit=async e=>{
  e.preventDefault();if(busy)return;busy=true;const btn=e.target.querySelector('[type=submit]');btn.disabled=true;
  const f=new FormData(e.target),raw={name:f.get('name'),email:f.get('email'),reminders:{enabled:f.has('enabled'),times:[0,1,2,3].map(i=>f.get('time'+i)).filter(Boolean),due:f.has('due'),overdue:f.has('overdue'),upcoming:f.has('upcoming'),review:f.has('review'),leadDays:Number(f.get('leadDays'))}};
  try{
   let message='Colaborador guardado.';
   if(mode==='demo'){
    const value=C.validateMember(raw,existing||null);
    if(value.email&&model.members.some(x=>x.id!==id&&x.email?.toLowerCase()===value.email))throw Error('Ya existe un colaborador con ese correo.');
    if(existing){model.members=model.members.map(x=>x.id===id?{...x,...value}:x);if(actor.id===id)actor=model.members.find(x=>x.id===id)}
    else model.members.push({...value,id:crypto.randomUUID()});
    demoSync();
   }else{
    const result=await backend.call('saveMember',{id:id||null,raw});
    if(result.created&&result.member.email){
     try{await backend.reset(result.member.email);message='Cuenta creada. Se solicitó el correo de acceso.'}
     catch{message='Cuenta creada. El correo no pudo enviarse; usa Enviar acceso.'}
    }await refresh();
   }
   dlg.close();render();toast(message);
  }catch(err){toast(err.message||'No fue posible guardar el colaborador.',true)}finally{busy=false;btn.disabled=false}
 };
}
async function inviteMember(id){
 if(!admin()||mode!=='cloud')return;const m=model.members.find(x=>x.id===id&&x.active);if(!m?.email){toast('Guarda primero el correo del colaborador.',true);return;}
 try{await backend.reset(m.email);toast('Se solicitó el correo para configurar la contraseña.')}catch(err){toast('No se pudo solicitar el correo de acceso.',true)}
}
function memberActiveDialog(id){
 const m=model.members.find(x=>x.id===id&&x.role==='worker');if(!admin()||!m)return;
 const b=memberBlockers(id),deactivate=m.active;
 if(deactivate&&(b.bases||b.pending)){
  showDialog('Reasigna sus responsabilidades','<p>'+esc(m.name)+' todavía tiene <strong>'+b.bases+' tareas base activas y '+b.pending+' actividades pendientes</strong>. Para desactivarlo sin olvidar obligaciones, reasígnalas a otro colaborador.</p>','<button class="button" data-action="close-dialog">Cerrar</button>'+(workers().some(w=>w.id!==m.id)?'<button class="button primary" data-action="transfer-member" data-id="'+esc(m.id)+'">Reasignar</button>':''));
  return;
 }
 showDialog(deactivate?'Desactivar cuenta':'Reactivar cuenta','<p>'+esc(m.name)+(deactivate?' perderá el acceso y dejará de recibir recordatorios. Su historial de tareas, ejecución y revisión se conserva.':' recuperará el acceso a su cuenta y podrá recibir los avisos configurados.')+'</p><form id="activeForm"><div class="dialog-footer"><button type="button" class="button" data-action="close-dialog">Cancelar</button><button type="submit" class="button '+(deactivate?'danger':'primary')+'">'+(deactivate?'Desactivar':'Reactivar')+'</button></div></form>');
 $('#activeForm').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const btn=e.target.querySelector('[type=submit]');btn.disabled=true;try{
  const latest=memberBlockers(id);if(deactivate&&(latest.bases||latest.pending))throw Error('Reasigna sus actividades primero.');
  if(mode==='demo'){model.members=model.members.map(x=>x.id===id?{...x,active:!deactivate}:x);saveDemo()}else{await backend.call('setMemberActive',{id,active:!deactivate});await refresh()}
  dlg.close();render();toast(deactivate?'Cuenta desactivada.':'Cuenta reactivada.');
 }catch(err){toast(err.message,true)}finally{busy=false;btn.disabled=false}};
}
function destinationOptions(fromId){return workers().filter(m=>m.id!==fromId).map(m=>'<option value="'+esc(m.id)+'">'+esc(m.name)+'</option>').join('')}
function transferDialog(id){
 if(!admin())return;const from=model.members.find(x=>x.id===id&&x.role==='worker');if(!from)return;
 const options=destinationOptions(id),b=memberBlockers(id);
 showDialog('Reasignar responsabilidades','<p>Trasladar las <strong>'+b.bases+' tareas base activas</strong> y <strong>'+b.pending+' actividades pendientes</strong> de '+esc(from.name)+'. Los vencimientos, las fechas originales y las ejecuciones históricas no cambian.</p>'+(options?'<form id="transferForm"><div class="field"><label>Nuevo responsable</label><select name="target" required><option value="">Seleccionar colaborador</option>'+options+'</select></div><div class="dialog-footer"><button type="button" class="button" data-action="close-dialog">Cancelar</button><button type="submit" class="button primary">Confirmar reasignación</button></div></form>':'<p class="note">Primero crea otro colaborador activo.</p>'));
 if(!options)return;
 $('#transferForm').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const btn=e.target.querySelector('[type=submit]');btn.disabled=true;
  try{
   const toId=new FormData(e.target).get('target'),target=workers().find(m=>m.id===toId);
   if(!target)throw Error('Selecciona un destino válido.');let result;
   if(mode==='demo'){
    const changes=C.planTransfer(from,target,actor,model.templates,model.tasks,Date.now()),bases=new Map(changes.bases.map(t=>[t.id,t])),pending=new Map(changes.pending.map(t=>[t.id,t]));
    model.templates=model.templates.map(t=>bases.get(t.id)||t);model.tasks=model.tasks.map(t=>pending.get(t.id)||t);demoSync();result={bases:bases.size,pending:pending.size};
   }else{result=await backend.call('transferAssignments',{fromId:id,toId});await refresh()}
   dlg.close();render();toast(result.bases+' tareas base y '+result.pending+' pendientes reasignadas.');
  }catch(err){toast(err.message,true)}finally{busy=false;btn.disabled=false}
 };
}
function reassignDialog(t){
 if(!admin()||!C.openTask(t))return;const options=destinationOptions(t.assigneeId);
 showDialog('Reasignar actividad','<p>'+esc(t.title)+'</p><p class="note">Solo se cambia el responsable de esta ocurrencia. Se conservan la fecha de vencimiento y el retraso acumulado.</p>'+(options?'<form id="reassignForm"><div class="field"><label>Nuevo responsable</label><select name="target" required><option value="">Seleccionar colaborador</option>'+options+'</select></div><div class="dialog-footer"><button type="button" class="button" data-action="close-dialog">Cancelar</button><button type="submit" class="button primary">Reasignar actividad</button></div></form>':'<p>No hay otro colaborador activo.</p>'));
 if(!options)return;
 $('#reassignForm').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const btn=e.target.querySelector('[type=submit]');btn.disabled=true;
  try{const toId=new FormData(e.target).get('target'),target=workers().find(m=>m.id===toId);
   if(mode==='demo'){model.tasks=model.tasks.map(x=>x.id===t.id?C.reassignTask(x,target,actor,Date.now()):x);saveDemo()}
   else{await backend.call('reassignActivity',{id:t.id,toId});await refresh()}
   dlg.close();render();toast('Responsable actualizado.');
  }catch(err){toast(err.message,true)}finally{busy=false;btn.disabled=false}
 };
}
function webEnabled(){try{return JSON.parse(localStorage.getItem(WEB_KEY)||'null')?.uid===actor?.id}catch{return false}}
function deviceEnabled(){return mode==='cloud'&&(backend.nativeAvailable()?backend.localEnabled(actor.id):webEnabled())}
function showWebReminder(){
 if(mode!=='cloud'||backend.nativeAvailable()||!webEnabled()||typeof Notification==='undefined'||Notification.permission!=='granted')return;
 const key='tc-last-web-reminder-'+actor.id,r=myReminders().find(x=>!x.readAt);
 if(r&&localStorage.getItem(key)!==r.id){try{new Notification('TaskControl Pro',{body:'Consulta tus actividades pendientes.'});localStorage.setItem(key,r.id)}catch{}}
}
async function enablePush(){
 if(mode!=='cloud')return;if(busy)return;busy=true;
 try{if(backend.nativeAvailable())await backend.enableLocal(actor,model.tasks,extra());else{if(typeof Notification==='undefined')throw Error('Este navegador no admite notificaciones; usa la bandeja.');if(await Notification.requestPermission()!=='granted')throw Error('Permiso no concedido.');localStorage.setItem(WEB_KEY,JSON.stringify({uid:actor.id}));showWebReminder()}render();toast('Avisos activados.')}catch(e){toast(e.message,true)}finally{busy=false}
}
async function disablePush(visible=true){
 if(mode!=='cloud')return;
 try{if(backend.nativeAvailable())await backend.disableLocal();else localStorage.removeItem(WEB_KEY);if(visible){render();toast('Avisos desactivados.')}}catch(e){if(visible)toast(e.message,true)}
}
function remindersView(){
 const pref=C.normalizeReminders(actor.reminders,actor.role),list=[...myReminders()].sort((a,b)=>b.scheduledAt-a.scheduledAt),pushOn=deviceEnabled();
 let types=[['Vencen hoy','due'],['Pendientes de días anteriores','overdue'],['Próximas a vencer','upcoming'],['Por revisar','review']];
 const content=list.length?list.map(r=>'<article class="reminder-row '+(!r.readAt?'unread':'')+'"><div class="reminder-icon">'+(!r.readAt?'●':'✓')+'</div><div class="reminder-body"><strong>'+C.displayDate(r.day)+' · '+esc(r.time)+'</strong><div class="task-meta">'+r.total+' actividades en el resumen'+(r.createdAt>r.scheduledAt+15*60000?' · generado después del horario':'')+'</div><div class="reminder-chips">'+types.filter(([l,k])=>r.counts[k]>0).map(([l,k])=>'<span class="pill '+(k==='overdue'?'red':k==='due'?'amber':k==='review'?'blue':'gray')+'">'+r.counts[k]+' '+esc(l.toLowerCase())+'</span>').join('')+'</div></div><div class="member-actions"><button class="button small" data-nav="tasks">Ver actividades</button>'+(!r.readAt?'<button class="button small primary" data-action="read-reminder" data-id="'+esc(r.id)+'">Marcar leído</button>':'<span class="muted">Leído</span>')+'</div></article>').join(''):'<div class="empty"><strong>No hay recordatorios aún</strong><p>Se generarán en los horarios configurados si tienes actividades que requieren atención.</p></div>';
 return '<div class="stats member-stats">'+stat('Sin leer',unread(),'Resúmenes de esta cuenta')+stat('Horarios',pref.enabled?pref.times.length:0,pref.enabled?pref.times.join(' · '):'Avisos desactivados')+stat('Anticipación',pref.leadDays+' d','Días laborales')+'</div>'+
 panel('Bandeja de recordatorios','Últimos 60 resúmenes de tu cuenta. Cada franja se registra una sola vez.',content)+
 panel('Configuración de tus avisos','Horario de Colombia · lunes a sábado, excluyendo festivos.','<div class="panel-content"><div class="member-reminder-summary"><div><strong>'+(pref.enabled?'Recordatorios activos':'Recordatorios desactivados')+'</strong><p class="muted">'+(pref.enabled?esc(types.filter(([l,k])=>pref[k]).map(([l])=>l).join(' · ')):'El administrador puede volver a habilitarlos.')+'</p></div>'+(admin()?'<button class="button" data-action="edit-member" data-id="'+esc(actor.id)+'">Configurar</button>':'')+'</div><div class="push-setting"><div><strong>Notificaciones del dispositivo</strong><p class="muted">'+esc(mode==='demo'?'Demostración: muestra resúmenes en esta bandeja. Los avisos locales requieren instalar la aplicación móvil.':backend.nativeAvailable()?(pushOn?'Los avisos locales están programados según la última sincronización.':'Permite notificaciones locales, incluso con la aplicación cerrada.'):(pushOn?'Avisos del navegador activos mientras la aplicación esté abierta.':'Los avisos web requieren que la aplicación esté abierta. Para recibirlos con la aplicación cerrada, usa Android o iOS.'))+'</p></div>'+(mode==='cloud'?'<button class="button '+(pushOn?'':'primary')+'" data-action="'+(pushOn?'disable-push':'enable-push')+'">'+(pushOn?'Desactivar':'Activar avisos')+'</button>':'')+'</div></div>');
}
async function readReminder(id){
 if(busy)return;busy=true;try{
  if(mode==='demo'){model.inbox=model.inbox.map(r=>r.id===id&&r.memberId===actor.id?{...r,readAt:r.readAt||Date.now()}:r);saveDemo()}
  else{await backend.call('markReminderRead',{id});await refresh()}
  render();
 }catch(e){toast(e.message||'No se pudo marcar como leído.',true)}finally{busy=false}
}
function importSeedDialog(){
 if(!admin()||mode!=='cloud')return;
 showDialog('Importar tareas iniciales','<p>Selecciona el archivo privado de actividades iniciales que viene en el ZIP. Los identificadores se conservan para evitar duplicados al reintentar.</p><form id="seedForm"><div class="field"><label>Archivo JSON</label><input type="file" name="seed" accept=".json,application/json" required></div><div class="field"><label>Responsable</label><select name="assigneeId" required><option value="">Selecciona un colaborador</option>'+workers().map(w=>'<option value="'+esc(w.id)+'">'+esc(w.name)+'</option>').join('')+'</select></div><div class="dialog-footer"><button type="submit" class="button primary">Importar</button></div></form>');
 $('#seedForm').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const btn=e.target.querySelector('[type=submit]');btn.disabled=true;try{const f=new FormData(e.target),raw=JSON.parse(await f.get('seed').text());const r=await backend.call('importSeed',{raw,assigneeId:f.get('assigneeId')});await refresh();dlg.close();render();toast(r.count+' nuevas tareas base importadas.')}catch(err){toast(err.message||'No se pudo importar.',true)}finally{busy=false;btn.disabled=false}}
}
