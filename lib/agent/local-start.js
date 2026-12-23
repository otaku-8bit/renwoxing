import {changesCompany,outingInput} from './outing-input.js';
import {pickScenes} from './scenes.js';
import {outingBrief} from './outing-brief.js';

// 没配置模型时提供本机可用的起步建议。不给地点补坐标，不代替在线检索或排程。
const first={
 couple:'先约一个两个人都好到、也方便各自回去的地方。可以看个小展，边看边聊。散场后问一句「要继续走走，还是找个地方坐坐？」这样只定一站也够了。',
 elders:'先问长辈最想去哪一站，再看从下车点到入口要走多久。把能坐下来休息的地方放在下一站，其他安排可以到时再定。',
 kids:'先把平时吃饭和午睡的时间留出来，中间挑一处随时能离开的活动。出门前确认一下入场年龄和推车能不能进。',
 friends:'先定一个晚到也好找的碰头点。大家到齐前可以先坐坐，等人齐了再开始要一起玩的那一项。',
 solo:'选一处你最想去的地方，先想好回程从哪里走。逛完还有兴致，再去附近吃点喜欢的东西。',
 family:'先选一件大家都愿意做的事。想分开逛也可以，提前约好一个好找的会合点和时间。'
};
export function localStart({text,who,places,history}){
 const reply=body=>({reply:'本机建议 · 未联网\n'+body,ask:null,plans:[],model:''});
 const tags=pickScenes({text});
 const recent=(Array.isArray(history)?history:[]).slice(-6).filter(x=>x?.role==='user');
 if(recent.at(-1)?.text===text)recent.pop();
 const previous=recent.at(-1)?.text;
 const follow=/^(那|然后|还有|要不要|几点|时间|什么时候|需要|怎么|我该)/.test(text)&&!/(?:改成|取消|换人|不约|换个话题|自己去|不是)/.test(text);
 const last=follow&&typeof previous==='string'&&previous.length<=600?pickScenes({text:previous}).find(k=>Object.hasOwn(first,k)):'';
 const scene=tags.find(k=>Object.hasOwn(first,k))||last||(!changesCompany(text)&&Object.hasOwn(first,who)?who:'');
 if(/忘掉|忘记|不用记住|不必记住/.test(text))return reply('没有改动已保存的偏好。只想这次不用它，还是要长期移除？可以在「个人 → AI 与地图设置 → 助手记忆」核对。');
 if(/记住|记下|删除|修改|取消|预订|代订|帮我订/.test(text)||(/改成|改为/.test(text)&&!changesCompany(text)))return reply('这次没有保存或改动。个人偏好可以单独说「记住我不吃辣」，修改安排请打开对应行程。');
 if(/天气|下雨|有雨|降雨|下雪|气温|温度|带伞|会不会冷|会不会热/.test(text))return reply('本机查不到当地预报。'+(/下雨|有雨|降雨|带伞/.test(text)?'如果打算在户外走走，可以先留一个附近的室内备选，出发前再看降水预报。':'请在出发前核对目的地的最新天气。'));
 if(/余票|票价|营业|几点开|人均(?:多少|贵)|导航|实时|拥堵|多少钱|多久能到|末班/.test(text))return reply('本机查不到这项信息。请先在「个人 → AI 与地图设置」连接需要的服务，临出发再以场馆或运营方的最新通知为准。');
 if(/送花|买花|礼物|带花/.test(text))return reply('先想想对方喜不喜欢，今天拿着走方不方便。要走很久的话，可以把小惊喜留到临别。也可以只把见面地点和路线发好，让对方放心出门。');
 if(/发给|怎么约|怎么问|一起商量/.test(text))return reply('可以这样开口：「我有个想一起去的地方，后面还空着。你有没有也想去的？我们一起挑。」排好后，在安排行程里点分享，就能先把地点发过去。');
 const saved=(Array.isArray(places)?places:[]).filter(p=>typeof p?.key==='string'&&p.key&&typeof p.name==='string'&&p.name.trim()).slice(0,6);
 if(/按.*(?:收藏|留下)|(?:收藏|留下|选好|这几处|这些地方).*排/.test(text)){
  if(!saved.length)return reply('这轮还没有选中地点。去「灵感」给想去的地方点个心，再回来就能挑日期了。');
  const stops=saved.map(({key,name})=>({key,name}));
  const brief=outingBrief(text,history);
  return {...reply('先把「'+stops.map(x=>x.name).join('、')+'」放到日历里，顺序沿用你选的顺序。还没核对路程和营业时间。'),plans:[{title:'我选的地点',stops,...(brief.length?{brief}:{})}]};
 }
 if(/准备|带什么|别忘|注意/.test(text))return reply((scene==='solo'?'先看好回去的车和末班时间。':'先和同行的人对好碰面位置、最晚回去的时间。')+'要预约的地方，把入场凭证提前存到手机里。可以在行程的「准备清单」里勾掉办好的事。');
 const {budget,window,near}=outingInput(text,history);
 if(/几点出发|出发时间|什么时候出发/.test(text)){
  if(window)return reply('按前面说的 '+window.slice(0,5)+' 到达，先减去路上的时间，再给找入口留点余量。本机还没查到路线，不能确定出发时间。');
  return reply('先定好想几点到，再往回减去路程和找入口的时间。比如三点到，路上四十分钟，找入口留十分钟，可以两点十分出发。这里用的是举例时间，还没有查你的路线。');
 }
 if(budget||near||window){
  const time=window?window+'，':/下午/.test(text)?'下午':'';
  const clock=value=>Number(value.slice(0,2))*60+Number(value.slice(3));
  const span=window?clock(window.slice(-5))-clock(window.slice(0,5)):0;
  const idea=scene==='couple'?(span&&span<=90?'时间不长，挑一处两个人都好到、方便坐下聊天的地方就够了。':
   span>=150?'先一起看个小展，留一小时边看边聊。逛完再问对方想坐坐还是走走，最后留点回程时间。':'可以约在两个人都好到的街区，先看个小展，再一起选要不要坐下来喝点东西。'):
    scene?first[scene]:'先选一处方便回去的地方，逛累了就找个地方坐坐。';
  const radius=near&&!(scene==='couple'&&span&&span<=90)?(scene==='elders'?'优先选下车后少走路的地方，台阶和入口还要核实。':'两站尽量选在同一街区，实际路程还要核对。'):'';
  const cost=budget?budget+'，先留往返路费，再考虑吃喝和活动。':'';
  const question=near&&!/别问|不要问|不用问|地铁站|从.{1,15}出发/.test(text)?'从哪一站出发最方便？':'';
  return reply(time+idea+radius+cost+question);
 }
 if(scene==='couple'&&/几点|下午|时间|什么时候/.test(text)&&!/上午|早上|晚上|夜里/.test(text))return reply('如果两个人晚饭前都有空，可以试试下午四点见，逛一小时，留半小时转场，再看要不要一起吃饭。先问问对方最晚几点要回去，再倒推见面时间。');
 if(scene)return reply(first[scene]);
 if(/去哪|没主意|没想好|没头绪|地方玩|少折腾|安排|出门|轻松|走远|半天|一天|想玩/.test(text))return reply('先挑一个回程方便的街区，定一处想逛的地方。下一站留着当场选，累了就坐下休息。可以去「灵感」留下喜欢的地点，再回来告诉我「按收藏排一天」。');
 return reply('我可以先帮你想见面怎么开场、出门准备什么，或把这轮选中的地点放进日历。要查具体地点或路线，请先连接相应服务。');
}
