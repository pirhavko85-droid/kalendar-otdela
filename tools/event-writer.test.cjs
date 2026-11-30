const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function setup(options={}){
 const data=[['ID события','','','Тип события','','','','','','','','','','','Связанное событие']],props={};let writes=0;const relaxed=new Set(),plain=new Set();
 const display=v=>String(v??'').replace(/^'(?=[=+\-@])/,'');
 const range=(row,col,height,width)=>({
  getDisplayValues:()=>Array.from({length:height},(_,i)=>Array.from({length:width},(_,j)=>display(options.timeFormat&&col-1+j===8&&!plain.has(row+i)?String(data[row-1+i]?.[col-1+j]||'').replace(/^0/,''):data[row-1+i]?.[col-1+j]))),
  getDataValidations:()=>Array.from({length:height},(_,i)=>[!relaxed.has(row+i)]),
  setNumberFormat:format=>{assert.equal(format,'@');for(let i=0;i<height;i++)plain.add(row+i)},
  clearDataValidations:()=>{for(let i=0;i<height;i++)relaxed.add(row+i)},
  setDataValidations:rules=>rules.forEach((r,i)=>{if(r[0])relaxed.delete(row+i);else relaxed.add(row+i)}),
  clearContent:()=>{for(let i=0;i<height;i++){data[row-1+i]??=[];for(let j=0;j<width;j++)data[row-1+i][col-1+j]=''}},
  setValues:rows=>{writes++;let count=0;rows.forEach((r,i)=>{data[row-1+i]??=[];r.forEach((v,j)=>{if(col-1+j===3&&!relaxed.has(row+i)&&v!=='Другое')throw new Error('D validation');data[row-1+i][col-1+j]=v;if(options.failAfter===++count)throw new Error('simulated partial write')})})}
 });
 const sheet={getLastRow:()=>data.reduce((n,r,i)=>r.some(v=>v!=='')?i+1:n,0),getRange:range};
 const book={getSheetByName:name=>name==='События'?sheet:{getDataRange:()=>({getDisplayValues:()=>[['ID','ФИО','Краткое имя'],['ХПН','Павел','Павел Х.'],['ПРВ','Роман','Роман П.']]})}};
 const context={SpreadsheetApp:{openById:()=>book,flush:()=>{}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},Utilities:{formatDate:(_,tz,fmt)=>fmt==='yyyy-MM-dd'?'2026-11-08':'08.11.2026'}};
 vm.createContext(context);vm.runInContext(fs.readFileSync('tools/event-writer/Code.gs','utf8'),context);
 return {context,data,props,relaxed,writes:()=>writes};
}
const event={title:'Совещание',date:'2026-11-09',time:'11:30',note:'',people:[{id:'ХПН'},{id:'ПРВ'}],author:'roman'};
const id='12345678-1234-1234-1234-123456789012';
test('one append groups participants and preserves existing rows; repeat is idempotent',()=>{
 const s=setup(),header=JSON.stringify(s.data[0]);let r=s.context.addDepartmentEvent(event,id);
 assert.equal(r.ok,true);assert.equal(s.writes(),1);assert.equal(r.ids.length,2);assert.equal(JSON.stringify(s.data[0]),header);
 assert.equal(s.data[1][14],s.data[2][14]);assert.equal(s.data[1][10],'Указал автор: Роман П.');
 assert.ok(s.props.LAST_APPEND_BACKUP);r=s.context.addDepartmentEvent(event,id);assert.equal(r.duplicate,true);assert.equal(s.writes(),1);
 r=s.context.addDepartmentEvent(event,'22222222-2222-2222-2222-222222222222');assert.equal(r.duplicate,true);assert.equal(s.writes(),1);
});
test('invalid author, invalid date, unknown participants and oversized inputs never write',()=>{
 for(const change of [{author:'stranger'},{date:'2026-02-31'},{people:[{id:'unknown'}]},{title:'x'.repeat(301)},{time:'25:00'}]){
  const s=setup();assert.equal(s.context.addDepartmentEvent({...event,...change},id).ok,false);assert.equal(s.writes(),0);
 }
});
test('spreadsheet formulas in user titles are stored as literal text',()=>{
 const s=setup();assert.equal(s.context.addDepartmentEvent({...event,title:'=IMPORTXML("https://example.com")'},id).ok,true);assert.ok(s.data[1][3].startsWith("'="));
});

 test('failed partial writes are rolled back and validation is restored',()=>{
  const s=setup({failAfter:2}),r=s.context.addDepartmentEvent(event,id);
  assert.equal(r.ok,false);assert.ok(s.data.slice(1).every(row=>row.every(v=>v==='')));assert.equal(s.relaxed.has(2),false);
 });
 test('an old incomplete ID is never reported as a saved event',()=>{
  const s=setup();s.data.push(['WEB-'+id+'-0','ХПН','Павел Х.']);const r=s.context.addDepartmentEvent(event,id);
  assert.equal(r.ok,false);assert.equal(s.writes(),0);
 });

test('09:00 remains literal despite inherited time formatting, for every department author',()=>{
 for(const author of ['КДВ','АВВ','ХПН','ПРВ','САЕ','ГЮК','СЕВ']){const s=setup({timeFormat:true});const r=s.context.addDepartmentEvent({...event,time:'09:00',author},id);assert.equal(r.ok,true,author);assert.equal(s.data[1][8],'09:00')}
});

test('native POST confirms actual write, escapes titles, and retry never duplicates',()=>{
 const s=setup();s.context.HtmlService={createHtmlOutput:html=>({html,setTitle(){return this},addMetaTag(){return this}})};
 const payload=JSON.stringify({event:{...event,title:'<script>alert(1)</script>',time:'09:00'},requestId:id});const result=s.context.doPost({parameter:{payload}});assert.match(result.html,/Запись сохранена/);assert.match(result.html,/&lt;script&gt;/);assert.doesNotMatch(result.html,/<script>alert/);assert.equal(s.writes(),1);
 const again=s.context.doPost({parameter:{payload}});assert.match(again.html,/Дубликат не создан/);assert.equal(s.writes(),1);
 const bad=s.context.doPost({parameter:{payload:'not-json'}});assert.match(bad.html,/Изменения не подтверждены/);assert.equal(s.writes(),1);
});

test('same title and time never silently reuse a different participant group',()=>{
 const s=setup();assert.equal(s.context.addDepartmentEvent(event,id).ok,true);
 const second='33333333-3333-4333-8333-333333333333';const result=s.context.addDepartmentEvent({...event,people:[{id:'ПРВ'}]},second);assert.equal(result.ok,true);assert.notEqual(result.duplicate,true);assert.equal(s.writes(),2);assert.equal(s.data[3][1],'ПРВ');
 const repeat=s.context.addDepartmentEvent({...event,people:[{id:'ПРВ'}]},'44444444-4444-4444-8444-444444444444');assert.equal(repeat.duplicate,true);assert.equal(s.writes(),2);
});

test('successful native responses carry only receipt ID and publication phase on return',()=>{
 const s=setup();s.context.HtmlService={createHtmlOutput:html=>({html,setTitle(){return this},addMetaTag(){return this}})};
 const result=s.context.doPost({parameter:{payload:JSON.stringify({event,requestId:id})}});assert.match(result.html,new RegExp('#savedRequest='+id+'&publication=unconfigured'));assert.doesNotMatch(result.html,/#savedRequest=[^" ]*people/);
 const failed=s.context.doPost({parameter:{payload:'bad'}});assert.doesNotMatch(failed.html,/#savedRequest=/);
});
