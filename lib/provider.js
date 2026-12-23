import {routeDetails} from './route-details.js';
import {selectTransit,transitPreference as normalizePreference,transitStrategy,transitSeconds,transitFee} from './route-preference.js';
import { env as processEnv } from '#runtime';
import { samplePlaces, haversine } from './places.js';
import { httpsPhoto, poiPhotoUrls } from './photo-url.js';
import { cityKey } from './stamps.js';
import {tieredShuffle,RATING_FLOOR,FOOD_FLOOR} from './rating-tiers.js';
import {dropReason,isSubSpot} from './poi-filter.js';
import {themeFit} from './theme-fit.js';
import {offlineDistricts} from './regions.js';

const endpoint='https://restapi.amap.com/v5';
const categoryTypes={coffee:'050500',exhibition:'140100',dinner:'050000',walk:'110101',activity:'110000|080000'};
function inferCategory(p) {
  const code=String(p.typecode||'');
  if(code.startsWith('0505'))return 'coffee';
  if(code.startsWith('05'))return 'dinner';
  if(code.startsWith('1101'))return 'walk';
  if(code.startsWith('14'))return 'exhibition';
  // 部分详情缺分类码，但高德仍给了分类层级。只认餐饮大类，不能凭店名猜。
  if(!code&&typeof p.type==='string'){
    const [group,...types]=p.type.split(';').map(value=>value.trim());
    if(group==='餐饮服务')return types.some(type=>/咖啡厅|咖啡馆/.test(type))?'coffee':'dinner';
  }
  return 'activity';
}
const terms={coffee:'咖啡馆',exhibition:'美术馆',dinner:'餐厅',walk:'公园'};

// 高德免费版有「每秒请求数」上限（QPS≈10，企业版≈50），而且**同一个 Key 的所有调用方共用**。
// 本地只有日/月总量预算、没有按秒节流，所以快速连打（例如按类别连续发附近搜索）会撞墙，
// 高德回 CUQPS_HAS_EXCEEDED_THE_LIMIT —— 阈值内的请求其实是正常的，等几十秒自恢复。
// 这里做两件事：①所有服务端高德请求排队，间隔不小于 160ms（≈6 次/秒）；②撞到频率限制时退避重试。
const MIN_GAP_MS=160;
let requestGate=Promise.resolve(),lastCallAt=0;
function throttle(){
  requestGate=requestGate.then(async()=>{const wait=MIN_GAP_MS-(Date.now()-lastCallAt);if(wait>0)await new Promise(r=>setTimeout(r,wait));lastCallAt=Date.now();});
  return requestGate;
}
const friendlyInfo={
  CUQPS_HAS_EXCEEDED_THE_LIMIT:'地图服务请求过于频繁，请稍等几秒再试',
  USER_DAILY_QUERY_OVER_LIMIT:'今天的地图服务额度已用完，明天会自动恢复',
  DAILY_QUERY_OVER_LIMIT:'今天的地图服务额度已用完，明天会自动恢复',
  INVALID_USER_KEY:'地图密钥无效或未授权，请在「设置」里检查',
  INVALID_USER_SCODE:'地图密钥的安全校验失败，请在「设置」里检查',
  USERKEY_PLAT_NOMATCH:'这把 Key 的平台选错了 —— 回高德控制台把它的「服务平台」改成 Web 服务',
  SERVICE_NOT_AVAILABLE:'地图服务暂时不可用，请稍后再试'
};
const isQpsInfo=info=>/CUQPS_HAS_EXCEEDED|QPS|FREQUENT/i.test(String(info||''));
export const friendlyMessage=info=>friendlyInfo[String(info||'').trim()]||`地图服务拒绝请求（${String(info||'未知错误').trim()}）`;

