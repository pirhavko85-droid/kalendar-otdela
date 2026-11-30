// Anonymous append-only event writer, explicitly approved by Roman 08.11.2026.
// The selected author is a declared signature, NOT an authenticated identity.
const EVENT_SHEET_ID='1q83XSPLXRd9Fgk20gSs601SX9LZWA1yQvkZQQEQ49KU';
const EVENT_ORIGIN='https://pirhavko85-droid.github.io';
const EVENT_AUTHORS={'roman':'Роман П.','pavel':'Павел Х.','julia':'Юлия Г.','КДВ':'Денис К.','АВВ':'Василий А.','ХПН':'Павел Х.','ПРВ':'Роман П.','САЕ':'Александр С.','ГЮК':'Юлия Г.','СЕВ':'Екатерина С.'};
function text_(value,max){if(typeof value!=='string'||value.trim().length>max)throw new Error('Некорректное текстовое поле.');return value.trim()}
function safe_(s){return /^[=+\-@]/.test(s)?"'"+s:s}
function validateEvent_(input){
 if(!input||typeof input!=='object')throw new Error('Нет карточки мероприятия.');
 const title=text_(input.title,300),date=text_(input.date,10),time=text_(input.time,5),note=text_(input.note||'',2000);
 if(!title||!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date+'T12:00:00Z').toISOString().slice(0,10)!==date||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw new Error('Проверьте название, дату и время.');
 if(date<'2020-01-01'||date>'2100-12-31')throw new Error('Проверьте год мероприятия.');
 if(!Object.prototype.hasOwnProperty.call(EVENT_AUTHORS,input.author))throw new Error('Выберите, кто внёс мероприятие.');
 if(!Array.isArray(input.people)||input.people.length>7)throw new Error('Проверьте участников.');
 const people=[...new Set(input.people.map(p=>text_(p.id,30)))];
 const endDate=text_(input.endDate||date,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(endDate)||new Date(endDate+'T12:00:00Z').toISOString().slice(0,10)!==endDate||endDate<date||endDate>'2100-12-31')throw new Error('Проверьте дату окончания.');
 return {title,date,endDate,time,note,people,author:input.author};
}
function addDepartmentEvent(input,requestId){
 try{
  if(!/^[a-f0-9-]{36}$/i.test(requestId||''))throw new Error('Неверный номер запроса. Обновите страницу.');
  const event=validateEvent_(input),lock=LockService.getScriptLock();
  if(!lock.tryLock(10000))throw new Error('Идёт другая запись. Повторите через несколько секунд.');
  try{
   const book=SpreadsheetApp.openById(EVENT_SHEET_ID),sheet=book.getSheetByName('События');
   const last=sheet.getLastRow();if(last>20000)throw new Error('Достигнут лимит записей. Сообщите Роману.');
   const all=sheet.getRange(1,1,Math.max(1,last),15).getDisplayValues();
   if(all[0][0]!=='ID события'||all[0][3]!=='Тип события'||all[0][14]!=='Связанное событие')throw new Error('Изменилась структура таблицы. Сообщите Роману.');
   const prefix='WEB-'+requestId+'-',old=all.filter(r=>r[0].indexOf(prefix)===0);
   if(old.length){if(old.length!==Math.max(1,event.people.length)||old.some(r=>!r[3]||!r[4]||!r[8]))throw new Error('Обнаружена незавершённая прежняя запись. Сообщите Роману; мероприятие ещё не сохранено.');return {ok:true,duplicate:true,ids:old.map(r=>r[0]),publication:requestPublication_(requestId)};}
   const displayDate=event.date.split('-').reverse().join('.');
   const existing=all.filter(r=>r[3].trim().toLowerCase()===event.title.toLowerCase()&&r[4]===displayDate&&(r[5]||r[4])===event.endDate.split('-').reverse().join('.')&&r[8]===event.time&&r[7]!=='Отменена');
   const expectedPeople=event.people.length?event.people:[''];
   for(const group of new Set(existing.map(r=>r[14]||r[0]))){
    const sameGroup=existing.filter(r=>(r[14]||r[0])===group);
    if(sameGroup.length===expectedPeople.length&&sameGroup.every(r=>expectedPeople.includes(r[1])))return {ok:true,duplicate:true,ids:sameGroup.map(r=>r[0]),publication:requestPublication_(requestId)};
   }
   const roster=book.getSheetByName('Сотрудники').getDataRange().getDisplayValues();
   const names={};roster.slice(1).filter(r=>r[0]).forEach(r=>{names[r[0]]=r[2]||r[1]});
   if(event.people.some(id=>!Object.prototype.hasOwnProperty.call(names,id)))throw new Error('Состав сотрудников изменился. Обновите дашборд.');
   const properties=PropertiesService.getScriptProperties(),today=Utilities.formatDate(new Date(),'Europe/Moscow','yyyy-MM-dd');
   const quota=JSON.parse(properties.getProperty('APPEND_QUOTA')||'{}');
   if(quota.day===today&&quota.count>=200)throw new Error('Дневной лимит добавлений достигнут. Сообщите Роману.');
   const people=event.people.length?event.people:[''];
   const author=EVENT_AUTHORS[event.author],comment='Мероприятие: '+event.title+'. Начало в '+event.time+' по Москве.'+(event.note?' '+event.note:'');
   const group='WEB-GRP-'+requestId,entered=Utilities.formatDate(new Date(),'Europe/Moscow','dd.MM.yyyy');
   const rows=people.map((id,i)=>[prefix+i,id,names[id]||'',safe_(event.title),displayDate,event.endDate.split('-').reverse().join('.'),Math.round((Date.parse(event.endDate)-Date.parse(event.date))/86400000)+1,'План',event.time,safe_(comment),'Указал автор: '+author,entered,'Карточка дашборда; автор выбран без проверки аккаунта','Совещание / мероприятие',group]);
   const target=sheet.getRange(last+1,1,rows.length,15),before=target.getDisplayValues();
   if(before.some(r=>r.some(v=>v!=='')))throw new Error('Целевые строки уже заняты. Повторите попытку.');
   properties.setProperty('LAST_EVENT_REQUEST',JSON.stringify({requestId:requestId,event:event,createdAt:new Date().toISOString()}));
   properties.setProperty('LAST_APPEND_BACKUP',JSON.stringify({requestId:requestId,createdAt:new Date().toISOString(),range:'События!A'+(last+1)+':O'+(last+rows.length),before:before}));
   // Only these new meeting titles are free text. Existing category validation stays intact.
   const typeRange=sheet.getRange(last+1,4,rows.length,1),validation=typeRange.getDataValidations();
   try{
    typeRange.clearDataValidations();
    target.setNumberFormat('@');target.setValues(rows);SpreadsheetApp.flush();
    const check=target.getDisplayValues(),display=v=>String(v).replace(/^'(?=[=+\-@])/,'');
    if(check.some((r,i)=>r.some((v,j)=>v!==display(rows[i][j]))))throw new Error('Подтверждение полной записи не получено.');
   }catch(writeError){
    target.clearContent();typeRange.setDataValidations(validation);SpreadsheetApp.flush();
    throw new Error('Мероприятие не сохранено; незаполненные строки убраны. '+writeError.message);
   }
   properties.setProperty('APPEND_QUOTA',JSON.stringify({day:today,count:(quota.day===today?quota.count:0)+1}));
   return {ok:true,ids:rows.map(r=>r[0]),author:author,publication:requestPublication_(requestId)};
  }finally{lock.releaseLock()}
 }catch(e){return {ok:false,message:e.message||'Не удалось сохранить мероприятие.'}}
}
// Native top-level form submission: no iframe handshake or third-party storage.
function doPost(e){
 let result,event,action='add',requestId='';
 try{
  const raw=String(e&&e.parameter&&e.parameter.payload||'');if(!raw||raw.length>120000)throw new Error('Некорректная карточка. Вернитесь в календарь и проверьте поля.');
  const request=JSON.parse(raw);requestId=request.requestId;action=request.action||'add';event=request.event||{title:request.label||'Мероприятие'};
  if(action==='add')result=addDepartmentEvent(request.event,request.requestId);
  else if(action==='edit'||action==='cancel'){
   if(!Array.isArray(request.operations)||!request.operations.length||request.operations.length>100||request.operations.some(op=>op.collection!=='events'||!op.after||LeaveAccounting.isLeave(op.after)||LeaveAccounting.isLeave(op.before||{})||(action==='cancel'&&(!op.before||op.after.status!=='Отменена'))))throw new Error('Некорректная операция с мероприятием.');
   result=applyDepartmentChanges(request.operations,request.requestId);
  }else throw new Error('Неизвестное действие.');
 }catch(error){result={ok:false,message:error.message||'Не удалось обработать карточку.'}}
 const escape=value=>String(value||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const title=result.ok?(action==='cancel'?'Мероприятие удалено из календаря':action==='edit'?'Изменения сохранены в общей таблице':'Запись сохранена в общей таблице'):'Изменения не подтверждены';
 const receipt=result.ok&&/^[a-f0-9-]{36}$/i.test(requestId||'')?'#savedRequest='+requestId+'&publication='+(['queued','failed','unconfigured'].includes(result.publication?.phase)?result.publication.phase:'failed'):'';
 const message=result.ok?(action==='cancel'?'Мероприятие отменено для всех участников. В таблице сохранена история для восстановления.':action==='edit'?'Название, даты и участники обновлены в общей таблице.':result.duplicate?'Такая запись уже сохранена. Дубликат не создан.':'Мероприятие добавлено для всех участников отдела.'):(result.message||'Повторите отправку из сохранённого черновика.');
 const html='<!doctype html><html lang="ru"><head><base target="_top"><style>body{font:17px Arial;background:#f5f7fb;color:#172534;margin:0;padding:24px;line-height:1.5}main{max-width:640px;margin:20px auto;padding:24px;background:white;border:1px solid #dde3eb;border-radius:16px}h1{font-size:24px}a{display:inline-block;background:#2c6cec;color:white;padding:12px 18px;border-radius:10px;text-decoration:none}</style></head><body><main><h1>'+title+'</h1><p>'+escape(event&&event.title)+'</p><p>'+escape(message)+'</p>'+(result.ok?'<p>Результат подтверждён Google Sheets. Публикация дашборда обновляется автоматически; она может занять несколько минут.</p>':'<p>Карточка остаётся в неподтверждённых черновиках на устройстве.</p>')+'<a href="'+EVENT_ORIGIN+'/kalendar-otdela/">Вернуться в календарь отдела</a><p>Можно также закрыть эту вкладку и вернуться к дашборду.</p></main></body></html>';
 return HtmlService.createHtmlOutput(html.replace('href="'+EVENT_ORIGIN+'/kalendar-otdela/"','href="'+EVENT_ORIGIN+'/kalendar-otdela/'+receipt+'"')).setTitle(title).addMetaTag('viewport','width=device-width, initial-scale=1');
}

function doGet(e){
 const channel=String(e&&e.parameter&&e.parameter.channel||'');
 if(!/^[a-f0-9-]{36}$/i.test(channel))return HtmlService.createHtmlOutput('<p>Откройте карточку мероприятия в дашборде отдела.</p>');
 const page=HtmlService.createHtmlOutputFromFile('Bridge').getContent().replace('__CHANNEL__',JSON.stringify(channel));
 return HtmlService.createHtmlOutput(page).setTitle('Добавление мероприятия').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// Shared administrative calendar. Declared authors are independent of Google identity.
// No API keys, OAuth tokens, or deployment permissions are changed by this code.
const CHANGE_SCHEMAS={
 people:{sheet:'Сотрудники',header:'ID',fields:{full:1,short:2,role:3,category:4,birthdate:5},dates:['birthdate']},
 events:{sheet:'События',header:'ID события',fields:{personId:1,type:3,start:4,end:5,days:6,status:7,basis:8,comment:9,linkedEvent:14,leaveYear:21,leaveDays:22,travelDays:23,holidayBonusDays:24,totalAbsenceDays:25,partNumber:26,destination:27,travelBasis:28,officialHolidayCount:29,baseEnd:30,leaveType:31},dates:['start','end','baseEnd']},
 tasks:{sheet:'Задачи',header:'ID задачи',fields:{personId:1,title:3,description:4,created:5,deadline:6,priority:7,status:8,completed:9,author:10,comment:11,controlled:14},dates:['created','deadline','completed']},
 birthdays:{sheet:'Дни рождения',header:'Сотрудник ID',fields:{name:1,date:2,affiliation:7},dates:['date']}
};
function changeDate_(v){
 const s=String(v||'').trim();if(!s)return '';
 const m=s.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);return m?m[3]+'-'+m[2]+'-'+m[1]:s;
}
function changeRecord_(schema,row){
 const o={};Object.keys(schema.fields).forEach(k=>{
  const v=String(row[schema.fields[k]]||'');
  o[k]=k==='controlled'?v==='На контроле':schema.dates.indexOf(k)>=0?changeDate_(v):v;
 });return o;
}
function changeEqual_(a,b){return a===b||String(a==null?'':a)===String(b==null?'':b)}
function changeStatus_(requestId){return JSON.parse(PropertiesService.getScriptProperties().getProperty('CHANGE_'+requestId)||'null')}
function getDepartmentChangeStatus(requestId){
 if(!/^[a-f0-9-]{36}$/i.test(requestId||''))return {ok:false,message:'Некорректный номер запроса.'};
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return {ok:false,phase:'unknown',message:'Предыдущая запись ещё обрабатывается.'};
 try{return changeStatus_(requestId)||{ok:false,phase:'not_found',message:'Запрос не записан. Можно повторить отправку.'}}finally{lock.releaseLock()}
}
// Script Properties values are byte-limited; keep the full rollback backup in chunks.
function storeChangeBackup_(properties,backup){
 const data=JSON.stringify(backup),chunks=[];let text='',bytes=0;
 for(const c of data){const cp=c.codePointAt(0),n=cp<128?1:cp<2048?2:cp<65536?3:4;if(bytes+n>6000){chunks.push(text);text='';bytes=0}text+=c;bytes+=n}if(text)chunks.push(text);
 if(chunks.length===1){properties.setProperty('LAST_CHANGE_BACKUP',data);return}
 chunks.forEach((chunk,i)=>properties.setProperty('LAST_CHANGE_BACKUP_'+i,chunk));properties.setProperty('LAST_CHANGE_BACKUP',JSON.stringify({chunkCount:chunks.length,requestId:backup.requestId}));
}
function readChangeBackup_(properties){const raw=JSON.parse(properties.getProperty('LAST_CHANGE_BACKUP')||'null');return raw&&raw.chunkCount?JSON.parse(Array.from({length:raw.chunkCount},(_,i)=>properties.getProperty('LAST_CHANGE_BACKUP_'+i)).join('')):raw}
function applyDepartmentChanges(operations,requestId){
 if(!/^[a-f0-9-]{36}$/i.test(requestId||''))return {ok:false,message:'Некорректный номер запроса.'};
 if(!Array.isArray(operations)||!operations.length||operations.length>100)return {ok:false,message:'Отправляйте от 1 до 100 изменений.'};
 const lock=LockService.getScriptLock();if(!lock.tryLock(10000))return {ok:false,message:'Другой участник сохраняет изменения. Повторите позже.'};
 const prepared=[],done=[];
 try{
  const prior=changeStatus_(requestId);if(prior)return prior.ok?Object.assign({},prior,{publication:requestPublication_(requestId)}):prior;
  const book=SpreadsheetApp.openById(EVENT_SHEET_ID),cache={},seen=new Set();
  const roster=book.getSheetByName('Сотрудники').getDataRange().getDisplayValues();
  const authors={};roster.slice(1).filter(r=>r[0]).forEach(r=>authors[r[0]]=r[2]||r[1]);
  const properties=PropertiesService.getScriptProperties(),day=Utilities.formatDate(new Date(),'Europe/Moscow','yyyy-MM-dd');
  const quota=JSON.parse(properties.getProperty('CHANGE_QUOTA')||'{}');
  if(quota.day===day&&quota.count+operations.length>500)throw new Error('Дневной лимит изменений достигнут.');
  for(const op of operations){
   const schema=CHANGE_SCHEMAS[op.collection];
   if(!schema||typeof op.id!=='string'||!op.id||op.id.length>120||/^[=+\-@]/.test(op.id)||!op.after||typeof op.after!=='object'||Array.isArray(op.after))throw new Error('Некорректное изменение. Удаление через этот сервис не выполняется.');
   if(!Object.prototype.hasOwnProperty.call(authors,op.author))throw new Error('Выберите имя автора из сотрудников отдела.');
   const unique=op.collection+':'+op.id;if(seen.has(unique))throw new Error('Повтор записи в одном запросе.');seen.add(unique);
   if(!cache[op.collection]){
    const sheet=book.getSheetByName(schema.sheet),rows=sheet.getDataRange().getDisplayValues();
    if(rows.length>20000||rows[0][0]!==schema.header)throw new Error('Структура общей таблицы изменилась.');
    cache[op.collection]={sheet,rows,next:rows.length+1};
   }
   const entry=cache[op.collection],matches=[];entry.rows.forEach((r,i)=>{if(i&&String(r[0])===op.id)matches.push(i)});
   if(matches.length>1)throw new Error('В общей базе повторяющийся ID: '+op.id);
   const rowIndex=matches.length?matches[0]:-1,current=rowIndex>=0?changeRecord_(schema,entry.rows[rowIndex]):null;
   if((!current)!==(!op.before))throw new Error('Запись добавлена или удалена другим участником. Сначала сверьте общую базу.');
   const values={};Object.keys(schema.fields).forEach(k=>{
    if(k==='controlled'){if(typeof op.after[k]!=='boolean')throw new Error('Некорректный контроль задачи.');values[k]=op.after[k];return}
    const v=op.after[k]===undefined&&op.collection==='events'&&Object.prototype.hasOwnProperty.call(LeaveAccounting.FIELDS,k)?(current?.[k]||''):op.after[k];if(typeof v!=='string'||v.length>4000)throw new Error('Некорректное поле '+k);
    if(schema.dates.indexOf(k)>=0&&v&&(!/^\d{4}-\d{2}-\d{2}$/.test(v)||new Date(v+'T12:00:00Z').toISOString().slice(0,10)!==v||v<'1900-01-01'||v>'2100-12-31'))throw new Error('Проверьте дату.');
    values[k]=v;
   });
   if(values.personId&&!authors[values.personId])throw new Error('Неизвестный сотрудник.');
   if(op.collection==='events'&&(!values.type||!values.start||(values.end&&values.end<values.start)||(values.days&&!/^\d+$/.test(values.days))))throw new Error('Проверьте название, период и количество дней.');
   if(op.collection==='events'&&LeaveAccounting.isLeave(values)){const employee=roster.slice(1).find(r=>r[0]===values.personId);const candidate={...values};for(const k of ['leaveYear','leaveDays','travelDays','holidayBonusDays'])if(candidate[k]==='')delete candidate[k];const normalized=LeaveAccounting.normalize(candidate,{category:employee?.[4]||''});for(const k of Object.keys(LeaveAccounting.FIELDS))values[k]=String(normalized[k]??'');values.days=String(normalized.leaveDays);}
   else if(op.collection==='events')for(const k of Object.keys(LeaveAccounting.FIELDS))values[k]='';
   if(op.collection==='tasks'&&!values.title)throw new Error('Укажите название задачи.');
   if(op.collection==='birthdays'&&(!values.name||!values.date))throw new Error('Укажите имя и дату рождения.');
   if(op.collection==='people'&&(!values.short||!values.full))throw new Error('Укажите имя сотрудника.');
   if(current&&Object.keys(schema.fields).some(k=>Object.prototype.hasOwnProperty.call(op.before,k)&&!changeEqual_(current[k],op.before[k]))){
    const intended=Object.keys(schema.fields).filter(k=>Object.prototype.hasOwnProperty.call(op.after,k)&&!changeEqual_(op.before[k],values[k]));
    if(intended.length&&intended.every(k=>changeEqual_(current[k],values[k])))continue;
    throw new Error('Конфликт: запись '+op.id+' уже изменена другим участником. Ваши правки сохранены локально.');
   }
   prepared.push({op,schema,entry,values,row:rowIndex>=0?rowIndex+1:entry.next++,isNew:rowIndex<0,author:authors[op.author]});
  }
  // Save all affected original rows before any write. Formulas are preserved on rollback.
  const backups=prepared.map(p=>{const range=p.entry.sheet.getRange(p.row,1,1,p.entry.sheet.getLastColumn());return {sheet:p.schema.sheet,row:p.row,values:range.getValues()[0],formulas:range.getFormulas()[0],formats:range.getNumberFormats()}});
  storeChangeBackup_(properties,{requestId,at:new Date().toISOString(),rows:backups});
  properties.setProperty('CHANGE_'+requestId,JSON.stringify({ok:false,phase:'unknown',message:'Запись начата; требуется подтверждение результата.'}));
  for(let i=0;i<prepared.length;i++){
   const p=prepared[i],backup=backups[i];done.push({p,backup});
   if(p.op.collection==='events'&&(p.isNew||p.op.before.type!==p.values.type)){
    p.typeRange=p.entry.sheet.getRange(p.row,4);p.typeValidation=p.typeRange.getDataValidations();p.typeRange.clearDataValidations();
   }
   if(p.isNew)p.entry.sheet.getRange(p.row,1).setValue(safe_(p.op.id));
   Object.keys(p.schema.fields).forEach(k=>{
    if(!p.isNew&&changeEqual_(p.op.before[k],p.values[k]))return;
    let value=p.values[k];if(k==='controlled')value=value?'На контроле':'Не на контроле';else if(p.schema.dates.indexOf(k)>=0&&value)value=value.split('-').reverse().join('.');
    const cell=p.entry.sheet.getRange(p.row,p.schema.fields[k]+1);if(p.op.collection==='events'&&!LeaveAccounting.isLeave(p.values))cell.setNumberFormat('@');cell.setValue(typeof value==='string'?safe_(value):value);
   });
   if(['events','tasks'].includes(p.op.collection)&&(p.isNew||p.op.before.personId!==p.values.personId))p.entry.sheet.getRange(p.row,3).setValue(safe_(authors[p.values.personId]||''));
   const headers=p.entry.sheet.getRange(1,1,1,p.entry.sheet.getLastColumn()).getDisplayValues()[0];
   if(p.op.collection==='events'&&LeaveAccounting.isLeave(p.values))p.entry.sheet.getRange(p.row,7).setFormula('=W'+p.row);
   if(p.op.collection==='events'&&headers[18]==='Даты продления отпуска')p.entry.sheet.getRange(p.row,19).setValue(LeaveAccounting.isLeave(p.values)&&Number(p.values.holidayBonusDays)?p.values.end.split('-').reverse().join('.'):'');
   for(const pair of [['Кто изменил','Указал автор: '+p.author],['Когда изменено',new Date().toISOString()]]){
    let col=headers.indexOf(pair[0])+1;if(!col){col=headers.length+1;if(col>p.entry.sheet.getMaxColumns())p.entry.sheet.insertColumnsAfter(p.entry.sheet.getMaxColumns(),1);p.entry.sheet.getRange(1,col).setValue(pair[0]);headers.push(pair[0])}
    p.entry.sheet.getRange(p.row,col).setValue(pair[1]);
   }
  }
  SpreadsheetApp.flush();
  for(const p of prepared){const row=p.entry.sheet.getRange(p.row,1,1,p.entry.sheet.getLastColumn()).getDisplayValues()[0],actual=changeRecord_(p.schema,row);if(Object.keys(p.schema.fields).some(k=>!changeEqual_(actual[k],p.values[k])))throw new Error('Полная запись не подтверждена.');}
  const result={ok:true,phase:'saved',requestId,count:prepared.length};
  properties.setProperty('CHANGE_QUOTA',JSON.stringify({day,count:(quota.day===day?quota.count:0)+operations.length}));properties.setProperty('CHANGE_'+requestId,JSON.stringify(result));result.publication=requestPublication_(requestId);return result;
 }catch(e){
  let rollback=true;
  for(const {p,backup} of done.reverse()){try{const currentWidth=p.entry.sheet.getLastColumn(),cells=backup.values.map((v,i)=>backup.formulas[i]||(typeof v==='string'?safe_(v):v));while(cells.length<currentWidth)cells.push('');p.entry.sheet.getRange(p.row,1,1,currentWidth).setValues([cells]);if(backup.formats)p.entry.sheet.getRange(p.row,1,1,backup.formats[0].length).setNumberFormats(backup.formats);if(p.typeRange)p.typeRange.setDataValidations(p.typeValidation)}catch(_){rollback=false}}
  try{SpreadsheetApp.flush()}catch(_){rollback=false}
  if(!rollback){const result={ok:false,phase:'unknown',message:'Не удалось подтвердить восстановление записи. Не повторяйте отправку до сверки таблицы.'};PropertiesService.getScriptProperties().setProperty('CHANGE_'+requestId,JSON.stringify(result));return result}
  const rejected={ok:false,phase:'rejected',message:e.message||'Изменения не сохранены.'};if(done.length)PropertiesService.getScriptProperties().setProperty('CHANGE_'+requestId,JSON.stringify(rejected));return rejected;
 }finally{lock.releaseLock()}
}

// Only the existing fixed workflow can be dispatched. The token is server-side.
// A publication failure never rolls back a successfully verified Sheets write.
function requestPublication_(requestId){
 try{
  if(!/^[a-f0-9-]{36}$/i.test(requestId||''))return {phase:'failed'};
  const properties=PropertiesService.getScriptProperties(),key='PUBLICATION_'+requestId;
  if(properties.getProperty(key))return {phase:'queued'};
  const token=properties.getProperty('GITHUB_ACTIONS_TOKEN');if(!token)return {phase:'unconfigured'};
  const response=UrlFetchApp.fetch('https://api.github.com/repos/pirhavko85-droid/kalendar-otdela/actions/workflows/sync-data.yml/dispatches',{
   method:'post',muteHttpExceptions:true,followRedirects:false,contentType:'application/json',
   headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},
   payload:JSON.stringify({ref:'main',inputs:{request_id:requestId}})
  });
  if(response.getResponseCode()!==204)return {phase:'failed',httpStatus:response.getResponseCode()};
  properties.setProperty(key,new Date().toISOString());return {phase:'queued'};
 }catch(error){return {phase:'failed',reason:/permission|authorization|разрешен/i.test(String(error.message))?'permission':'transport'}}
}
function checkPublicationConnection(){ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);const result=requestPublication_(Utilities.getUuid());console.log('Publication connection: '+JSON.stringify(result));return result}




