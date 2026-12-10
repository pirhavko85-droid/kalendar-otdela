const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const copy=x=>JSON.parse(JSON.stringify(x));
function setup(saved={}){
 const posts=[],created=[],elements=new Map(),windowListeners={},documentListeners={},timeouts=[],intervals=[],messages=[],storage=new Map(Object.entries(saved));
 function element(id=''){
  if(id&&elements.has(id))return elements.get(id);
  const e={id,submit(){posts.push({action:this.action,method:this.method,target:this.target,payload:JSON.parse(this.children.find(x=>x.name==='payload').value)})},dataset:{},focus(){},scrollIntoView(){},reset(){for(const key of ['cardTitle','cardDate','cardEndDate','cardTime','cardNote'])element(key).value=''},value:id==='editKind'?'events':id==='departmentEditor'?'P':'',disabled:false,hidden:false,style:{},children:[],classList:{add(){},remove(){},contains(){return false}},append(...items){this.children.push(...items)},insertBefore(){},before(){},after(){},replaceChildren(){},querySelector(){return element()},remove(){const body=elements.get('body');if(body)body.children=body.children.filter(x=>x!==this)},addEventListener(){},querySelectorAll(){return id==='cardForm'?['cardTitle','cardDate','cardEndDate','cardTime','cardNote','cardAuthor','cardSubmit'].map(element):[]},click(){if(!this.disabled)this.onclick?.()},setAttribute(){}};
  created.push(e);if(id)elements.set(id,e);return e;
 }
 const remote={people:[{id:'P',short:'Роман П.'}],events:[{id:'E',personId:'P',type:'До правки',start:'2026-11-09',end:'2026-11-09',status:'План',basis:'15:00',comment:'',linkedEvent:'G'}],tasks:[],birthdays:[]};
 let fail=false,fetches=0,uuid=0,hold=null;
 storage.set('key','shared-key');storage.set('departmentEditorV1','P');
 const c={MeetingActions:require('../meeting-actions.js'),LeaveAccounting:require('../leave-accounting.js'),db:storage.get('db')?JSON.parse(storage.get('db')):copy(remote),KEY:'db',SYNC_KEY:'key',document:{hidden:false,createTextNode:t=>({textContent:t}),createElement:()=>element(),getElementById:element,querySelector:()=>element(),addEventListener:(k,f)=>documentListeners[k]=f},navigator:{onLine:true},
  localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},crypto:{randomUUID:()=>`${String(++uuid).padStart(8,'0')}-1111-1111-1111-111111111111`},
  setTimeout:(fn,ms)=>{const t={fn,ms,cancelled:false};timeouts.push(t);return t},clearTimeout:t=>{if(t)t.cancelled=true},setInterval:f=>{intervals.push(f);return intervals.length},clearInterval(){},Date,console,groupedMeetingEvents:()=>[],isMeetingEvent:()=>true,EventDraft:{moscowToday:()=> '2026-11-09'},
  CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail}},alert(){},esc:String,fmt:String,todayISO:()=> '2026-11-09',uid:()=> 'new',person:id=>c.db.people.find(p=>p.id===id),renderAll(){},save(){storage.set('db',JSON.stringify(c.db))},
  syncEncrypted:async options=>{fetches++;if(hold)await hold;if(fail)return false;options.apply(copy(remote),copy(remote));return true},
 };
 c.window={departmentNativeMeetings:!!saved.__nativeMeetings,addEventListener:(k,f)=>windowListeners[k]=f,dispatchEvent:e=>windowListeners[e.type]?.(e)};
 c.document.body=element('body');vm.createContext(c);vm.runInContext(fs.readFileSync('collaboration.js','utf8'),c);
 const peer={postMessage:data=>messages.push(copy(data))};
 function receive(type,extra={}){const frame=elements.get('last-frame');const src=frame?.src||findFrame();const channel=new URL(src).searchParams.get('channel');windowListeners.message({origin:'https://unit-script.googleusercontent.com',source:peer,data:{type,channel,...extra}})}
 function findFrame(){// The bridge is appended to body by connect().
  return c.document.body.children.find(e=>e.src)?.src;
 }
 return{c,remote,storage,elements,created,posts,messages,windowListeners,intervals,timeouts,receive,fetches:()=>fetches,fail:v=>fail=v,hold:v=>hold=v,store:()=>JSON.parse(storage.get('departmentChangesV1'))};
}
async function flush(s){const queue=s.timeouts.splice(0);for(const timer of queue){if(timer.ms>1000){s.timeouts.push(timer);continue}if(!timer.cancelled)await timer.fn()}}
function acknowledge(s){s.receive('department-ready');s.receive('department-capabilities-result',{result:{version:2}});const sent=s.messages.findLast(m=>m.type==='department-changes');assert.ok(sent);s.receive('department-changes-result',{requestId:sent.requestId,result:{ok:true}});return sent}