export function createProvider({key=processEnv.AMAP_WEB_KEY, fetcher=fetch, record=()=>{}, allow=()=>{}, transitPreference='fastest'}={}) {
  const defaultPreference=normalizePreference(transitPreference);
  const live=Boolean(key);
  const mode=live?'amap':'sample';
  async function request(path,params,kind,base=endpoint) {
    if(!key) throw new Error('缺少高德 Web 服务 Key');
    const url=new URL(base+path);
    const reservation=allow(kind,url.pathname);
    for(const [name,value] of Object.entries({...params,key})) url.searchParams.set(name,String(value));
    const started=Date.now();
    try {
      // 频率超限是瞬时的：退避重试一次通常就成，不该把英文错误码直接甩给用户。
      for(let attempt=0;;attempt++){
        await throttle();
        const response=await fetcher(url,{signal:AbortSignal.timeout(6500)});
        if(!response.ok) throw new Error(`地图服务 HTTP ${response.status}`);
        const data=await response.json();
        if(data.status==='1'){record({kind,reservation,ok:true,elapsed:Date.now()-started});return data;}
        const info=data.info||data.infocode||'';
        if(isQpsInfo(info)&&attempt<2){await new Promise(r=>setTimeout(r,700*(attempt+1)));continue;}
        throw new Error(friendlyMessage(info));
      }
    } catch(error) {
      record({kind,reservation,ok:false,elapsed:Date.now()-started});
      throw error;
    }
  }
  function normalize(p,category) {
    const location=String(p.location||'').split(',').map(Number);
    if(location.length!==2||location.some(x=>!Number.isFinite(x))) return null;
    const cost=Number(p.business?.cost);
    // 门店电话和每周营业描述仅作参考，不能替代当日营业证明或地点中心坐标。
    const info=value=>typeof value==='string'?value.trim().slice(0,300):'';
    const phone=info(p.business?.tel),weeklyHours=info(p.business?.opentime_week);
    const entrance=info(p.navi?.entr_location).split(',').map(value=>/^-?\d+(?:\.\d+)?$/.test(value.trim())?Number(value):NaN);
    const hasEntrance=entrance.length===2&&entrance.every((v,i)=>Number.isFinite(v)&&Math.abs(v)<=(i?90:180));
    return {
      id:String(p.id),name:String(p.name),category:category&&category!=='origin'?category:inferCategory(p),location,
      typeLabel:typeof p.type==='string'?p.type.split(';').filter(Boolean).join(' · '):'',
      /* 高德自己的分类码（六位）。typeLabel 是给人看的展示串，判断类别要用这个码 ——
         它至少能分清博物馆、图书馆、寺庙道观、公园，比按名字猜准。 */
      typecode:typeof p.typecode==='string'?p.typecode:'',
      /* 原来只留 https 的图，结果把 store.is.autonavi.com 那一整床（只给 http）全扔了 ——
         12 处景点里 7 处一张都进不来。统一升到 https，见 lib/photo-url.js。 */
      photos:(Array.isArray(p.photos)?p.photos:[]).map(photo=>({url:httpsPhoto(photo?.url),title:typeof photo.title==='string'?photo.title:''})).filter(photo=>photo.url).slice(0,4),
      address:typeof p.address==='string'?p.address:'地址待核实',
      citycode:typeof p.citycode==='string'?p.citycode:'',adcode:String(p.adcode||''),pcode:String(p.pcode||''),province:p.pname||'',city:p.cityname||'',district:p.adname||'',
      ...(phone?{phone}:{}),...(weeklyHours?{weeklyHours}:{}),...(hasEntrance?{entranceLocation:entrance}:{}),
      hours:p.business?.opentime_today||null,
      hoursDate:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),
      costPerPerson:Number.isFinite(cost)&&cost>0?cost:null,
      /* 评分和「亮点标签」（5A景区、世界遗产…）。灵感页的「线上灵感」靠这两件
         说明「为什么这是经典」—— 那里没有原文可以引，只有高德自己给的事实。 */
      rating:Number.isFinite(Number(p.business?.rating))&&Number(p.business.rating)>0?Number(p.business.rating):null,
      keytag:Array.isArray(p.business?.keytag)?p.business.keytag.filter(Boolean).join(' · '):(typeof p.business?.keytag==='string'?p.business.keytag:''),
      source:'amap', fetchedAt:new Date().toISOString()
    };
  }
  async function search(query,category,city='广州',limit=5,district='') {
    if(!live) {
      if(!['广州','广州市'].includes(city.trim())||(district&&district!=='440106'))return [];
      const q=String(query||'').trim();
      return samplePlaces.filter(p=>(!category||category==='origin'||p.category===category)&&(!q||p.name.includes(q)||p.address.includes(q))).slice(0,limit).map(p=>({...p,source:'sample',adcode:'440106',pcode:'440000',province:'广东省',city:'广州市',district:'天河区'}));
    }
    // 出发点第 4 级会传入 district，必须严格限制在该区县内（city_limit=true）。
    // 添加/替换地点只传 city，此时 region 仅作召回加权，允许跨省结果（city_limit=false，官方默认值）。
    const strict=Boolean(district),keywords=query||terms[category]||'地标';
    const placeText=region=>({keywords,...(region?{region}:{}),city_limit:String(strict),show_fields:'business,photos,navi',page_size:Math.min(limit,25)});
    let data=await request('/place/text',placeText(district||city),'search');
    // region 只是"召回权重"：小城市里可能因此漏掉外省的同名地点（实测「黄山市 + 万达广场」返回 0 条）。
    // 放宽模式下若空结果，去掉 region 按全国再查一次，保证真的能跨省添加。
    if(!strict&&!(data.pois||[]).length)data=await request('/place/text',placeText(''),'search');
    return (data.pois||[]).map(p=>normalize(p,category||'origin')).filter(p=>p&&(!district||p.adcode===district)).slice(0,limit);
  }
  async function placeById(id,options={}){
    if(!live){const p=samplePlaces.find(p=>p.id===id);return p?{...p,source:'sample',adcode:'440106',pcode:'440000',province:'广东省',city:'广州市',district:'天河区'}:null;}
    const data=await request('/place/detail',{id,show_fields:options?.includeNavigation?'business,photos,navi':'business,photos'},'search');
    const p=(data.pois||[]).find(p=>String(p.id)===id);return p?normalize(p,'origin'):null;
  }
  async function districts(code='100000') {
    /* 服务端拿不到行政区划时（没 Key、Key 平台选错、断网、额度用完）别再只回
       一条「广东省」—— 那会让「活动区域」永远停在广东。内置表兜住全国。 */
    const fallback=offlineDistricts(code);
    if(!live)return fallback;
    try{
      const data=await request('/config/district',{keywords:code,subdistrict:1,extensions:'base'},'search','https://restapi.amap.com/v3');
      const items=(data.districts?.[0]?.districts||[]).map(p=>({name:p.name,adcode:p.adcode,level:p.level,...(p.center?{center:p.center}:{}),...(typeof p.citycode==='string'?{citycode:p.citycode}:{})}));
      return items.length?items:fallback;
    }catch(error){if(fallback.length)return fallback;throw error;}
  }
  async function nearby(origin,maxDistanceKm,category=null,limit=12) {
    const radius=Number(maxDistanceKm);
    if(!Number.isFinite(radius)||radius<1||radius>50)throw new Error('最远出行距离需为 1～50 公里');
    if(!Array.isArray(origin?.location)||origin.location.length!==2||origin.location.some((v,i)=>!Number.isFinite(v)||Math.abs(v)>(i?90:180)))throw new Error('请选择有效的具体出发地点');
    let items;
    const categories=String(category||'').split('|').filter(Boolean);
    /* 也认六位类别码（例如 100100 = 宾馆酒店）。「换一处」要的是同一类地方，
       而 lodging / activity 这种排程用的粗类目分不出来 —— 高德会把青旅算成 activity，
       附近搜索就退回「科教文化 + 体育休闲」，备选里出现教堂和健身房。 */
    const rawTypes=categories.filter(code=>/^\d{6}$/.test(code)),keys=categories.filter(code=>!/^\d{6}$/.test(code));
    if(!live)items=samplePlaces.filter(p=>categories.length?categories.includes(p.category):p.category!=='origin').map(p=>({...p,source:'sample',adcode:'440106',pcode:'440000',province:'广东省',city:'广州市',district:'天河区'}));
    else {
      const params={location:origin.location.join(','),radius:Math.round(radius*1000),sortrule:'weight',page_size:Math.min(limit,25),show_fields:'business,photos,navi'};
      const types=[...keys.map(key=>categoryTypes[key]).filter(Boolean),...rawTypes];
      params.types=types.length?types.join('|'):'050000|110000|140100|080000';
      const data=await request('/place/around',params,'search');
      /* 只有「按一个已知类目查」时才把类目写死；按类别码查时让 normalize 自己认，
         否则 category 会被写成 '100100' 这种码，跟着地点进到行程里。 */
      const forced=keys.length===1&&!rawTypes.length?keys[0]:null;
      items=(data.pois||[]).map(p=>normalize(p,forced)).filter(Boolean);
    }
    return items.map(p=>({...p,distanceKm:haversine(origin.location,p.location)})).filter(p=>p.id!==origin.id&&p.distanceKm<=radius).slice(0,limit);
  }
  async function route(a,b,transport='walking',date,time,preference=defaultPreference) {
    if(!a?.location||!b?.location) throw new Error('路线缺少地点坐标');
    if(!live) {
      const km=haversine(a.location,b.location);
      const speed={walking:4,bicycling:12,transit:12,driving:22,taxi:22}[transport]||4;
      return {minutes:Math.max(5,Math.ceil(km/speed*60)+(transport==='transit'?8:0)),distanceKm:+km.toFixed(2),source:'sample',fare:transport==='walking'?0:transport==='transit'?3:null};
    }
    const transit=transport==='transit', type=transit?'transit/integrated':(transport==='taxi'?'driving':transport);
    const params={origin:a.location.join(','),destination:b.location.join(','),show_fields:'cost,polyline'};
    if(transit) {
      if(!/^\d{3,4}$/.test(a.citycode||'')||!/^\d{3,4}$/.test(b.citycode||''))throw Object.assign(new Error('公交查询缺少起终点城市信息，请重新选择地图地点'),{safeMap:true});
      params.city1=a.citycode;params.city2=b.citycode;params.strategy=transitStrategy(preference);
      if(a.adcode)params.ad1=a.adcode;if(b.adcode)params.ad2=b.adcode;
      if(date)params.date=date;if(time)params.time=time.replace(':','-');
    }
    const data=await request('/direction/'+type,params,'route');
    const path=transit?selectTransit(data.route?.transits,preference):data.route?.paths?.[0];
    /* 公交模式下「两点只隔一两百米」时高德一定不给方案（没人会为这段路去坐车）。
       以前这会被判成「通勤时间待填写」，再往上就是 unknownTravel → 整趟行程 infeasible
       → 连「开始出行」都不给点。改成用真实步行路线兜底，并如实把这段的交通方式改成步行。
       判据用高德自己报的路段距离（route.distance），不自己估。 */
    if(!path&&transit){
      const meters=Number(data.route?.distance);
      if(Number.isFinite(meters)&&meters>0&&meters<=1000){
        const walk=await request('/direction/walking',{origin:params.origin,destination:params.destination,show_fields:'cost,polyline'},'route');
        const walkPath=walk.route?.paths?.[0], walkSeconds=Number(walkPath?.cost?.duration??walkPath?.duration);
        if(walkPath&&Number.isFinite(walkSeconds)&&walkSeconds>0){
          return {minutes:Math.ceil(walkSeconds/60),distanceKm:Number(walkPath.distance||0)/1000,source:'amap',fetchedAt:new Date().toISOString(),transport:'walking',switchedFrom:'transit',geometry:routeGeometry(walkPath),details:routeDetails(walkPath,'walking'),fare:0};
        }
      }
    }
    if(!path)throw Object.assign(new Error(transit?'高德未返回此路段的公交方案，可重试或选择其他交通方式':'高德未返回此路段的路线方案，可重试或选择其他交通方式'),{safeMap:true});
    const seconds=transit?transitSeconds(path):Number(path.cost?.duration??path.duration);
    const geometry=routeGeometry(path);
    if(!Number.isFinite(seconds)||seconds<=0) throw Object.assign(new Error('高德已返回路线，但缺少可用耗时，可重试或手动填写'),{safeMap:true});
    const fee=transit?transitFee(path):transport==='taxi'?Number(data.route?.cost?.taxi_fee):transport==='walking'?0:null;
    return {minutes:Math.ceil(seconds/60),distanceKm:Number(path.distance||0)/1000,source:'amap',fetchedAt:new Date().toISOString(),geometry,details:routeDetails(path,transport,preference),fare:Number.isFinite(fee)&&fee>=0?fee:null};
  }
  /* 坐标反查是哪座城。目前只有一个用处：灵感页想知道「我人在哪座城」，
     好把本地的那批收藏排在前面。所以只取 city / province / district，不要地址串。
     逆地理按次计费（归 lbs 那本账），所以调用方必须先拿到用户明确给的坐标 ——
     不要在页面加载时就问一遍，那是替用户花钱。 */
  async function reverseCity(location) {
    const [lng,lat]=Array.isArray(location)?location.map(Number):[];
    if(!Number.isFinite(lng)||!Number.isFinite(lat)||Math.abs(lng)>180||Math.abs(lat)>90)throw new Error('坐标不可用');
    if(!live)return {city:'广州市',province:'广东省',district:'天河区'};
    const data=await request('/geocode/regeo',{location:`${lng},${lat}`,extensions:'base'},'lbs','https://restapi.amap.com/v3');
    const part=data.regeocode?.addressComponent;
    if(!part)throw new Error('高德没有返回这一处的行政区');
    /* 直辖市（北京/上海/天津/重庆）的 city 字段是空数组，真名在 province 里 ——
       直接取 city 会让「在北京」的人永远判不出本地。 */
    const city=typeof part.city==='string'&&part.city?part.city:(typeof part.province==='string'&&part.province?part.province:'');
    return {city,province:typeof part.province==='string'?part.province:'',district:typeof part.district==='string'?part.district:''};
  }
  /* 灵感页的「线上灵感」：一座城的经典去处。
     为什么不用 around 按权重搜 —— 实测 around 无论 sortrule 传什么都按距离排，
     半径 50 公里里全是身边的小公园（CBD公园、采荷公园…），灵隐寺一次都没出来。
     经典只在按名字/类型匹配的 text 搜索里：换一个类型词结果就换一批人，
     所以这里一次只搜一个词，词由调用方轮换（换一批 = 下一个词 = 一次计费）。 */
  async function classics(city,theme,options={}) {
    const region=String(city||'').trim().slice(0,20);
    if(!region)throw Object.assign(new Error('先选一座城'),{status:400});
    /* 「这一批是哪个词、第几页」：调用方算好了就直接用，别在这里重算一遍。
       以前这里只收 served / pages，再交给 pickClassic 算 —— 而 server 那边算完之后
       只把 theme 和 page 传进来（served / pages 是空），这里拿着空 pages 重新算，
       得到的一定是「这个词的第 1 页」。结果就是：游标在前进、词在轮换，
       但每个词永远只给第 1 页 —— 一圈七批之后回头，还是同样的七页内容。
       人看到的就是「一直在推相同的东西」，而五页的池子实际只用了第一页。 */
    const wanted=Math.max(Math.floor(Number(options.page))||0,0);
    const picked=wanted>0
      ? (()=>{
          const word=classicThemes.includes(theme)?theme:classicThemes[0];
          const page=Math.min(wanted,CLASSIC_PAGES);
          const index=classicThemes.indexOf(word);
          const base=options.pages&&typeof options.pages==='object'?options.pages:{};
          return {
            theme:word,
            page,
            next:classicThemes[(index+1)%classicThemes.length],
            move:{served:(page-1)*classicThemes.length+index+1,pages:{...base,[word]:page}}
          };
        })()
      : pickClassic(theme,{served:options.served,pages:options.pages});
    if(!picked)return {theme:'',next:'',page:1,city:region,items:[],done:true,move:{served:0,pages:{}},mode:live?'amap':'sample'};
    const page=picked.page;
    const word=picked.theme,next=picked.next;
    const food=isFoodTheme(word);
    if(!live)return {theme:word,next,page,city:region,items:[],move:picked.move,mode:'sample'};
    const data=await request('/place/text',{keywords:word,region,city_limit:'true',show_fields:'business,photos',page_size:25,page_num:page},'search');
    const pois=(data.pois||[]).map(p=>normalize(p,'origin')).filter(Boolean);
    /* 高德会连同「灵隐寺-道济禅师殿」「雷峰塔景区雷峰塔」一起给回来 —— 同一处的门、殿、塔。
       判据在 lib/poi-filter.js（前缀更长、横线前面够长），跟「换一处」那边用的是同一套。 */
    const names=pois.map(p=>p.name);
    const top=pois.filter(p=>!isSubSpot(p.name,names));
    /* 看的看类型码 11 / 14 里那三个馆，吃的看 05 的二级码 —— 判断在 poi-filter 里，
       白名单 + 名字硬规则 + 子点位 + 有没有实景图，四关一起过。
       评分门槛从 4.3 放到 3.5、再收到 3.8（RATING_FLOOR），但**不是随便放**：
       4.5 以上、4.0~4.4、3.8~3.9 分三层，排的时候按权重抽，高分先出、低分偶尔露一面。
       老实现一刀切 4.3，等于把 4.0~4.3 那一大批（杭州「名胜古迹」9 页里 100 多处）
       全扔了 —— 池子小到只剩一百多处，人一眼就看出「杭州怎么可能就这么点」。

       吃的那一类走另一套门槛：类型码 05 的**二级码**（中餐厅 0501、外国餐厅 0502、
       快餐厅 0503、休闲餐饮 0504、茶艺馆 0506…），评分要 4.3 且必须有人均。
       两处都是被实测逼出来的 —— 餐饮评分全挤在 4.6~4.9（杭州「杭帮菜」25 条里
       6 条 4.9、14 条 4.7、6 条 4.6），拿景点的门槛去筛等于没筛；
       而没有人均的餐厅说不清是哪一档，卡上那句事实就空了，不如不出现。
       类型码要写到二级：`050000` 那个大类兜底码实测会混进「明日宾馆」
       「银龙坞山庄」这种酒店民宿 —— 它们本来是住宿，却挂在餐饮大类底下。 */
    const floor=food?FOOD_FLOOR:RATING_FLOOR;
    const seen=new Set(),items=[];
    /* region 只影响召回权重，不管范围：打错一个城名，高德不报错，直接给全国的结果 ——
       实测「不存在城」搜出来的是北京的天坛，落到界面上就成了「不存在城的经典去处」。
       所以按 cityname 认一遍。cityname 为空的（跨省大景区偶尔这样）不判，留着。 */
    const want=cityKey(region);
    /* 高德这一页里真正属于这座城的有几处。0 而 rawCount>0 = 城名打错了 ——
       界面据此说「高德没认出这座城」，而不是「这座城没有这一类的地方」。 */
    const cityMatched=pois.filter(poi=>!poi.city||cityKey(poi.city)===want).length;
    for(const poi of top){
      if(seen.has(poi.id))continue;
      if(dropReason(poi,{food,names,theme:word}))continue;
      /* 词是召回用的，不是分类：搜「古镇」会给千岛湖、瑶琳仙境。
         这一批既然叫「古镇」，就得真的是古镇（判据见 lib/theme-fit.js）。 */
      if(!themeFit(word,poi))continue;
      if(poi.city&&cityKey(poi.city)!==want)continue;
      if(food){
        if(poi.rating===null||poi.rating<floor)continue;
        if(!(poi.costPerPerson>0))continue;
      }else if(poi.rating!==null&&poi.rating<floor)continue;
      seen.add(poi.id);
      const card=onlineCard(poi,food);
      if(card.photo)items.push(card);
    }
    return {theme:word,next,page,city:region,items,move:picked.move,mode:'amap',
      /* 高德这一页原样给了几条。0 = 这一页真没有（「5A景区」杭州只有三处，
         第 2 页必空），调用方据此把整个词记满；大于 0 但 items 为 0 只是
         「筛完没剩下」，别把后面几页一起判死。 */
      rawCount:pois.length,
      cityMatched};
  }
  return {mode,search,route,districts,nearby,placeById,reverseCity,classics,transitPreference:defaultPreference};
}

