import {usablePersonalNote} from './personal-scope.js';
import {memoryIntent} from './turn-intent.js';

// 按作用域保存用户明确授权的条目。空列表也有记录，避免旧聊天复活已经删除的偏好。
const invalid=(message,status=400)=>Object.assign(new Error(message),{status});
function key(scope){
 if(typeof scope!=='string'||!(scope==='personal'||/^trip:[^\s\x00-\x1f]{1,180}$/.test(scope)))throw invalid('请选择有效的记忆范围');
 return scope;
}
function validate(notes){
 if(!Array.isArray(notes)||notes.some(x=>typeof x!=='string'||!x.trim()||x.length>300||/[\x00-\x1f]/.test(x)))throw invalid('每条偏好请填写 1 至 300 个字');
 return notes.map(x=>x.trim());
}
export function previewNotes(current,{add=[],remove=[]}){
 const gone=new Set(validate(remove));
 const next=[...new Set([...current.filter(x=>!gone.has(x)),...validate(add)])];
 if(next.length>32)throw invalid('已达到 32 条，请先整理已有偏好');
 return next;
}
// 设置里一次只提交一个本人偏好，复用对话的隐私、归属、临时要求和指令检查。
// 不能让对话解析器只存逗号前半句，也不能把别人或本次行程的信息转为长期记忆。
function personalValue(input){
 const text=typeof input==='string'?input.normalize('NFKC').trim().replace(/[。!]+$/u,'').trim():'';
 const plain=text.replace(/^(?:我本人|我)(?!们)/,'').trim();
 const parsed=memoryIntent('记住我'+plain);
 if(!plain||plain.length>300||/[\x00-\x1f]/.test(plain)||parsed?.scope!=='personal'||
    parsed.remove.length||parsed.add.length!==1||parsed.add[0]!==plain)
  throw invalid('请只写一条自己的长期偏好，例如「喜欢安静的餐厅」。不要填写同行人、临时安排或私人资料。');
 return plain;
}

export function createMemory(db,{onRemove=()=>{}}={}){
 db.exec('create table if not exists agent_memory(scope text primary key,body text not null,revision integer not null default 0)');
 if(!db.prepare('pragma table_info(agent_memory)').all().some(c=>c.name==='revision'))db.exec('alter table agent_memory add column revision integer not null default 0');
 // 沿用原字符串数组和版本号。旧库缺少此列时，默认没有手动暂停项。
 if(!db.prepare('pragma table_info(agent_memory)').all().some(c=>c.name==='paused'))db.exec("alter table agent_memory add column paused text not null default '[]'");
 const row=scope=>db.prepare('select body,revision,paused from agent_memory where scope=?').get(key(scope));
 const list=scope=>JSON.parse(row(scope)?.body??'[]');
 function transaction(fn){
  db.exec('savepoint agent_memory_commit');
  try{
   const result=fn();
   if(result?.then)throw new TypeError('记忆事务只允许同步操作');
   db.exec('release agent_memory_commit');return result;
  }catch(error){
   db.exec('rollback to agent_memory_commit');db.exec('release agent_memory_commit');throw error;
  }
 }
 function personal(){
  const record=row('personal');
  const notes=JSON.parse(record?.body??'[]'),muted=new Set(JSON.parse(record?.paused??'[]'));
  const blocked=notes.filter(n=>!usablePersonalNote(n));
  const paused=notes.filter(n=>muted.has(n)||blocked.includes(n));
  return {notes,revision:record?.revision??0,...(paused.length?{paused}:{}),...(blocked.length?{blocked}:{})};
 }
 function write(scope,notes,paused){
  db.prepare('insert into agent_memory(scope,body,paused,revision) values(?,?,?,1) on conflict(scope) do update set body=excluded.body,paused=excluded.paused,revision=agent_memory.revision+1').run(scope,JSON.stringify(notes),JSON.stringify(paused));
 }
 function manage(input){
  return transaction(()=>{
   const {action,note,value,revision,enabled}=input||{};
   const current=personal(),notes=[...current.notes],index=notes.indexOf(note);
   if(!['add','edit','toggle','remove'].includes(action))throw invalid('请选择偏好操作');
   if(revision!==current.revision||(action!=='add'&&index<0))throw invalid('偏好刚刚有变化，请重新读取后再试',409);
   if(enabled!==undefined&&typeof enabled!=='boolean')throw invalid('请选择是否参考');
   const paused=new Set(current.paused||[]);
   if(action==='remove'){
    notes.splice(index,1);paused.delete(note);
   }else if(action==='toggle'){
    if(typeof enabled!=='boolean'||current.blocked?.includes(note))throw invalid('请先把这条改成自己的长期偏好');
    if(enabled)paused.delete(note);else paused.add(note);
   }else{
    const next=personalValue(value);
    if(notes.includes(next)&&(action==='add'||note!==next))throw invalid('已经有这条偏好，可以在列表里修改或恢复');
    if(action==='add'){
     if(notes.length>=32)throw invalid('已达到 32 条，请先整理已有偏好');
     notes.push(next);
    }else notes[index]=next;
    const wasPaused=action==='edit'&&paused.delete(note);
    if(!(enabled??!wasPaused))paused.add(next);
   }
   write('personal',notes,notes.filter(n=>paused.has(n)));
   if(action==='remove'||(action==='edit'&&notes[index]!==note))onRemove('personal',[note]);
   return personal();
  });
 }
 function apply(scope,change,expected){
  return transaction(()=>{
   const current=list(scope);
   if(expected!==undefined&&JSON.stringify(current)!==JSON.stringify(expected))throw invalid('偏好刚刚有变动，请刷新后再试',409);
   const next=previewNotes(current,change);
   const paused=scope==='personal'?JSON.parse(row(scope)?.paused??'[]'):[];
   write(scope,next,paused.filter(n=>next.includes(n)));
   const removed=current.filter(x=>!next.includes(x));
   if(removed.length)onRemove(scope,removed);
   return next;
  });
 }
 return {list,personal,manage,revision:scope=>row(scope)?.revision??0,has:scope=>Boolean(row(scope)),apply,transaction};
}