// BEGIN GENERATED LEAVE ACCOUNTING — source: leave-accounting.js
// One accounting engine for snapshots and the dashboard. Dates use UTC throughout.
(function(root){
 'use strict';
 const TYPES=['Основной отпуск','Летний отпуск','Отпуск ВБД','Дополнительный отпуск','Отпуск по семейным обстоятельствам'];
 const FIELDS={leaveYear:'Отпускной год',leaveDays:'Сутки отпуска',travelDays:'Сутки дороги',holidayBonusDays:'Дополнительные дни ФГГС',totalAbsenceDays:'Всего дней отсутствия',partNumber:'Номер части',destination:'Место следования',travelBasis:'Основание дороги',officialHolidayCount:'Праздников в основной части',baseEnd:'Окончание основной части',leaveType:'Вид отпуска'};
 function shift(date,n){return new Date(Date.parse(date+'T12:00:00Z')+n*86400000).toISOString().slice(0,10)}
 function validDate(date){return typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(Date.parse(date)).toISOString().slice(0,10)===date}
 function span(start,end){if(!validDate(start)||!validDate(end))throw new Error('Некорректная дата отпуска');return Math.round((Date.parse(end)-Date.parse(start))/86400000)+1}
 function holiday(date){return /^(01-0[1-8]|02-23|03-08|05-01|05-09|06-12|11-04)$/.test(String(date).slice(5))}
 function countHolidays(start,end){let n=0;for(let d=start;d<=end;d=shift(d,1))if(holiday(d))n++;return n}
 function isLeave(e){return TYPES.includes(e.type)}
 function integer(value,name,min,max){const n=Number(value);if(value===''||value==null||!Number.isInteger(n)||n<min||n>max)throw new Error('Некорректное поле «'+name+'»');return n}
 function normalize(e,p){
  if(!isLeave(e))return {...e};
  const total=span(e.start,e.end||e.start);if(!Number.isInteger(total)||total<1||total>730)throw new Error('Некорректный период отпуска');
  const extra=e.holidayBonusDays==null?(e.extensionDates||[]).length:integer(e.holidayBonusDays,'Дополнительные дни ФГГС',0,1);
  const travel=integer(e.travelDays??0,'Сутки дороги',0,5);
  const days=integer(e.leaveDays??((e.days==null||e.days==='')?total:Number(e.days))-travel-extra,'Сутки отпуска',1,730);
  const year=integer(e.leaveYear??String(e.start).slice(0,4),'Отпускной год',2000,2100);
  const baseEnd=shift(e.start,days+travel-1),official=countHolidays(e.start,baseEnd);
  if(e.type==='Отпуск ВБД'&&(travel||extra))throw new Error('Отпуск ВБД не содержит дороги или дополнительных дней ФГГС');
  if(extra&&p&&p.category!=='ФГГС')throw new Error('Дополнительный день предназначен для ФГГС');
  if(p?.category==='ФГГС'&&travel)throw new Error('Дорога в этой модели предусмотрена для военнослужащих');
  if(p?.category==='ФГГС'&&['Основной отпуск','Летний отпуск'].includes(e.type)&&extra!==(official?1:0))throw new Error('По правилу проекта требуется один дополнительный день при наличии официального праздника');
  if(extra&&!official)throw new Error('В основной части нет официального праздника');
  if(total!==days+travel+extra)throw new Error('Период не совпадает с суммой: отпуск + дорога + дополнительный день');
  return {...e,leaveYear:year,leaveDays:days,days,travelDays:travel,holidayBonusDays:extra,totalAbsenceDays:total,baseEnd,officialHolidayCount:official,leaveType:e.type,partNumber:e.partNumber||'',destination:e.destination||'',travelBasis:e.travelBasis||'',extensionDates:extra?[shift(baseEnd,1)]:[]};
 }
 function account(p,events,year){
  const policy=p.leaveAccounts?.[year],complete=policy?.complete===true;
  const result={year,complete,mainLimit:policy?.main??null,vbdLimit:policy?.vbd??null,mainUsed:0,vbdUsed:0,mainPlan:0,vbdPlan:0,travelUsed:0,travelPlan:0,bonusUsed:0,bonusPlan:0,parts:[],warnings:[]};
  const seen=new Set();for(const raw of events){if(raw.personId!==p.id||!isLeave(raw)||['Отменена','Замена'].includes(raw.status)||Number(raw.leaveYear??String(raw.start).slice(0,4))!==Number(year))continue;
   if(seen.has(raw.id)){result.warnings.push('Повтор ID '+raw.id+' не учтён дважды');continue}seen.add(raw.id);
   let e;try{e=normalize(raw,p)}catch(err){result.warnings.push(raw.id+': '+err.message);result.complete=false;continue}result.parts.push(e);
   if(!['Факт','План'].includes(e.status)){result.warnings.push(e.id+': статус требует уточнения');continue}
   const actual=e.status==='Факт',bucket=e.type==='Отпуск ВБД'?'vbd':(['Основной отпуск','Летний отпуск'].includes(e.type)?'main':null);
   if(bucket)result[bucket+(actual?'Used':'Plan')]+=e.leaveDays;
   result[actual?'travelUsed':'travelPlan']+=e.travelDays;result[actual?'bonusUsed':'bonusPlan']+=e.holidayBonusDays;
  }
  for(const key of ['main','vbd']){result[key+'Remaining']=result.complete&&result[key+'Limit']!=null?result[key+'Limit']-result[key+'Used']:null;result[key+'Forecast']=result[key+'Remaining']==null?null:result[key+'Remaining']-result[key+'Plan'];if(result[key+'Forecast']<0)result.warnings.push('План превышает норму '+key)}
  if(result.parts.filter(e=>e.travelDays>0).length>1)result.warnings.push('Повторная дорога в одном отпускном году: проверить основания');
  result.parts.sort((a,b)=>a.start.localeCompare(b.start));return result;
 }
 root.LeaveAccounting={FIELDS,TYPES,isLeave,normalize,account,holiday,countHolidays,shift,span};
 if(typeof module!=='undefined'&&module.exports)module.exports=root.LeaveAccounting;
})(typeof globalThis==='undefined'?this:globalThis);

// END GENERATED LEAVE ACCOUNTING