/* 线上灵感用的几个类型词。

   挑的时候按「搜出来像不像一座城的经典」逐个看过：
   「名胜古迹」出灵隐寺、雷峰塔、京杭大运河、良渚；「5A景区」出西湖、西溪；
   「古镇」「美术馆」「博物馆」各有各的一批。「景点」这个词出的是一堆门票点，没加；
   「公园」11-03 那次判断错了（只看前三条就下了结论），11-19 重看第 1 页
   是钱江世纪公园、CBD公园、世纪花园 —— 已加，见下面第二批。

   11-03 深夜补的两个吃食词 —— 这一屏原来五个词全落在「风景名胜 / 科教文化」两个
   类型码里，204 处滑下来还是庙、园、馆。人会觉得「类型词换了，地点没换」。
   真正的解法不是加近义词（寺庙/古寺 和名胜古迹几乎完全重叠，已经挖干），
   而是**换体验维度**：一顿饭、一场戏。这也是「一直换」唯一走得通的一条路。

   为什么是「本地菜」「本地小吃」这两个通用词，而不是「杭帮菜 / 川菜 / 火锅」：
   通用词全国都成立，加一座城不用配一张映射表。实测四座城 ——
     杭州「本地菜」= 杭州酒家 ￥77、楼外楼 ￥155、天香楼 ￥91、绿茶(龙井路)；
     杭州「本地小吃」= 方老大 ￥54、新丰小吃 ￥21、芳明小吃 ￥40、赵宝美点心 ￥16；
     成都「本地小吃」= 钟水饺 ￥40、赖汤圆 ￥25、陈麻婆豆腐 ￥71、双流老妈兔头 ￥76；
     西安「本地小吃」= 爱骅裤带面 ￥14、贾三灌汤包 ￥37、油茶麻花 ￥11；
     广州「本地小吃」= 珍珍小食店 ￥35、腾元生煎 ￥13、坚记面食 ￥22。
   两个词分工是有意的：「本地菜」是坐下来吃一顿，「本地小吃」是路上垫一口 ——
   旅行中本来就是这两种需求。
   「杭帮菜」「川菜」在这两座城确实更准，但每加一城就要配一次词，不值。

   为什么不是光一个「小吃」：那个词在杭州会给出海底捞、魏家凉皮、寿司郎，
   在成都给出马旺子川小馆（人均 133，那是正餐）——「本地」两个字才是关键，
   它把「本地的口味」从「卖小吃的店」里区分出来。

   没加的：「咖啡」全是星巴克/瑞幸/Manner 连锁，滑到第五张是瑞幸就毁了这一页；
   「市集」回的是农贸市场（文二菜市、金家岭农贸）；
   「剧场」其实很好（杭州剧院 ￥223、蝴蝶剧场·小百花越剧场），但有场次，
   落行程要按开场时间，比餐饮复杂一档 —— 单独立项，别混在这里。

   **顺序就是节奏**：这一圈里第 2 位是「本地菜」、第 4 位是「火锅」，
   滑两三下就吃到饭了。把吃食排在末尾等于让人滑十几批才见到第一碗面。

   11-19 加词（火锅/川菜/日料/烧烤/西餐）：这几件是「口味」，全国通用，
   不用一城配一张表 —— 跟「本地菜」是同一个性质。加它们是为了让
   「兴趣偏好」里勾的火锅、日料真能改这一页推什么，而不是只喂给 AI。
   **没加的三样，各有实证理由**：
   · 「咖啡」—— 搜出来全是星巴克/瑞幸/Manner，滑到第五张是瑞幸就毁了这页；
   11-03 那轮没加、11-19 补上的：「剧场」当时说「有场次、单独立项」——
   这一屏给的是「去哪」，场次是排行程时才需要的东西，所以照加；
   「市集」回的是农贸市场，换成「文创园」「特色商业街」两个词，见第二批。
   仍然没加的：
   · 「咖啡」—— 搜出来全是星巴克/瑞幸/Manner，滑到第五张是瑞幸就毁了这页；
   · 「川菜」—— 试过又拿掉了：杭州搜「川菜」一页六张里四张是「阿英川菜馆」
     的四家分店，去重后剩两三家，撑不满一页。它的池子比火锅/日料小一个量级，
     而且川湘菜馆的招牌很少写「川菜」两个字，靠名字认不准。
   所以「咖啡甜品」「酒馆」「川湘菜」这三个标签只影响 AI 那一侧
   （见 public/interests-catalog.js 里的 themes: []）。

   **11-19 第二批（公园 / 湿地公园 / 剧场 / 特色商业街）**：
   「兴趣偏好」里「逛」这一排有八项，上一版只有四项能改这一页 —— 这是
   我把「当前配置」当成了「结构限制」，跟上次误判「火锅落不进去」同一个毛病。
   用真实检索一页页看过（杭州，25 条/页）：
   · 公园 —— 钱江世纪公园 4.7、CBD公园 4.5、世纪花园 4.3。
     旧注释说「公园出的是社区小公园」，那是只看了前三条的结论；
   · 湿地公园 —— 西溪国家湿地公园 4.7、青山湖 4.7、阳陂湖 4.6、五常湿地 4.2；
   · 剧场 —— 杭州大剧院 4.9、杭州剧院 4.8、蝴蝶剧场 4.8、金沙湖大剧院 4.8。
     质量是这几族里最好的，卡上给的是人均（票价），没有场次；
   · 特色商业街 —— 湖滨步行街 4.7、南宋御街 4.6、莲荷里 4.8。
   这四族的品类码分别落在 11 / 0806 / 0610，后两族**只在搜对应的词时**
   才开口子（见 poi-filter 的 THEME_TYPES），不然「名胜古迹」那屏会混进 KTV。
   **试过没加的「文创园」**：召回没问题（东信·和创园 4.8、LOFT49 4.3），
   但大模型判档把它们全判成 C「产业园区非休闲场所」，整页 13 条一张不出。
   那个判断是对的 —— 办公园区不是给人逛的。所以「市集小店」只挂商业街。

   加词是有代价的：一轮从 11 个词变 15 个，全翻一遍的检索次数从 99 涨到 135
   （每词 9 页、每页一次）。月限 5000，等于最多同时养 37 座城的满池 ——
   但一次翻一页，日常滑多少花多少，这个数只影响「把一座城翻干净」的成本。 */