test('deletion has an in-card confirmation and cancel, with no blocking browser dialog',()=>{
 const s=setup();s.c.groupedMeetingEvents=rows=>rows;s.c.eventTime=e=>e.basis;s.c.meetingRowsForRemoval=()=>s.c.db.events;s.c.confirm=()=>{throw Error('Blocking dialog is forbidden')};
 vm.runInContext(fs.readFileSync('event-card.js','utf8'),s.c);s.c.window.openEventCard();s.elements.get('cardDeleteAuthor').value='P';
 const button=s.created.findLast(e=>e.textContent==='Удалить');assert.ok(button);
 button.click();assert.equal(button.textContent,'Подтвердить удаление');assert.equal(s.posts.length,0);
 s.created.findLast(e=>e.textContent==='Отмена').click();assert.equal(button.textContent,'Удалить');assert.equal(s.posts.length,0);
 button.click();button.click();assert.equal(s.posts.length,1);assert.equal(s.posts[0].payload.action,'cancel');assert.equal(s.posts[0].payload.operations[0].after.status,'Отменена');
});
test('local edits send automatically, old snapshots cannot undo confirmed edits, and polling continues',async()=>{
 const s=setup();s.c.db.events[0].type='После правки';s.c.save();await flush(s);
 const sent=acknowledge(s);assert.equal(sent.operations.length,1);await flush(s);
 assert.equal(s.c.db.events[0].type,'После правки');assert.equal(s.store().operations.length,0);assert.equal(s.store().awaitingPublished.length,1);
 const before=s.messages.length;for(let i=0;i<40;i++)await s.intervals[0]();assert.equal(s.messages.length,before);assert.equal(s.c.db.events[0].type,'После правки');
 s.remote.events[0].type='После правки';await s.intervals[0]();assert.equal(s.store().awaitingPublished.length,0);assert.match(s.elements.get('changeStatus').textContent,/опубликованы/);
});
test('pending publication survives reload and receives updates without navigating to import/export',async()=>{
 const op={collection:'events',id:'E',before:{},after:{personId:'P',type:'Новое',start:'2026-11-09',end:'2026-11-09',days:'',status:'План',basis:'15:00',comment:'',linkedEvent:'G'}};
 const local={people:[{id:'P',short:'Роман П.'}],events:[{id:'E',...op.after,modifiedAt:'2026-11-09T01:00:00Z'}],tasks:[],birthdays:[]};
 const c2=setup({db:JSON.stringify(local),departmentChangesV1:JSON.stringify({operations:[],requestId:null,awaitingPublished:[op]})});
 await flush(c2);assert.equal(c2.c.db.events[0].type,'Новое');assert.equal(c2.store().awaitingPublished.length,1);
 c2.remote.events[0].type='Новое';await c2.intervals[0]();assert.equal(c2.store().awaitingPublished.length,0);assert.equal(c2.c.db.events[0].type,'Новое');
});
test('append receipts use the actual published snapshot, survive reload, and retry failed fetches',async()=>{
 const s=setup();s.c.db.events.push({id:'new-local'});s.c.window.watchDepartmentEvent(['new-local']);await flush(s);
 assert.equal(s.store().receipts.length,1);s.fail(true);await s.intervals[0]();assert.equal(s.store().receipts.length,1);
 s.fail(false);s.remote.events.push({id:'new-local'});await s.intervals[0]();assert.equal(s.store().receipts.length,0);
});
test('an unanswered write is checked automatically instead of being blindly resubmitted',async()=>{
 const s=setup({departmentChangesV1:JSON.stringify({operations:[{collection:'events',id:'E',after:{type:'Новое'}}],requestId:'aaaaaaaa-1111-1111-1111-111111111111'})});
 await s.intervals[0]();s.receive('department-ready');assert.equal(s.messages.at(-1).type,'department-change-status');assert.equal(s.messages.some(m=>m.type==='department-changes'),false);
});
test('concurrent refreshes are serialized and never disable edit tracking during fetch',async()=>{
 const s=setup();let resolve;s.hold(new Promise(r=>resolve=r));const first=s.c.syncEncrypted(),second=await s.c.syncEncrypted();assert.equal(second,false);assert.equal(s.fetches(),1);
 s.c.db.events[0].type='Concurrent edit';s.c.save();assert.equal(s.c.db.events[0].type,'До правки');resolve();await first;assert.equal(s.store().operations.length,0);
 s.c.db.events[0].type='Tracked';s.c.save();assert.equal(s.store().operations.length,1);
});

