// Only these fixed upstream routes may receive the server-side TikHub token.
const routes={
 xiaohongshu:{search:'/api/v1/xiaohongshu/app_v2/search_notes',detail:'/api/v1/xiaohongshu/app_v2/get_image_note_detail',video:'/api/v1/xiaohongshu/app_v2/get_video_note_detail'},
 douyin:{search:'/api/v1/douyin/search/fetch_multi_search',detail:'/api/v1/douyin/web/fetch_one_video'}
};
const fail=message=>Object.assign(new Error(message),{safeSocial:true});
const str=(v,n=1000)=>typeof v==='string'?v.slice(0,n):'';
const validId=(platform,id)=>typeof id==='string'&&(platform==='xiaohongshu'?/^[a-f0-9]{24}$/i:/^\d{10,30}$/).test(id);
const count=v=>Number.isFinite(Number(v))?Number(v):undefined;
/* 帖子自己的发布时间，不是查询时间。
   两家平台的写法不一样：小红书 app_v2 是 `timestamp`（秒），详情接口常见 `time`（毫秒）；
   抖音 `create_time` 是秒。秒和毫秒靠量级分（1e12 以上当毫秒），不猜字段名。
   认不出来就留 null —— 前端宁可空着，也不拿「刚才查的」冒充「文章什么时候发的」。 */
export const isoTime=v=>{
 if(v==null||v==='')return null;
 const n=Number(v),ms=Number.isFinite(n)?(n>1e12?n:n*1000):NaN;
 const d=new Date(Number.isFinite(ms)?ms:String(v));
 return Number.isNaN(d.getTime())?null:d.toISOString();
};
/* 小红书笔记 id 的前 8 位就是发布时间的十六进制秒（实测 20 篇与接口 timestamp 逐条相等）。
   只用来补旧数据：早先存下来的来源只留了标题和链接，没有发布时间。 */
export function publishedAtFromUrl(url){
 const m=/^https?:\/\/(?:www\.)?xiaohongshu\.com\/explore\/([a-f0-9]{24})$/i.exec(String(url||''));
 if(!m)return null;
 const sec=Number.parseInt(m[1].slice(0,8),16);
 if(!(sec>1356998400))return null; // 2013 年以前不可能是笔记时间
 return new Date(sec*1000).toISOString();
}
function normalize(node,platform){
 const p=node.note_card||node.aweme_info||node;
 // A Douyin response nests music/author objects with numeric IDs too.
 // Only aweme_id identifies a work; generic IDs must never become posts.
 const id=String(platform==='douyin'?(p.aweme_id||''):(p.note_id||p.id||node.id||''));
 if(!validId(platform,id))return null;
 const title=str(p.title||p.display_title||p.desc,200),content=str(p.desc||p.content,12000);
 if(!title&&!content)return null;
 const stats=p.interact_info||p.statistics||p;
 return {platform,id,title,content,url:platform==='xiaohongshu'?`https://www.xiaohongshu.com/explore/${id}`:`https://www.douyin.com/video/${id}`,
  author:str(p.user?.nickname||p.author?.nickname,100),publishedAt:isoTime(p.timestamp??p.time??p.create_time),
  likes:count(stats.liked_count??stats.digg_count),collects:count(stats.collected_count??stats.collect_count),comments:count(stats.comment_count),
  queriedAt:new Date().toISOString()};
}
export function extractSocialPosts(data,platform){
 const out=new Map();let visited=0;
 function visit(n,depth=0){if(!n||typeof n!=='object'||depth>10||++visited>6000)return;
  const p=normalize(n,platform);if(p){const prior=out.get(p.id);if(!prior||p.content.length>prior.content.length)out.set(p.id,p);}
  for(const v of Object.values(n))if(v&&typeof v==='object')visit(v,depth+1);
 }
 visit(data);return [...out.values()];
}
/* 排序口径：先看时间，再看热度。
   旅行攻略是有保质期的 —— 三年前的排队时长、菜单价格、地铁口都会变。
   所以「三个月内」单独一档排前面；同一档里比热度（赞 + 收藏×2 + 评论）。
   三个月内不足六条时允许更早的补在后面，但那几条必须带着自己的发布时间被引用。
   没有发布时间的帖子不进「近期」档：不知道什么时候发的，就不能当成新的。 */