export const classicThemes=['名胜古迹','本地菜','博物馆','火锅','古镇','本地小吃','公园','5A景区','美术馆','日料','烧烤','西餐','剧场','湿地公园','特色商业街'];

/* 这个词出的是吃的还是看的 —— 两类的筛选门槛和卡面事实行完全不同。
   评分上：吃食全挤在 4.6~4.9，景点那套 4.3 门槛对餐厅等于没筛；
   事实行上：餐厅卡写「几点开门」没用，写「人均多少」才是决定去不去的第一件事。 */
export const foodThemes=['本地菜','本地小吃','火锅','日料','烧烤','西餐'];
export const isFoodTheme=word=>foodThemes.includes(word);

/* 一个词最多翻到第几页。高德的深度就是 9 页 —— 第 10 页开始一律空。

   11-16 逐页实测杭州「名胜古迹」（每页 25 条，按类型码 11/14 + 城市名认过）：
     第 1~9 页每页都有料，3.5 分以上分别留下 25/25/25/25/19/24/25/25/25，
     第 10 页 0 条。而 4.5 分以上集中在第 1~3 页（21/18/15），第 6 页之后
     每页只剩一两处高分、其余全是 4.0~4.4 —— 这正是「分档随机」要处理的东西：
     深页不是垃圾，只是档次低一点，按权重往后排就行。

   原来写 5，理由是按 4.3 分门槛筛完「第 5 页还有章太炎故居」。
   4.3 那道门槛本身就是池子小的根源（4.0~4.3 那批是好地方，只是分数不到），
   门槛放到 3.5 之后 9 页全都能用，所以页数跟着放到 9。 */