test('lost acknowledgement reconnects and checks the same request without a second write',async()=>{
 const s=setup();s.c.db.events[0].type='Новое';s.c.save();await flush(s);s.receive('department-ready');s.receive('department-capabilities-result',{result:{version:2}});
 const request=s.messages.find(m=>m.type==='department-changes').requestId;const timer=s.timeouts.find(t=>t.ms===45000&&!t.cancelled);timer.fn();
 await s.intervals[0]();s.receive('department-ready');assert.equal(s.messages.at(-1).type,'department-change-status');assert.equal(s.messages.at(-1).requestId,request);assert.equal(s.messages.filter(m=>m.type==='department-changes').length,1);
});
test('definitive conflict stops automatic resubmission while preserving local edits',async()=>{
 const s=setup();s.c.db.events[0].type='Новое';s.c.save();await flush(s);s.receive('department-ready');s.receive('department-capabilities-result',{result:{version:2}});
 const request=s.messages.find(m=>m.type==='department-changes').requestId;s.receive('department-changes-result',{requestId:request,result:{ok:false,phase:'rejected',message:'Конфликт'}});
 const n=s.messages.length;await s.intervals[0]();assert.equal(s.messages.length,n);assert.equal(s.store().operations.length,1);assert.equal(s.store().autoPaused,true);
});
test('reload archives old request; native retry posts same ID without disabling form',()=>{
 const requestId='aaaaaaaa-1111-1111-1111-111111111111',event={title:'Старая заявка',date:'2026-11-18',time:'09:00',people:[],author:'P'};
 const s=setup({departmentPendingEventV1:JSON.stringify({event,requestId})});vm.runInContext(fs.readFileSync('event-card.js','utf8'),s.c);
 assert.equal(s.posts.length,0);assert.equal(s.storage.has('departmentPendingEventV1'),false);assert.equal(JSON.parse(s.storage.get('departmentUnconfirmedEventsV1'))[0].requestId,requestId);
 s.c.window.openEventCard();assert.equal(s.elements.get('cardTitle').value,'');assert.equal(s.elements.get('cardSubmit').disabled,false);
 s.windowListeners['department-sync-state']({detail:{active:true,message:'Автоматический обмен включён'}});assert.notEqual(s.elements.get('cardStatus').textContent,'Автоматический обмен включён');
 s.created.findLast(e=>e.textContent==='Отправить через страницу подтверждения').click();assert.equal(s.posts.length,1);assert.equal(s.posts[0].method,'post');assert.equal(s.posts[0].target,'_self');assert.equal(s.posts[0].payload.requestId,requestId);assert.equal(s.posts[0].payload.event.title,event.title);assert.equal(s.elements.get('cardTitle').disabled,false);assert.equal(s.elements.get('cardSubmit').disabled,false);
});

test('an already applied cancellation resolves from the published snapshot without resending',async()=>{
 const s=setup();s.c.db.events[0].status='Отменена';s.c.save();await flush(s);s.receive('department-ready');s.receive('department-capabilities-result',{result:{version:2}});
 const sent=s.messages.find(m=>m.type==='department-changes');s.receive('department-changes-result',{requestId:sent.requestId,result:{ok:false,phase:'rejected',message:'Конфликт'}});
 s.remote.events[0].status='Отменена';s.remote.events[0].comment='Более позднее уточнение другого автора';
 const n=s.messages.length;await s.c.window.retryDepartmentSync();await new Promise(r=>setImmediate(r));
 assert.equal(s.store().operations.length,0);assert.equal(s.store().autoPaused,false);assert.equal(s.messages.length,n);assert.equal(s.c.db.events[0].comment,s.remote.events[0].comment);assert.match(s.elements.get('changeStatus').textContent,/уже сохранены/);
});

