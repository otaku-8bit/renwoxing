import test from 'node:test';
import assert from 'node:assert/strict';
import {createSocialProvider,extractSocialPosts,publishedAtFromUrl,rankSocialPosts} from '../lib/agent/social.js';
import {createTravelTools} from '../lib/agent/tools.js';
import {createAgentConfig} from '../lib/agent/config.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const id='000000000000000000001003',dy='0000000000000001004';
const post={id,title:'杭州江苏菜',desc:'推荐菜：测试菜。此为测试数据',user:{nickname:'测试作者'},interact_info:{liked_count:'22'}};
const response=data=>new Response(JSON.stringify({code:200,data}),{headers:{'content-type':'application/json'}});
test('Social: two platforms normalize nested results, skip unrelated IDs and preserve text',()=>{
 const posts=extractSocialPosts({data:{items:[{id,note_card:{...post,id:undefined}},post,{id:'not-poi',title:'忽略'}]}},'xiaohongshu');
 assert.equal(posts.length,1);assert.match(posts[0].content,/测试菜/);assert.equal(posts[0].likes,22);
 const d=extractSocialPosts({business_data:[{data:{aweme_info:{aweme_id:dy,desc:'测试抖音',statistics:{digg_count:10},music:{id:'0000000000000001005',title:'Yesterday’s Dream'},author:{id:'0000000000000001006',desc:'作者介绍'}}}}]},'douyin');
 assert.equal(d.length,1);assert.equal(d[0].id,dy);assert.equal(d[0].likes,10);
});
test('Social: fixed origins, POST search, no redirects/retries, cache and token rotation',async()=>{
 const calls=[];let reserved=0,key='test-token';
 const p=createSocialProvider({getKey:()=>key,reserve:()=>reserved++,fetchImpl:async(url,options)=>{calls.push({url,options});return response({items:[post]});}});
 await p.search('xiaohongshu','杭州 江苏菜','popular');await p.search('xiaohongshu','杭州 江苏菜','popular');assert.equal(reserved,1);
 assert.equal(calls[0].url.origin,'https://api.tikhub.io');assert.equal(calls[0].options.redirect,'error');assert.equal(calls[0].url.searchParams.get('sort_type'),'popularity_descending');assert.equal(calls[0].url.searchParams.get('time_filter'),'半年内','先用上游的时间窗挡掉陈年爆款');assert.equal(calls[0].options.headers.Authorization,'Bearer test-token');assert.ok(!calls[0].url.href.includes(key));
 /* 这份 fixture 的抖音返回解析不出作品 → 空结果会退回不限再查一次，所以这里是两次调用。 */
 await p.search('douyin','杭州 江苏菜','recent');assert.equal(calls[1].options.method,'POST');assert.equal(JSON.parse(calls[1].options.body).sort_type,'2');assert.equal(JSON.parse(calls[1].options.body).publish_time,'180');assert.equal(JSON.parse(calls[2].options.body).publish_time,'0');assert.equal(reserved,3);
 key='rotated-token';await p.search('xiaohongshu','杭州 江苏菜','popular');assert.equal(reserved,4);
 await assert.rejects(()=>p.detail('xiaohongshu','../escape'),/编号/);assert.equal(reserved,4,'编号不合法不该花掉一次付费调用');
});
test('Social: no key, upstream secret errors, cancellation and missing body fail safely',async()=>{
 let count=0;const p=createSocialProvider({getKey:()=>'',fetchImpl:async()=>{count++;}});await assert.rejects(()=>p.search('xiaohongshu','菜','relevance'),/填写/);assert.equal(count,0);
 const bad=createSocialProvider({getKey:()=> 'secret-fixture',fetchImpl:async()=>{count++;throw Error('secret-fixture');}});await assert.rejects(()=>bad.search('douyin','菜','relevance'),e=>!e.message.includes('secret-fixture'));assert.equal(count,1);
 const empty=createSocialProvider({getKey:()=> 'key',fetchImpl:async()=>response({})});await assert.rejects(()=>empty.detail('xiaohongshu',id),/未取得/);
 const controller=new AbortController();controller.abort();await assert.rejects(()=>bad.search('douyin','菜','relevance',controller.signal));assert.equal(count,1);
});
test('Social: tool authorization gate, per-turn budgets, source provenance, no POI injection',async()=>{
 const plan={request:{date:'2026-10-06',endDate:'2026-10-06',origin:{id:'origin'}},workspace:{days:[{date:'2026-10-06',items:[]}],pool:[]}},session={candidates:{},sources:[]};
 const base={plan,session,provider:{},onEvent:()=>{}};assert.equal(createTravelTools(base).search_social_posts,undefined);
 let searches=0,details=0;const social={search:async()=>{searches++;return [{...post,platform:'xiaohongshu',url:'https://www.xiaohongshu.com/explore/'+id}];},detail:async()=>{details++;return {...post,platform:'xiaohongshu',url:'https://www.xiaohongshu.com/explore/'+id};}};
 const tools=createTravelTools({...base,social});assert.match((await tools.read_social_post.execute({platform:'xiaohongshu',id})).error,/先搜索|已搜索/);
 for(let i=0;i<3;i++)await tools.search_social_posts.execute({platform:'xiaohongshu',query:'杭州 江苏菜',sort:'relevance'});assert.equal(searches,2);
 for(let i=0;i<4;i++)await tools.read_social_post.execute({platform:'xiaohongshu',id});assert.equal(details,3);assert.equal(session.sources.length,1);assert.deepEqual(session.candidates,{});
});
test('Social: TikHub secret persists without echo; blank preserves and explicit clear works',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'social-config-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const c=createAgentConfig(dir,{});
 const r=c.update({tikhubKey:'private-tikhub-token'});assert.equal(r.configured.tikhubKey,true);assert.ok(!JSON.stringify(r).includes('private-tikhub-token'));
 c.update({tikhubKey:''});assert.equal(c.get().tikhubKey,'private-tikhub-token');assert.equal(fs.statSync(path.join(dir,'agent-settings.json')).mode&0o777,0o600);
 c.update({clearSecrets:['tikhubKey']});assert.equal(c.get().tikhubKey,'');
});
test('Social: 来源记的是帖子发布时间，不是查询时间；拿不到就留空',async()=>{
 // 小红书 app_v2 给 timestamp（秒），抖音给 create_time（秒）；毫秒按量级认
 const xhs=extractSocialPosts({items:[{note:{id:'6955b9000000000000001007',title:'广州天河咖啡',desc:'正文',timestamp:1767225600}}]},'xiaohongshu');
 assert.equal(xhs[0].publishedAt,new Date(1767225600*1000).toISOString());
 const dyPost=extractSocialPosts({aweme_info:{aweme_id:dy,desc:'抖音正文',create_time:1783085221}},'douyin');
 assert.equal(dyPost[0].publishedAt,new Date(1783085221*1000).toISOString());
 const msPost=extractSocialPosts({note_card:{id:'000000000000000000001008',title:'毫秒时间',time:1783094872000}},'xiaohongshu');
 assert.equal(msPost[0].publishedAt,new Date(1783094872000).toISOString());
 const none=extractSocialPosts({note_card:{id:'000000000000000000001008',title:'没有时间'}},'xiaohongshu');
 assert.equal(none[0].publishedAt,null);
 // 旧数据只存了链接：小红书 id 前八位就是发布时间的十六进制秒
 assert.equal(publishedAtFromUrl('https://www.xiaohongshu.com/explore/6955b9000000000000001007'),new Date(1767225600*1000).toISOString());
 assert.equal(publishedAtFromUrl('https://www.douyin.com/video/'+dy),null);
 assert.equal(publishedAtFromUrl('https://example.com/explore/6955b9000000000000001007'),null);
 // 工具落来源时带上发布时间，并且不再把查询时间当成展示时间
 const plan={request:{date:'2026-10-06',endDate:'2026-10-06',origin:{id:'origin'}},workspace:{days:[{date:'2026-10-06',items:[]}],pool:[]}};
 const session={candidates:{},sources:[]};const url='https://www.xiaohongshu.com/explore/6955b9000000000000001007';
 const social={search:async()=>[{platform:'xiaohongshu',id:'6955b9000000000000001007',title:'广州天河咖啡',url,queriedAt:'2026-01-02T12:00:00.000Z'}]};
 const tools=createTravelTools({plan,session,provider:{},social,onEvent:()=>{}});
 await tools.search_social_posts.execute({platform:'xiaohongshu',query:'广州 咖啡',sort:'relevance'});
 assert.equal(session.sources.length,1);
 assert.equal(session.sources[0].publishedAt,new Date(1767225600*1000).toISOString());
 assert.equal(session.sources[0].queriedAt,'2026-01-02T12:00:00.000Z');
});