export const CLASSIC_PAGES=9;

/* 这一批给哪个词、第几页。

   游标只有两个：served（这一轮给出过几批）、pages（每个词已经给到第几页）。
   都由服务端算好交给前端、前端原样传回来 —— 两边各记一份迟早对不上。

   **每圈七个词各给一页，轮完一圈再回头翻第 2 页。** 这个「轮转」就是节奏：
   第 4 批是「本地菜」、第 7 批是「小吃」，人滑三四下就知道这页真的有饭。
   如果一个词翻满 5 页才换下一个，前 5 批全是庙 —— 那正是「类型词换了地点没换」。
   轮转也不浪费：「名胜古迹」这一圈只是先给第 1 页，下一圈还给它的第 2 页。

   一个词翻满 CLASSIC_PAGES 页就跳过；七个词全翻满就没得给了，返回 null，
   由调用方转成「这一轮都看过了」那一屏。 */
export function pickClassic(theme,{served=0,pages={}}={}) {
  const done=pages&&typeof pages==='object'?pages:{};
  const spent=word=>givenPages(done[word]).size>=CLASSIC_PAGES;
  const rounds=Math.max(Math.floor(Number(served))||0,0);
  const asked=classicThemes.includes(theme)?theme:'';
  const where=index=>{
    const word=classicThemes[index%classicThemes.length];
    return {word,page:Math.floor(index/classicThemes.length)+1};
  };
  const usable=index=>{
    const {word,page}=where(index);
    return page<=CLASSIC_PAGES&&!spent(word);
  };
  if(!classicThemes.some(word=>!spent(word)))return null;
  /* 明确指定了某个词（换城后的第一批、或界面把 move 传回来）就用它 ——
     但得确认这个词还有页可翻，不然会原地打转。 */
  const at=(()=>{
    if(asked&&!spent(asked))return {word:asked,page:Math.min(givenPages(done[asked]).size+1,CLASSIC_PAGES)};
    /* 从 served 往后找第一个还有页可翻的位置。中间那些翻满的词跳过，
       所以 rounds 会因为「某几个词翻完了」而往后挪一点，这是对的。 */
    for(let index=rounds;index<rounds+classicThemes.length*CLASSIC_PAGES;index+=1){
      if(usable(index))return where(index);
    }
    return null;
  })();
  if(!at)return null;
  /* next / move 给的是下一批：先把当前这批记进 pages，再从**当前这个词的实际位置**
     往后找一格。不能从 served 往后找 —— 界面明确指定了某个词时（换城后第一批、
     或把 move 传回来），served 和那个词的位置是两回事，按 served 算会把「古镇」的
     下一个说成「博物馆」。界面把 move 原样传回来即可，不要在服务端猜当前翻到第几页
     —— 猜错了同一批会重复出现。 */
  const base=(at.page-1)*classicThemes.length+classicThemes.indexOf(at.word);
  const after={...done,[at.word]:at.page};
  const ahead=(()=>{
    for(let index=base+1;index<base+1+classicThemes.length*CLASSIC_PAGES;index+=1){
      const {word,page}=where(index);
      if(page<=CLASSIC_PAGES&&givenPages(after[word]).size<CLASSIC_PAGES)return {word,page,index};
    }
    return null;
  })();
  const next=ahead?ahead.word:at.word;
  const move={served:base+1,pages:after};
  return {theme:at.word,page:at.page,next,move};
}