test('a true conflict refreshes without overwriting local edits or resending the rejected write',async()=>{
 const s=setup();s.c.db.events[0].basis='17:00';s.c.save();await flush(s);s.receive('department-ready');s.receive('department-capabilities-result',{result:{version:2}});
 const sent=s.messages.find(m=>m.type==='department-changes');s.receive('department-changes-result',{requestId:sent.requestId,result:{ok:false,phase:'rejected',message:'Конфликт'}});
 s.remote.events[0].basis='18:00';const n=s.messages.length;await s.c.syncEncrypted();
 assert.equal(s.c.db.events[0].basis,'17:00');assert.equal(s.store().operations.length,1);assert.equal(s.messages.length,n);
 s.c.confirm=()=>false;await s.c.window.acceptDepartmentVersion();assert.equal(s.store().operations.length,1);
 s.c.confirm=()=>true;await s.c.window.acceptDepartmentVersion();assert.equal(s.store().operations.length,0);assert.equal(s.c.db.events[0].basis,'18:00');
 const backup=JSON.parse(s.storage.get('departmentConflictBackupV1'));assert.equal(backup.db.events[0].basis,'17:00');assert.equal(backup.changes.operations.length,1);assert.equal(s.messages.length,n);
});

test('paused conflict reconciliation survives reload and does not infer success from stale data',async()=>{
 const first=setup();first.c.db.events[0].status='Отменена';first.c.save();const state=first.store();state.autoPaused=true;
 const s=setup({db:JSON.stringify(first.c.db),departmentChangesV1:JSON.stringify(state)});await flush(s);
 assert.equal(s.store().operations.length,1);assert.equal(s.c.db.events[0].status,'Отменена');assert.equal(s.messages.length,0);
 s.remote.events[0].status='Отменена';await s.c.syncEncrypted();assert.equal(s.store().operations.length,0);assert.equal(s.messages.length,0);
});

test('unconfirmed native submission survives reload and only full published roster clears it',()=>{
 const saved={event:{title:'Заявка',date:'2026-11-18',time:'09:00',people:[{id:'P'},{id:'Q'}],author:'P'},requestId:'aaaaaaaa-1111-4111-8111-111111111111'};
 const s=setup({departmentPendingEventV1:JSON.stringify(saved)});vm.runInContext(fs.readFileSync('event-card.js','utf8'),s.c);s.c.window.openEventCard();s.created.findLast(e=>e.textContent==='Отправить через страницу подтверждения').click();
 assert.equal(s.storage.has('departmentPendingEventV1'),false);assert.equal(JSON.parse(s.storage.get('departmentUnconfirmedEventsV1')).length,1);assert.equal(s.elements.get('cardSubmit').disabled,false);
 s.c.window.openEventCard();assert.equal(s.elements.get('cardTitle').value,'');assert.equal(s.elements.get('cardTitle').disabled,false);
 const row={type:'Заявка',start:'2026-11-18',end:'2026-11-18',basis:'09:00',personId:'P'};s.windowListeners['department-published-snapshot']({detail:{events:[row]}});assert.equal(JSON.parse(s.storage.get('departmentUnconfirmedEventsV1')).length,1);
 s.windowListeners['department-published-snapshot']({detail:{events:[row,{...row,personId:'Q'}]}});assert.equal(JSON.parse(s.storage.get('departmentUnconfirmedEventsV1')).length,0);
});
test('native form preserves a draft before network and keeps new cards usable after pageshow',()=>{
 const s=setup();vm.runInContext(fs.readFileSync('event-card.js','utf8'),s.c);s.c.window.openEventCard();
 for(const [key,value] of Object.entries({cardTitle:'Новая',cardDate:'2026-11-18',cardTime:'10:00',cardAuthor:'P'}))s.c.document.getElementById(key).value=value;
 s.elements.get('cardForm').onsubmit({preventDefault(){}});assert.equal(s.posts.length,1);assert.equal(JSON.parse(s.storage.get('departmentUnconfirmedEventsV1'))[0].requestId,s.posts[0].payload.requestId);
 s.elements.get('cardTitle').disabled=true;s.windowListeners.pageshow();assert.equal(s.elements.get('cardTitle').disabled,false);s.c.window.openEventCard();assert.equal(s.elements.get('cardTitle').value,'');assert.equal(s.elements.get('cardSubmit').disabled,false);
});