test('Social: 三个月内的排前面，同档按热度；没有发布时间的排最后',()=>{
 const NOW=Date.parse('2026-10-31T00:00:00Z');
 const days=n=>new Date(NOW-n*86400000).toISOString();
 const posts=[
  {id:'old-hit',title:'两年前的爆款',content:'x',publishedAt:days(700),likes:9000,collects:4000,comments:800},
  {id:'month',title:'上个月的普通帖',content:'x',publishedAt:days(30),likes:20,collects:3,comments:2},
  {id:'week',title:'上周的还行',content:'x',publishedAt:days(7),likes:300,collects:120,comments:40},
  {id:'nodate',title:'没有时间',content:'x',publishedAt:null,likes:5000,collects:0,comments:0}
 ];
 const ranked=rankSocialPosts(posts,{now:NOW});
 assert.deepEqual(ranked.map(p=>p.id),['week','month','old-hit','nodate'],'先看时间再看热度：两年前的爆款排不到前面');
 assert.equal(ranked[0].fresh,true);assert.equal(ranked[0].ageDays,7);
 assert.equal(ranked[1].fresh,true);
 assert.equal(ranked[2].fresh,false);
 assert.equal(ranked[3].fresh,false,'不知道什么时候发的，不能当成新的');
 assert.equal(ranked[0].hot,300+120*2+40,'赞 + 收藏×2 + 评论');
 assert.equal(rankSocialPosts([{id:'edge',publishedAt:days(93)}],{now:NOW})[0].fresh,false,'第 93 天就不算三个月内');
 assert.equal(rankSocialPosts([{id:'edge',publishedAt:days(92)}],{now:NOW})[0].fresh,true);
});
test('Social: 上游把两年前的爆款排在第一，取回后也要先给三个月内的',async()=>{
 const NOW=Date.parse('2026-10-31T00:00:00Z');
 const days=n=>new Date(NOW-n*86400000).toISOString();
 const a='000000000000000000001009',b='000000000000000000001010',c='000000000000000000001011';
 const note=(id,title,ageDays,likes)=>({note:{id,title,desc:'正文',timestamp:Math.floor(Date.parse(days(ageDays))/1000),interact_info:{liked_count:String(likes),collected_count:'0',comment_count:'0'}}});
 const p=createSocialProvider({getKey:()=>'k',now:()=>NOW,fetchImpl:async()=>response({items:[note(a,'两年前爆款',700,9000),note(b,'上个月',30,10),note(c,'上周',7,50)]})});
 const list=await p.search('xiaohongshu','广州 咖啡','relevance');
 assert.deepEqual(list.map(x=>x.id),[c,b,a]);
 assert.equal(list[0].fresh,true);assert.equal(list[2].fresh,false);
});
test('Social: 工具结果里说清楚排序口径，模型才知道「最近」指什么',async()=>{
 const plan={request:{date:'2026-11-02',endDate:'2026-11-02',origin:{id:'origin'}},workspace:{days:[{date:'2026-11-02',items:[]}],pool:[]}},session={candidates:{},sources:[]};
 const social={search:async()=>[{...post,platform:'xiaohongshu',url:'https://www.xiaohongshu.com/explore/'+id,fresh:true,ageDays:7}],detail:async()=>({})};
 const tools=createTravelTools({plan,session,provider:{},social,onEvent:()=>{}});
 const r=await tools.search_social_posts.execute({platform:'xiaohongshu',query:'杭州 江苏菜',sort:'relevance'});
 assert.match(r.notice,/三个月内优先/);
 assert.match(r.notice,/1 条在三个月内/);
 assert.match(tools.search_social_posts.description,/三个月内优先/);
});

test('Social: 半年内一条都没有时才退回不限，且只多花一次调用',async()=>{
 let calls=0,usedFilter='';
 const id2='000000000000000000001012';
 const p=createSocialProvider({getKey:()=>'k',now:()=>Date.parse('2026-10-31T00:00:00Z'),fetchImpl:async url=>{
  calls++;usedFilter=url.searchParams.get('time_filter');
  // 第一次（半年内）刻意返回空，模拟小众地点没有近期帖子
  return usedFilter==='半年内'?response({items:[]}):response({items:[{note:{id:id2,title:'三年前的店',desc:'正文',timestamp:Math.floor(Date.parse('2023-06-01T00:00:00Z')/1000),interact_info:{liked_count:'900'}}}]});
 }});
 const list=await p.search('xiaohongshu','广州 老字号','relevance');
 assert.equal(calls,2);
 assert.deepEqual([usedFilter],['不限'],'第二次要放宽时间窗');
 assert.equal(list.length,1);
 assert.equal(list[0].fresh,false,'三年前的帖子必须标成不新，正文引用时要说清时间');
});