/* 游标里「这个词已经给过哪几页」。

   有两种写法，都得认：
   · 数组 [2, 4] —— 现在的写法，精确到页；
   · 数字 3 —— 老游标，意思是「1、2、3 都给过了」。

   原来只记一个「给到第几页」，只能往后走，于是「起点随机」其实是拿整段池子换
   一次新鲜：起点落在第 5 页的词，给一次就翻满、再也不出现；起点落在第 1 页的词
   反过来要连着给五次。实测十批里博物馆占五次、十四次里某个词给四次另一个只给一次，
   人看到的就是「连续加载六个基本全是博物馆」。记到页之后，谁都能给满五页，
   顺序仍然是随机的。 */
export const givenPages = value => {
  if (Array.isArray(value)) {
    return new Set(value.map(Number).filter(page => page >= 1 && page <= CLASSIC_PAGES));
  }
  const upTo = Math.min(Math.floor(Number(value)) || 0, CLASSIC_PAGES);
  return new Set(Array.from({ length: Math.max(upTo, 0) }, (_, index) => index + 1));
};

/* 随机挑一格还没给过的：一个还有页可翻的类型词，加它还没给过的一页。

   为什么不是轮转（以前的写法）：固定顺序意味着「关掉再打开」看到的永远是下一格，
   依次是名胜古迹 → 博物馆 → 古镇 …… 而浏览器没记住游标时（换端口、清缓存、
   隐私窗口、换台机器），每次打开都给同一格、同样那几张 —— 人看到的就是
   「怎么老是这几个」。

   挑词先挑「用得最少」的那一档，同档再随机。纯均匀随机不够：某个词多给一次，
   它在剩下的选择里仍然等概率，于是会连着出现 —— 实测十批里「博物馆」占了五次，
   用户看到的就是「连续加载六个基本全是博物馆」。分档之后七个词会被均匀推出去，
   同档里照样随机，所以不是固定轮转，重开也不会永远从「名胜古迹」起。

   挑页是「这个词还没给过的那几页里随机」：不再是「起点 + 往后走」，所以起点落在
   第 5 页也不会一次就把这个词耗尽 —— 五页一律给满，顺序随机。

   exclude 是「这一批已经用过的词」：一批拼几格，同一批里不重复同一个词 ——
   否则一批里两页全是庙，比原来还单调。

   **挑页只在前面几页里挑**（PAGE_WINDOW）。高德第 7 页往后是长尾：实测杭州
   「美术馆」第 8 页整页是 3.8~4.2 的画廊和画室，第 1 页才是浙江美术馆、韩美林。
   以前九页一起随机，新开一屏就有机会直接落在第 8 页，人第一眼看到的是
   「群艺轩画廊」—— 那不是「随机」，是「把最差的一页端上来」。
   窗口是 3：前九页用完之前只在前三页里随机，用完再放进下一段。
   仍然是随机（重开不会永远给同一页），只是先给好的那几页。 */