test('legacy unknown meeting queue no longer blocks native delete or fresh reads',async()=>{
 const row={id:'E',personId:'P',type:'Тест7',start:'2026-11-09',end:'2026-11-09',days:1,status:'План',basis:'15:00',comment:'Мероприятие: Тест7',linkedEvent:'G'},M=require('../meeting-actions.js');
 const old={operations:M.cancel([row],'P'),requestId:'aaaaaaaa-1111-4111-8111-111111111111',autoPaused:true};const s=setup({__nativeMeetings:true,departmentChangesV1:JSON.stringify(old)});
 assert.equal(s.store().operations.length,0);assert.equal(s.store().requestId,null);assert.ok(s.storage.get('departmentLegacyMeetingBackupV2'));
 assert.equal(await s.c.syncEncrypted(),true);vm.runInContext(fs.readFileSync('event-card.js','utf8'),s.c);s.c.meetingRowsForRemoval=()=>[row];assert.equal(s.c.window.removeDepartmentMeeting('E','P',()=>{}),true);assert.equal(s.posts[0].payload.action,'cancel');assert.equal(s.posts[0].payload.operations[0].after.status,'Отменена');assert.equal(s.c.db.events[0].status,'План');assert.equal(s.store().operations.length,0);
});

test('receipt shows confirmed waiting status and never offers a second write',()=>{
 const requestId='aaaaaaaa-1111-4111-8111-111111111111',request={event:{title:'Проверка доставки',date:'2026-11-30',time:'09:00',people:[{id:'P'}]},requestId};
 const s=setup({departmentUnconfirmedEventsV1:JSON.stringify([request])});s.c.window.location={hash:'#savedRequest='+requestId+'&publication=queued',pathname:'/',search:''};let removed=false;s.c.window.history={replaceState(){removed=true}};
 vm.runInContext(fs.readFileSync('event-card.js','utf8'),s.c);
 const saved=JSON.parse(s.storage.get('departmentUnconfirmedEventsV1'))[0];assert.ok(saved.confirmedAt);assert.equal(removed,true);assert.match(s.created.find(e=>e.id==='eventSaveNotice').textContent,/Сохранено в Google/);
 s.created.findLast(e=>e.textContent==='Проверить обновление').click();assert.equal(s.posts.length,0);
 s.windowListeners['department-sync-state']({detail:{active:true,message:'Нет локальных изменений'}});assert.match(s.created.find(e=>e.id==='eventSaveNotice').textContent,/Сохранено в Google/);
 s.windowListeners['department-published-snapshot']({detail:{events:[{type:'Проверка доставки',start:'2026-11-30',end:'2026-11-30',basis:'09:00',personId:'P'}]}});assert.equal(JSON.parse(s.storage.get('departmentUnconfirmedEventsV1')).length,0);assert.match(s.created.find(e=>e.id==='eventSaveNotice').textContent,/опубликованы/);
});

test('unconfigured publication is disclosed and malformed receipts do not acknowledge drafts',()=>{
 const M=require('../meeting-actions.js'),request={requestId:'aaaaaaaa-1111-4111-8111-111111111111',event:{title:'x'}};
 assert.equal(M.confirmReceipt([request],'#savedRequest=bad&publication=queued',1)[0].confirmedAt,undefined);
 const s=setup({departmentUnconfirmedEventsV1:JSON.stringify([request])});s.c.window.location={hash:'#savedRequest='+request.requestId+'&publication=failed',pathname:'/',search:''};vm.runInContext(fs.readFileSync('event-card.js','utf8'),s.c);assert.match(s.created.find(e=>e.id==='eventSaveNotice').textContent,/не запустилась/);assert.equal(s.posts.length,0);
});

test('sick card sends inclusive days through confirmed native POST without local-only edits',()=>{
 const s=setup();vm.runInContext(fs.readFileSync('event-card.js','utf8'),s.c);
 for(const [key,value] of Object.entries({sickPerson:'P',sickAuthor:'P',sickStart:'2026-12-08',sickEnd:'2026-12-12',sickKind:'Болен'}))s.c.document.getElementById(key).value=value;
 const before=JSON.stringify(s.c.db);s.elements.get('sickForm').onsubmit({preventDefault(){}});
 assert.equal(s.posts.length,1);const request=s.posts[0].payload;assert.equal(request.action,'edit');assert.equal(request.operations[0].after.days,'5');assert.equal(request.operations[0].after.type,'Болен');assert.equal(request.operations[0].before,null);assert.equal(JSON.stringify(s.c.db),before);
 s.elements.get('sickForm').onsubmit({preventDefault(){}});assert.equal(s.posts[1].payload.requestId,request.requestId);assert.equal(s.posts[1].payload.operations[0].id,request.operations[0].id);
 s.elements.get('sickEnd').value='2026-12-07';s.elements.get('sickForm').onsubmit({preventDefault(){}});assert.equal(s.posts.length,2);assert.match(s.elements.get('sickStatus').textContent,/корректные даты/);
});
