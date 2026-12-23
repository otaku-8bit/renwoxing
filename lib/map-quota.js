import { env as processEnv } from '#runtime';
// Local request budgets, not a mirror of the AMap account's billing ledger.
export const mapBudgets={
  search:{label:'地点搜索',monthly:5000,env:'MAX_MAP_SEARCH_CALLS_PER_DAY'},
  lbs:{label:'路线与基础服务',monthly:150000,env:'MAX_MAP_LBS_CALLS_PER_DAY'},
  maps:{label:'地图与定位代理',monthly:1500000,env:'MAX_MAP_DISPLAY_CALLS_PER_DAY'},
  weather:{label:'高德天气',monthly:5000,env:'MAX_MAP_WEATHER_CALLS_PER_DAY'}
};

/* 日预算 = 月额度 / 这个天数。
   原来是 30（一天一份，均匀切），Search 只有 166 次 —— 一个晚上想连着看几座城
   就见底，哪怕那才是这个月第一次用。改成 15：一天可以花掉半个月的份，很宽，
   但一个跑飞的循环也不会一次吃光整月 —— 月额度那道闸还在（reserve 里先查）。
   算下来 Search 333 / 天、LBS 10000 / 天、地图代理 100000 / 天。 */
export const BUDGET_DAYS = 15;

export function mapCategory(pathname){
  if(/^\/v[345]\/(?:place|assistant\/inputtips)(?:\/|$)/.test(pathname))return 'search';
  if(/^\/v[345]\/weather(?:\/|$)/.test(pathname))return 'weather';
  if(/^\/v[345]\/(?:direction|distance|geocode|config\/district|assistant\/coordinate|ip)(?:\/|$)/.test(pathname))return 'lbs';
  if(/^\/v[345]\/(?:map|geolocation|positioning)(?:\/|$)/.test(pathname))return 'maps';
  // Unrecognised SDK proxy requests consume the smallest budget conservatively.
  return 'search';
}

function periods(now){
  const date=new Date(now.getTime()+8*3600000).toISOString().slice(0,10);
  return {date,month:date.slice(0,7),dayStart:new Date(date+'T00:00:00+08:00').toISOString(),monthStart:new Date(date.slice(0,7)+'-01T00:00:00+08:00').toISOString()};
}
function dailyLimit(value,fallback){
  if(value===undefined||String(value).trim()==='')return fallback;
  const n=Number(value);return Number.isFinite(n)&&n>=0?Math.floor(n):fallback;
}
function blocked(message){return Object.assign(new Error(message),{status:429,safeMap:true});}

export function createMapQuota(db,{env=processEnv,now=()=>new Date()}={}){
  if(!db.prepare('pragma table_info(usage)').all().some(c=>c.name==='category'))db.exec("alter table usage add column category text not null default 'search'");
  // Older logs have no endpoint: route is known, other calls remain conservative.
  db.exec("update usage set category='lbs' where kind='route' and category='search'; create index if not exists usage_category_time on usage(category,created_at)");
  const count=db.prepare('select count(*) n from usage where category=? and created_at>=? and created_at<?');
  function status(){
    const time=now(),p=periods(time),end=new Date(time.getTime()+1).toISOString();
    return {date:p.date,month:p.month,timeZone:'Asia/Shanghai',scope:'local-backend-and-proxy',categories:Object.fromEntries(Object.entries(mapBudgets).map(([key,b])=>{
      const daily=dailyLimit(env[b.env],Math.floor(b.monthly/BUDGET_DAYS));
      const usedToday=Number(count.get(key,p.dayStart,end).n),usedMonth=Number(count.get(key,p.monthStart,end).n);
      return [key,{label:b.label,dailyLimit:daily,monthlyLimit:b.monthly,usedToday,usedMonth,remainingToday:Math.max(0,Math.min(daily-usedToday,b.monthly-usedMonth))}];
    }))};
  }
  function reserve(kind,pathname){
    // Persist before dispatch: simultaneous requests and restarts cannot reset it.
    db.exec('begin immediate');
    try{
      const category=mapCategory(pathname),budget=status().categories[category];
      if(budget.usedMonth>=budget.monthlyLimit)throw blocked(`已达到本月${budget.label}调用上限（${budget.monthlyLimit} 次）`);
      if(budget.usedToday>=budget.dailyLimit)throw blocked(`已达到今日${budget.label}调用上限（${budget.dailyLimit} 次）`);
      // Optional compatibility override; no global cap is enabled by default.
      const legacy=dailyLimit(env.MAX_MAP_CALLS_PER_DAY,Infinity);
      const p=periods(now());
      const total=Number(db.prepare('select count(*) n from usage where created_at>=?').get(p.dayStart).n);
      if(total>=legacy)throw blocked(`已达到今日地图总调用上限（${legacy} 次）`);
      const id=db.prepare('insert into usage(created_at,kind,ok,elapsed,category) values(?,?,0,0,?)').run(now().toISOString(),kind,category).lastInsertRowid;
      db.exec('commit');return id;
    /* 回滚自己也可能失败（没有活动事务、或者库这会儿不能写）。
       原来不兜住它，它抛出来的东西会顶掉真正的原因 ——
       手机壳里的 sql.js 抛的是字符串，界面只能看到一句 502 和空对象。 */
    }catch(error){try{db.exec('rollback');}catch{}throw error;}
  }
  function record({reservation,ok,elapsed}){
    db.prepare('update usage set ok=?,elapsed=? where id=?').run(ok?1:0,elapsed,reservation);
  }
  return {reserve,record,status};
}