export const PAGE_WINDOW=3;

export function pickRandomClassic(pages={}, {rng=Math.random, exclude=[], only=null, prefer=null}={}) {
  const done=pages&&typeof pages==='object'?pages:{};
  const skip=new Set(Array.isArray(exclude)?exclude:[]);
  /* only = 用户在下拉里选了大类，只在它那几个类型词里挑（见 lib/category.js）。 */
  const scope=Array.isArray(only)&&only.length?classicThemes.filter(word=>only.includes(word)):classicThemes;
  const left=scope.filter(word=>givenPages(done[word]).size<CLASSIC_PAGES&&!skip.has(word));
  if(!left.length)return null;
  /* prefer = 这个人的口味落出来的类型词（见 lib/interests.js）。
     它只收小「先挑哪个词」的范围，不改变「哪个词能出」：偏好那几个词都翻满了，
     剩下的词照旧出牌 —— 所以是「优先」，不是「只看」。 */
  const liked=Array.isArray(prefer)&&prefer.length?left.filter(word=>prefer.includes(word)):null;
  const candidates=liked&&liked.length?liked:left;
  const least=Math.min(...candidates.map(word=>givenPages(done[word]).size));
  const pool=candidates.filter(word=>givenPages(done[word]).size===least);
  const word=pool[Math.min(pool.length-1,Math.floor(rng()*pool.length))];
  const given=givenPages(done[word]);
  const free=Array.from({length:CLASSIC_PAGES},(_,index)=>index+1).filter(page=>!given.has(page));
  const window=free.slice(0,Math.min(PAGE_WINDOW,free.length));
  const page=window[Math.min(window.length-1,Math.floor(rng()*window.length))];
  return {theme:word,page};
}

/* 按评分分档随机（rating-tiers.js）：5 分 / 4.5 以上 / 4.0 以上 / 3.5 以上四层，
   排的时候按 8:4:2:1 抽 —— 高分先出、出得多，低分档偶尔露一面，3.5 分以下不给。
   整池洗牌会把 3.9 分的小庙顶到第一张，那是「随机翻地图」不是「推荐」；
   按分数严格排死，头一张又永远是灵隐寺。分档随机是中间那条路。

   单独导出是因为它必须跑在**读缓存之后**：缓存里存的是高德原序，
   要是把洗好的顺序一起存进去，这 24 小时每次刷新看到的都是同一张头牌，
   随机就白做了。 */
export function rankClassics(items){
  return tieredShuffle(items);
}

/* 吃的**不重排**，就按高德原序。
   原因和景点相反：高德对「本地菜」的相关性排序里已经包含了「本地」这层判断，
   按分数重新排会把 4.9 分的外地馆子顶到第一张 —— 实测杭州「本地菜」原序头一个是
   杭州酒家（￥77），分桶之后头一个变成「欧记大排档·江西景德菜」。
   给杭州人推江西菜，比「头一张永远是同一家」更糟。
   景点那张表没有这个问题（4.8 的都是灵隐寺、雷峰塔、径山寺），所以照旧分桶洗牌。 */
export function orderClassics(items,food){
  return food?[...items]:rankClassics(items);
}

