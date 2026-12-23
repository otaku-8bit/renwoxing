// 本机只保存授权、清除时间和用户亲自选的一条经验。每次临时归纳，不存行为明细。
import {mentionsCompanion} from './personal-scope.js';
const groups=new Map([['coffee','咖啡'],['exhibition','看展'],['dinner','美食'],['food','美食'],['walk','散步'],['nature','自然'],['heritage','古建'],['street','街巷']]);
const lessons=new Map([['rest','站与站之间多留点休息时间'],['near','尽量在一片街区活动'],['open','留一段时间随兴安排']]);
const invalid=(message,status=400)=>Object.assign(new Error(message),{status});
const lookbackMs=90*86400000;

function categories(db,since,now){
 const places=new Map();
 function add(id,category,at){
  const label=groups.get(category);
  const timestamp=Date.parse(at);
  if(!id||!label||/^sample-/i.test(id)||!(timestamp>since&&timestamp<=now))return;
  if(!places.has(id))places.set(id,label);
 }
 // 查询只投影类别、去重键和时间。排除演示行程、跳过、多人及无法判断同行情况的旧到访。
 const visits=db.prepare(`with recent as (
    select r.plan_id,r.body from date_runs r join plans p on p.id=r.plan_id
    left join deleted_plans d on d.id=p.id
    where d.id is null and json_extract(p.body,'$.mode')='amap'
      and json_extract(r.body,'$.status')='ended'
    order by p.created_at desc limit 32
   )
   select json_extract(e.value,'$.place.id') as id,
          max(json_extract(e.value,'$.place.category')) as category,
          max(json_extract(e.value,'$.at')) as stamp
   from recent r, json_each(r.body,'$.events') e
   where json_extract(e.value,'$.type') in ('arrive','complete','skip')
   group by r.plan_id, json_extract(e.value,'$.place.id')
   having max(json_extract(e.value,'$.type')='skip')=0
     and min(json_type(e.value,'$.visit.companions') is 'array')=1
     and max(json_array_length(e.value,'$.visit.companions'))=0
     and max(coalesce(json_extract(e.value,'$.place.source'),'')='sample')=0`).all();
 for(const p of visits)add(p.id,p.category,p.stamp);
 const wishes=db.prepare("select place_id as id,category,created_at as stamp from wishes where place_id<>'' and source in ('search','inspiration','stamp','film') order by created_at desc limit 100").all();
 for(const p of wishes)add(p.id,p.category,p.stamp);
 const counts=new Map();
 for(const label of places.values())counts.set(label,(counts.get(label)||0)+1);
 return [...counts].filter(([,n])=>n>=2).sort((a,b)=>b[1]-a[1]).slice(0,2).map(([label])=>label);
}

export function createTravelReference(db,clock=Date.now){
 db.exec('create table if not exists travel_reference(id integer primary key check(id=1),enabled integer not null,cutoff integer not null,lesson text not null,revision integer not null)');
 const read=()=>db.prepare('select enabled,cutoff,lesson,revision from travel_reference where id=1').get()||{enabled:0,cutoff:0,lesson:'',revision:0};
 function view(){
  const row=read(),now=clock(),enabled=row.enabled===1;
  let labels=[],unavailable=false;
  if(enabled){
   try{labels=categories(db,Math.max(row.cutoff,now-lookbackMs),now);}
   catch{unavailable=true;} // 遇到旧数据异常时，推荐和开关仍可用。
  }
  return {enabled,revision:row.revision,lesson:lessons.has(row.lesson)?row.lesson:'',
   options:[...lessons].map(([key,label])=>({key,label})),labels,unavailable};
 }
 function update(input){
  const row=read();
  if(input?.revision!==row.revision)throw invalid('参考设置已变化，请重新查看。',409);
  switch(input.action){
   case 'toggle':
    if(typeof input.enabled!=='boolean')throw invalid('请选择是否开启参考。');
    row.enabled=Number(input.enabled);break;
   case 'lesson':
    if(input.lesson!==''&&!lessons.has(input.lesson))throw invalid('请从已有经验中选择。');
    row.lesson=input.lesson;break;
   case 'clear':
    row.cutoff=clock();row.lesson='';row.enabled=0;break;
   default:throw invalid('请重新选择操作。');
  }
  db.prepare('insert into travel_reference(id,enabled,cutoff,lesson,revision) values(1,?,?,?,?) on conflict(id) do update set enabled=excluded.enabled,cutoff=excluded.cutoff,lesson=excluded.lesson,revision=excluded.revision')
   .run(row.enabled,row.cutoff,row.lesson,row.revision+1);
  return view();
 }
 function hints(text){
  if(!/推荐|安排|想去|去哪|找个|挑个|帮我选|没头绪|没主意|怎么玩|逛逛|去玩/.test(text)
    ||mentionsCompanion(text)||/约会|同行|多人|(?:[二两三四五六七八九十]|[2-9]|\d{2,})个?人|带娃|聚会|不要|别用|别参考|不想|不参考|不用|别管|忽略|忘掉|清除|删除|记住|取消|不喜欢|换个口味|换换口味|换人|改成|改为|换成|试试新的|第一次去/.test(text))return [];
  const state=view();
  if(!state.enabled)return [];
  return [lessons.get(state.lesson),...state.labels].filter(Boolean);
 }
 return {view,update,hints};
}