export const FRESH_DAYS=92;
export const hotScore=p=>(Number(p.likes)||0)+2*(Number(p.collects)||0)+(Number(p.comments)||0);
export function rankSocialPosts(posts,{now=Date.now(),freshDays=FRESH_DAYS}={}){
 const stamps=posts.map(p=>{
  const ms=p.publishedAt?Date.parse(p.publishedAt):NaN;
  const ageDays=Number.isFinite(ms)?Math.max(0,Math.floor((now-ms)/86400000)):null;
  return {post:p,ageDays,fresh:ageDays!=null&&ageDays<=freshDays,hot:hotScore(p)};
 });
 stamps.sort((a,b)=>Number(b.fresh)-Number(a.fresh)||b.hot-a.hot||(a.ageDays??1e9)-(b.ageDays??1e9));
 return stamps.map(({post,ageDays,fresh,hot})=>({...post,ageDays,fresh,hot}));
}
export function createSocialProvider({getKey,reserve=()=>{},fetchImpl=fetch,now=Date.now}){
 const cache=new Map();let cacheKey='';
 async function request(route,params,{post=false,signal}={}){
  const key=getKey();if(!key)throw fail('请先在个人 → AI 与地图设置中填写 TikHub API Token');
  signal?.throwIfAborted();
  if(key!==cacheKey){cache.clear();cacheKey=key;}
  const cacheId=JSON.stringify([route,params]),hit=cache.get(cacheId);
  if(hit&&hit.until>now())return structuredClone(hit.data);
  reserve(); // Counts attempts, including failures; never retries a paid request.
  const url=new URL(route,'https://api.tikhub.io');if(!post)for(const [k,v]of Object.entries(params))url.searchParams.set(k,String(v));
  try{
   const response=await fetchImpl(url,{method:post?'POST':'GET',redirect:'error',headers:{Authorization:`Bearer ${key}`,...(post?{'content-type':'application/json'}:{})},...(post?{body:JSON.stringify(params)}:{}),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(18000)]):AbortSignal.timeout(18000)});
   if(!response.ok)throw fail(response.status===401||response.status===403?'TikHub 令牌无效或接口权限不足':'TikHub 查询失败，请检查余额、权限或网络');
   const reader=response.body.getReader();let length=0;const chunks=[];
   while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>3_000_000){await reader.cancel();throw fail('TikHub 返回内容过大，本次未读取');}chunks.push(value);}
   const text=Buffer.concat(chunks).toString('utf8').split(key).join('[已隐藏]'),body=JSON.parse(text);
   if(body.code!=null&&Number(body.code)!==200||body.data?.success===false||Number(body.data?.status_code||0)!==0)throw fail('TikHub 未返回可用内容，请检查余额、权限或稍后重试');
   if(cache.size>=100)cache.delete(cache.keys().next().value);cache.set(cacheId,{data:body,until:now()+600000});return body;
  }catch(e){if(e.safeSocial)throw e;throw fail(signal?.aborted?'社交查询已停止':'TikHub 查询超时或返回格式异常，本次没有可用资料');}
 }
 async function search(platform,query,sort,signal){
  if(!routes[platform]||!query?.trim()||query.length>120||!['relevance','popular','recent'].includes(sort))throw fail('社交搜索参数无效');
  /* 上游就有时间窗，先用它把「两年前的爆款」挡在门外（实测两家都认：
     小红书 time_filter=一天内/一周内/半年内，抖音 publish_time=180 即半年）。
     没有「三个月」这一档，所以近三个月仍然靠下面 rankSocialPosts 分档。 */
  const base=platform==='xiaohongshu'?{keyword:query,page:1,sort_type:{relevance:'general',popular:'popularity_descending',recent:'time_descending'}[sort],note_type:'普通笔记',time_filter:'半年内',ai_mode:0}
   :{keyword:query,cursor:0,sort_type:{relevance:'0',popular:'1',recent:'2'}[sort],publish_time:'180',filter_duration:'0',content_type:'0',search_id:''};
  const r=await request(routes[platform].search,base,{post:platform==='douyin',signal});
  let posts=extractSocialPosts(r.data,platform);
  /* 半年内一条都没有，才退回不限 —— 宁可给一条两年前的并说清时间，也不要回「什么都没查到」。 */
  if(!posts.length){
   const loose=platform==='xiaohongshu'?{...base,time_filter:'不限'}:{...base,publish_time:'0'};
   const again=await request(routes[platform].search,loose,{post:platform==='douyin',signal});
   posts=extractSocialPosts(again.data,platform);
  }
  /* 取回 8 条之前先重排：三个月内的在前，同档按热度。上游的 sort_type 只决定「拿哪一批」，
     真正决定「先看哪一条」的是这里。 */
  return rankSocialPosts(posts,{now:now()}).slice(0,8).map(p=>({...p,content:p.content.slice(0,1500)}));
 }
 async function detail(platform,id,signal){
  if(!routes[platform]||!validId(platform,id))throw fail('帖子编号无效，请先搜索');
  const read=route=>request(route,platform==='xiaohongshu'?{note_id:id}:{aweme_id:id,need_anchor_info:false},{signal})
   .then(r=>extractSocialPosts(r.data,platform).find(p=>p.id===id));
  let p=await read(routes[platform].detail);
  /* 小红书的图文和视频是两个详情接口，正文常常只落在其中一半：
     实测一篇视频笔记，图文接口给 193 字、视频接口给 214 字；也有视频笔记图文接口什么都回不出。
     所以「一篇都没拿到」时再问视频那一半 —— 一次都读不到多半是接口选错，不是这篇不能读。
     只在真读不到时才多花这一次，凭「正文太短」去猜会白敲一次门。 */
  if(platform==='xiaohongshu'&&routes[platform].video&&!p){
   p=await read(routes[platform].video).catch(()=>null);
  }
  if(!p)throw fail('未取得这篇帖子的正文，可能已失效或暂不可访问');return p;
 }
 async function test(signal){const r=await request('/api/v1/tikhub/user/get_user_info',{}, {signal});if(!r.api_key_data||r.user_data?.is_active===false||r.user_data?.account_disabled===true)throw fail('TikHub 令牌或账号不可用');return {ok:true,message:'TikHub 账号连接成功。搜索与正文接口需在开启“查社交攻略”后实际验证。'};}
 return {search,detail,test};
}