/* 卡上只有照片和名字时，人分不清「雷峰塔」和「雷峰塔景区雷峰塔」有什么不一样。
   高德没有介绍文本，但给得起三件更硬的事实：几分、什么级别、几点开门。
   编一句形容是替高德说话，不如把这三件摆出来。

   餐厅要换一套：景点那行的「级别 + 几点开门」放在一碗面上没意义，
   而「人均多少」是决定去不去的第一件事。所以餐厅卡写
   「人均 ￥77 · 4.7 分 · 杭帮菜」—— 人均放最前，那是这类卡唯一能拿来比价的东西。 */
function factLine(poi,food=false){
  if(food){
    const cost=Number(poi.costPerPerson);
    return [Number.isFinite(cost)&&cost>0?`人均 ￥${Math.round(cost)}`:'',poi.rating?`${poi.rating} 分`:'',poi.keytag].filter(Boolean).join(' · ');
  }
  const hours=String(poi.hours||'').split(/\s+/).filter(Boolean)[0]||'';
  return [poi.rating?`${poi.rating} 分`:'',poi.keytag,hours].filter(Boolean).join(' · ');
}

/* 卡面那个小标签（展览 / 古建 / 水边）怎么定：**先看高德给的分类，名字只做兜底。**

   原来只按名字判，错得不少。实测杭州那一批：
     「钱塘湾艺术馆」被「湾」判成水边（高德 type 写着「展览馆」）；
     「良渚博物院」「杭州国家版本馆」「杭州国画院」因为名字里没有「博物馆」
     三个字，全落到「地方」（高德 type 明明写着「博物馆」「美术馆」）。
   六个里五个不对 —— 名字是给人看的，高德那串分类才是它自己标好的。

   顺序有讲究：「德寿宫遗址博物馆」既是「宫」又是「博物馆」，
   展览类排前面；「拱宸桥」归水边 —— 它本来就是运河上的桥。 */
const ART_BY_TYPE=[
  [/博物馆|美术馆|展览馆|纪念馆|陈列馆|科技馆|艺术馆|书画院|画院|博物院|艺术中心|文化中心|文化馆|展览中心/,'museum'],
  [/剧院|剧场|音乐厅|影剧院/,'show'],
  [/公园|植物园|动物园|湿地|花园/,'park'],
  [/寺|庙|道观|教堂|祠|塔|庵/,'temple'],
  [/古镇|古城|历史街区|步行街|特色街区|街巷/,'street'],
  [/湖|河|江|溪|泉|湾|桥|渡|码头|港口|湿地/,'water'],
  [/山|峰|岭|谷|洞|峡谷/,'mountain']
];
/* 名字兜底。「艺术中心」必须排在「湖」前面 —— 湘湖艺术中心、钱塘湾艺术馆
   这类名字里带水字，先判水边就永远判不回来了。 */
const ART_BY_NAME=[[/剧院|剧场|音乐厅/,'show'],[/博物馆|美术馆|纪念馆|陈列馆|展览|博物院|艺术中心|文化中心|文化馆|展览中心/,'museum'],[/公园|湿地|植物园|花园/,'park'],[/寺|庙|塔|祠|观|庵|宫|教堂|亭|碑|楼|阁|台/,'temple'],[/古镇|古城|街|巷|坊/,'street'],[/湖|江|河|溪|泉|湾|桥|渡|码头/,'water'],[/山|峰|岭|谷|洞/,'mountain']];

/* 高德那串 type（normalize 里已经拼成「科教文化服务 · 博物馆 · 博物馆」）。
   它有就直接用；没有（本地卡、老缓存）再按名字猜。 */
export function artOf(poi){
  const type=String(poi?.typeLabel||'');
  const byType=type?ART_BY_TYPE.find(([pattern])=>pattern.test(type)):null;
  if(byType)return byType[1];
  const byName=ART_BY_NAME.find(([pattern])=>pattern.test(String(poi?.name||'')));
  return byName?byName[1]:'other';
}

/* 高德的 POI → 灵感卡。跟本地卡是同一个形状（名字/坐标/图/类别），
   多两样只有线上才有的：类型那一行（「寺庙道观」）和那句事实。
   food 那张牌直接标 art='food' —— 前端 PLAN_KIND 里本来就有 food→dinner，
   「挑一天」落进行程不用改任何映射。 */
function onlineCard(poi,food=false){
  const art=food?'food':artOf(poi);
  const photoUrls=poiPhotoUrls(poi);
  return {
    id:poi.id,placeId:poi.id,name:poi.name,
    city:cityKey(poi.city||''),district:poi.district||'',address:poi.address||'',
    location:Array.isArray(poi.location)?poi.location.join(','):'',
    photo:photoUrls[0]||'',photoUrls,category:poi.category||'',art,
    /* 不给 kindLabel：高德的分类树在景区这一片基本只有「风景名胜」一种答案，
       顶上那行小字会一屏全一样。卡面按名字判出来的类别（古建/公园/展览/水边）
       跟本地灵感是同一套字，两批牌摆在一起才像同一页的东西。 */
    typeLabel:poi.typeLabel||'',
    blurb:factLine(poi,food),rating:poi.rating||null,hours:poi.hours||'',
    costPerPerson:Number(poi.costPerPerson)>0?Number(poi.costPerPerson):null,
    source:'online'
  };
}

// Preserve separate provider segments: never draw an invented bridge across a missing leg.
export function routeGeometry(path){
 const lines=[];let count=0;
 function visit(node){
  if(!node||typeof node!=='object')return;
  if(typeof node.polyline==='string'){
   const points=node.polyline.split(';').map(p=>p.split(',').map(Number));
   if(points.length>1&&points.every(p=>p.length===2&&p.every((v,i)=>Number.isFinite(v)&&Math.abs(v)<=(i?90:180)))&&count+points.length<=20000){lines.push(points);count+=points.length;}
  }
  for(const [key,value] of Object.entries(node))if(value&&typeof value==='object'){if(Array.isArray(value))value.forEach(visit);else visit(value);}
 }
 visit(path);return lines;
}
