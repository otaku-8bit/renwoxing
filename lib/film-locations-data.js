/* 影视取景地种子库 —— 84 城 431 处，宁少勿滥。
   ⚠️ 每一条都是能讲清「哪部片、哪个场景、在哪个位置」的，查不到出处的一律不收。
   location 全部取自高德 POI（GCJ-02），poiId 就是对上的那个高德地点 —— 用户从高德
   搜到同一个地方时 id 一致，能精确认出来；认不出 id 时才退回名字和 120 米内坐标。
   新增城市/点位直接往数组里加，后端和前端都不用改。 */
export const FILM_LOCATIONS = [
 {
  "id": "cq-huangguandafuti",
  "name": "皇冠大扶梯",
  "city": "重庆市",
  "adcode": "500103",
  "district": "渝中区",
  "address": "两路口中山三路107号皇冠大厦B1层",
  "poiId": "B0FFFP5D5R",
  "location": [
   106.54921,
   29.552279
  ],
  "title": "少年的你",
  "year": 2019,
  "kind": "film",
  "scene": "小北站在另一侧的扶梯上，隔着台阶一路跟着陈念上下学。",
  "shot": "从上层出口往下俯拍，等两排人交错的那一下。"
 },
 {
  "id": "cq-haitangxi",
  "name": "海棠溪筒子楼",
  "city": "重庆市",
  "adcode": "500108",
  "district": "南岸区",
  "address": "海棠溪正街31-32号",
  "poiId": "B0FFLG20XL",
  "location": [
   106.58806,
   29.543436
  ],
  "title": "少年的你",
  "year": 2019,
  "kind": "film",
  "scene": "陈念回家的路，要穿过这栋一圈走廊围起来的老楼。",
  "shot": "站在天井正中仰拍，把一整圈走廊收进一格。"
 },
 {
  "id": "cq-tieluzhongxue",
  "name": "重庆铁路中学校",
  "city": "重庆市",
  "adcode": "500107",
  "district": "九龙坡区",
  "address": "黄桷坪街道电力五村100号",
  "poiId": "B0G1T6U2GQ",
  "location": [
   106.532881,
   29.489217
  ],
  "title": "少年的你",
  "year": 2019,
  "kind": "film",
  "scene": "陈念和小北每天一起走过的那段校门外的坡。",
  "shot": "校门外顺着坡道往回拍，让路自己往画面里收。"
 },
 {
  "id": "cq-tongyuanju",
  "name": "铜元局站",
  "city": "重庆市",
  "adcode": "500108",
  "district": "南岸区",
  "address": "3号线",
  "poiId": "BV10046248",
  "location": [
   106.551562,
   29.536006
  ],
  "title": "少年的你",
  "year": 2019,
  "kind": "film",
  "scene": "小北送陈念上学的那座很高的过街天桥。",
  "shot": "站厅玻璃幕墙前拍倒影，或从天桥斜下方仰拍。"
 },
 {
  "id": "cq-kuixinglou",
  "name": "魁星楼",
  "city": "重庆市",
  "adcode": "500103",
  "district": "渝中区",
  "address": "临江门大唐广场17号(临江门地铁站2号口步行220米)",
  "poiId": "B00170COA9",
  "location": [
   106.573618,
   29.560258
  ],
  "title": "少年的你",
  "year": 2019,
  "kind": "film",
  "scene": "海报里小北一个人走过的悬空天桥。",
  "shot": "站在广场仰拍，让高楼把天桥压成一条线。"
 },
 {
  "id": "cq-zhongshansilu",
  "name": "中山四路",
  "city": "重庆市",
  "adcode": "500103",
  "district": "渝中区",
  "address": "渝中区",
  "poiId": "BZ9VNP00SP",
  "location": [
   106.547505,
   29.563204
  ],
  "title": "少年的你",
  "year": 2019,
  "kind": "film",
  "scene": "结尾两人一前一后走过的林荫路。",
  "shot": "顺光时沿街拍纵深，等一个骑车的人进画面。"
 },
 {
  "id": "cq-sujiaba",
  "name": "苏家坝立交",
  "city": "重庆市",
  "adcode": "500108",
  "district": "南岸区",
  "address": "南岸区",
  "poiId": "B0FFFAA6I6",
  "location": [
   106.551292,
   29.535517
  ],
  "title": "少年的你",
  "year": 2019,
  "kind": "film",
  "scene": "小北家就在这座盘绕的立交下面，片中的房子已经拆了。",
  "shot": "上桥俯拍匝道盘起来的那个圈。"
 },
 {
  "id": "cq-baixiangju",
  "name": "白象居",
  "city": "重庆市",
  "adcode": "500103",
  "district": "渝中区",
  "address": "白象街1-6号(小什字地铁站7号口步行460米)",
  "poiId": "B001797GGV",
  "location": [
   106.585193,
   29.556103
  ],
  "title": "少年的你",
  "year": 2019,
  "kind": "film",
  "scene": "陈念和小北走过的连廊，一楼和十楼出去都是马路。",
  "shot": "从对面楼窗口拍索道穿楼，或在一楼仰拍堆叠的楼层。"
 },
 {
  "id": "cq-hongyadong",
  "name": "洪崖洞",
  "city": "重庆市",
  "adcode": "500103",
  "district": "渝中区",
  "address": "嘉陵江滨江路88号(小什字地铁站9号口步行430米)",
  "poiId": "B0FFG8V7SH",
  "location": [
   106.579027,
   29.562204
  ],
  "title": "从你的全世界路过",
  "year": 2016,
  "kind": "film",
  "scene": "猪头追着燕子的出租车，一路跑过这片吊脚楼的灯火。",
  "shot": "千厮门大桥中段，把整面灯火和桥一起拍。"
 },
 {
  "id": "cq-shibati",
  "name": "十八梯",
  "city": "重庆市",
  "adcode": "500103",
  "district": "渝中区",
  "address": "中兴路1号(较场口地铁站出入口旁)",
  "poiId": "B0G1XDI8P4",
  "location": [
   106.573042,
   29.551015
  ],
  "title": "从你的全世界路过",
  "year": 2016,
  "kind": "film",
  "scene": "陈末和幺鸡在梯坎、茶馆与老店之间穿行。",
  "shot": "从最下面往上拍，一层层台阶压在画面中间。"
 },
 {
  "id": "cq-erchang",
  "name": "鹅岭二厂",
  "city": "重庆市",
  "adcode": "500103",
  "district": "渝中区",
  "address": "鹅岭正街1号",
  "poiId": "B0FFFWE477",
  "location": [
   106.540183,
   29.551101
  ],
  "title": "从你的全世界路过",
  "year": 2016,
  "kind": "film",
  "scene": "陈末的电台，就设在老厂房改的这栋楼里。",
  "shot": "红砖墙前借那段外挂楼梯做一条斜线。"
 },
 {
  "id": "cq-jiefangbei",
  "name": "人民解放纪念碑",
  "city": "重庆市",
  "adcode": "500103",
  "district": "渝中区",
  "address": "邹容路133号",
  "poiId": "B00170L5D4",
  "location": [
   106.577034,
   29.557204
  ],
  "title": "从你的全世界路过",
  "year": 2016,
  "kind": "film",
  "scene": "全片反复出现的城市中心，人来人往。",
  "shot": "碑前广场低角度仰拍，把碑和四周的楼一起收进去。"
 },
 {
  "id": "cq-suodao",
  "name": "长江索道",
  "city": "重庆市",
  "adcode": "500103",
  "district": "渝中区",
  "address": "重庆市解放碑街道新华路151号(小什字地铁站5B口旁)上新街4号重庆长江索道",
  "poiId": "B0FFKC768W",
  "location": [
   106.582889,
   29.557845
  ],
  "title": "周渔的火车",
  "year": 2002,
  "kind": "film",
  "scene": "索道轿厢横过长江，城市留在对岸。",
  "shot": "龙门浩老街观景台，拍索道与东水门大桥同框。"
 },
 {
  "id": "cq-liziba",
  "name": "李子坝站",
  "city": "重庆市",
  "adcode": "500103",
  "district": "渝中区",
  "address": "李子坝正街62号(李子坝地铁站1号口步行110米)",
  "poiId": "B0FFLH5QFT",
  "location": [
   106.537916,
   29.553629
  ],
  "title": "火锅英雄",
  "year": 2016,
  "kind": "film",
  "scene": "轻轨从居民楼中间穿过去。",
  "shot": "观景平台正对穿楼位置，等车头刚探出来。"
 },
 {
  "id": "cq-wulong",
  "name": "武隆天生三桥",
  "city": "重庆市",
  "adcode": "500156",
  "district": "武隆区",
  "address": "仙女山街道银杏大道32号",
  "poiId": "B00170I6E1",
  "location": [
   107.804818,
   29.433682
  ],
  "title": "变形金刚4",
  "year": 2014,
  "kind": "film",
  "scene": "机械恐龙在巨大的天然石桥之间穿行。",
  "shot": "天龙桥下仰拍桥洞，站个人进去做尺度。"
 },
 {
  "id": "cq-wanjutc",
  "name": "玩具童车城",
  "city": "重庆市",
  "adcode": "500103",
  "district": "渝中区",
  "address": "银星商城西门旁(朝天门地铁站1号口步行340米)",
  "poiId": "B0G3DY1IBV",
  "location": [
   106.587331,
   29.561565
  ],
  "title": "少年的你",
  "year": 2019,
  "kind": "film",
  "scene": "陈念和小北对峙的那层玩具摊，灯光还是九十年代的样子。",
  "shot": "商场通道往里拍，让货架把画面挤满。"
 },
 {
  "id": "cq-nanzhan",
  "name": "重庆南站",
  "city": "重庆市",
  "adcode": "500107",
  "district": "九龙坡区",
  "address": "杨九路东北方向",
  "poiId": "B00170I5LC",
  "location": [
   106.538942,
   29.49678
  ],
  "title": "少年的你",
  "year": 2019,
  "kind": "film",
  "scene": "铁轨和火车的尽头，是两个人想去的远方。",
  "shot": "站前铁轨往远处拍，车站已停用，只在站外看。"
 },
 {
  "id": "hk-chongqing",
  "name": "重庆大厦",
  "city": "香港特别行政区",
  "adcode": "810005",
  "district": "油尖旺区",
  "address": "尖沙咀弥敦道36-44号",
  "poiId": "B073C043KA",
  "location": [
   114.177813,
   22.293657
  ],
  "title": "重庆森林",
  "year": 1994,
  "kind": "film",
  "scene": "林青霞在楼道间奔走，金城武在楼下的快餐店前守着。",
  "shot": "弥敦道对面拍整栋楼，把密密麻麻的招牌一起收进来。"
 },
 {
  "id": "hk-escalator",
  "name": "中环至半山自动扶梯",
  "city": "香港特别行政区",
  "adcode": "810001",
  "district": "中西区",
  "address": "荷李活道与奥卑利街交叉口北20米",
  "poiId": "B0I3390ASS",
  "location": [
   114.158864,
   22.279343
  ],
  "title": "重庆森林",
  "year": 1994,
  "kind": "film",
  "scene": "梁朝伟每天搭这部扶梯上班，王菲在窗口看他经过。",
  "shot": "站在扶梯上往回拍，让街道从身边滑下去。"
 },
 {
  "id": "hk-duddell",
  "name": "都爹利街石阶",
  "city": "香港特别行政区",
  "adcode": "810001",
  "district": "中西区",
  "address": "中西区都爹利街13号",
  "poiId": "B0FFHF30T0",
  "location": [
   114.161659,
   22.276944
  ],
  "title": "喜剧之王",
  "year": 1999,
  "kind": "film",
  "scene": "柳飘飘从石阶上走下来，回头那一眼。",
  "shot": "从石阶下方往上拍，把四盏煤气灯放进画面。"
 },
 {
  "id": "hk-sheko",
  "name": "石澳健康院",
  "city": "香港特别行政区",
  "adcode": "810004",
  "district": "南区",
  "address": "石澳新村",
  "poiId": "B0FFFXHIOR",
  "location": [
   114.256649,
   22.228312
  ],
  "title": "喜剧之王",
  "year": 1999,
  "kind": "film",
  "scene": "「我养你啊」说完，两个人站在那扇斑驳的铁门外。",
  "shot": "铁门外朝海的方向拍，让海占掉一半。"
 },
 {
  "id": "hk-yaumatei",
  "name": "油麻地警署（旧址）",
  "city": "香港特别行政区",
  "adcode": "810005",
  "district": "油尖旺区",
  "address": "油麻地广东道627号",
  "poiId": "B0LGFCJ1OH",
  "location": [
   114.173579,
   22.306851
  ],
  "title": "无间道",
  "year": 2002,
  "kind": "film",
  "scene": "警匪片里反复出现的那道圆柱门廊。",
  "shot": "广东道一侧拍整排门廊，让人站在柱子之间。"
 },
 {
  "id": "hk-temple",
  "name": "庙街",
  "city": "香港特别行政区",
  "adcode": "810005",
  "district": "油尖旺区",
  "address": "香港佐敦庙街95号",
  "poiId": "B073C04ERB",
  "location": [
   114.175367,
   22.30574
  ],
  "title": "食神",
  "year": 1996,
  "kind": "film",
  "scene": "夜市摊档一直排到街尾，粤剧就在路中间唱。",
  "shot": "夜里从街口往里拍，让灯串一层层叠起来。"
 },
 {
  "id": "hk-pottinger",
  "name": "砵典乍街（石板街）",
  "city": "香港特别行政区",
  "adcode": "810001",
  "district": "中西区",
  "address": "中环香港",
  "poiId": "B0K2OH6NWO",
  "location": [
   114.161791,
   22.281095
  ],
  "title": "无间道",
  "year": 2002,
  "kind": "film",
  "scene": "一条块石铺成的陡坡，两边是铁皮摊位。",
  "shot": "从坡底往上拍，块石的错层最有线条。"
 },
 {
  "id": "hk-winglee",
  "name": "永利街",
  "city": "香港特别行政区",
  "adcode": "810001",
  "district": "中西区",
  "address": "中西区",
  "poiId": "B0FFGRH2FC",
  "location": [
   114.155631,
   22.280397
  ],
  "title": "岁月神偷",
  "year": 2010,
  "kind": "film",
  "scene": "罗家一家住的那排六十年代唐楼。",
  "shot": "街口拍整排骑楼，等一辆推车经过。"
 },
 {
  "id": "hk-waiyip",
  "name": "伟业街行人天桥",
  "city": "香港特别行政区",
  "adcode": "810009",
  "district": "观塘区",
  "address": "伟业街与启福道天桥入口交叉口南60米",
  "poiId": "B0MAM64GGX",
  "location": [
   114.218072,
   22.314414
  ],
  "title": "志明与春娇",
  "year": 2010,
  "kind": "film",
  "scene": "两个人第一次单独站在这儿抽烟、聊天。",
  "shot": "窗格前借光拍剪影，午后最透。"
 },
 {
  "id": "hk-harbour",
  "name": "海港政府大楼",
  "city": "香港特别行政区",
  "adcode": "810001",
  "district": "中西区",
  "address": "中西区统一码头道38号",
  "poiId": "B073C0461W",
  "location": [
   114.160038,
   22.28388
  ],
  "title": "新警察故事",
  "year": 2004,
  "kind": "film",
  "scene": "成龙从玻璃斜顶上滑下去的那场戏。",
  "shot": "中环码头一侧仰拍那道斜面。"
 },
 {
  "id": "hk-lankwai",
  "name": "兰桂坊",
  "city": "香港特别行政区",
  "adcode": "810001",
  "district": "中西区",
  "address": "中西区",
  "poiId": "B0IATX5YOG",
  "location": [
   114.160618,
   22.278037
  ],
  "title": "重庆森林",
  "year": 1994,
  "kind": "film",
  "scene": "梁朝伟驻守的那片酒吧街，夜里全是人。",
  "shot": "从斜坡上往下拍，霓虹和人群一起入画。"
 },
 {
  "id": "hk-canton",
  "name": "广东道",
  "city": "香港特别行政区",
  "adcode": "810005",
  "district": "油尖旺区",
  "address": "油尖旺区",
  "poiId": "BZ7GPE02HL",
  "location": [
   114.173654,
   22.308912
  ],
  "title": "甜蜜蜜",
  "year": 1996,
  "kind": "film",
  "scene": "黎小军骑着单车，载着李翘穿过这条大道。",
  "shot": "傍晚在路口拍车流，等红灯亮起。"
 },
 {
  "id": "hk-mongkok",
  "name": "旺角",
  "city": "香港特别行政区",
  "adcode": "810005",
  "district": "油尖旺区",
  "address": "洗衣街39号金鸡广场1楼",
  "poiId": "B0FFHWQ26Z",
  "location": [
   114.17611,
   22.318631
  ],
  "title": "旺角卡门",
  "year": 1988,
  "kind": "film",
  "scene": "霓虹招牌从两边压下来，把整条窄街盖住。",
  "shot": "夜里仰拍招牌，让字叠在一起。"
 },
 {
  "id": "hk-tinshuiwai",
  "name": "天耀邨",
  "city": "香港特别行政区",
  "adcode": "810012",
  "district": "元朗区",
  "address": "香港新界天水围天湖路2号",
  "poiId": "B073C02Z8H",
  "location": [
   114.009503,
   22.448527
  ],
  "title": "天水围的日与夜",
  "year": 2008,
  "kind": "film",
  "scene": "贵姐和张家安的日子，就在这些一模一样的楼座之间过。",
  "shot": "邨内平台往上拍楼群，傍晚刚亮灯那半小时层次最好。"
 },
 {
  "id": "hk-aplui",
  "name": "鸭寮街",
  "city": "香港特别行政区",
  "adcode": "810006",
  "district": "深水埗区",
  "address": "深水埗区",
  "poiId": "BZ7GPE029J",
  "location": [
   114.168364,
   22.326404
  ],
  "title": "无间道",
  "year": 2002,
  "kind": "film",
  "scene": "陈永仁和刘建明在鸭寮街的音响店里，一人一句地听那首《被遗忘的时光》。",
  "shot": "排档一侧往街心拍，成排的二手电器和招牌一起入画。"
 },
 {
  "id": "sh-wukang",
  "name": "武康大楼",
  "city": "上海市",
  "adcode": "310104",
  "district": "徐汇区",
  "address": "淮海中路1850号",
  "poiId": "B00155ITJ1",
  "location": [
   121.438278,
   31.20443
  ],
  "title": "色戒",
  "year": 2007,
  "kind": "film",
  "scene": "船形的转角公寓，五条路在楼下交汇。",
  "shot": "马路对面的人行道上仰拍，把整个转角收进去。"
 },
 {
  "id": "sh-wilde",
  "name": "王尔德花店",
  "city": "上海市",
  "adcode": "310104",
  "district": "徐汇区",
  "address": "五原路249号",
  "poiId": "B0G26UM5X4",
  "location": [
   121.444339,
   31.212137
  ],
  "title": "爱情神话",
  "year": 2021,
  "kind": "film",
  "scene": "皮匠师傅的摊子，就支在这家花店旁边。",
  "shot": "花店门口朝里拍，玻璃窗里那圈梧桐最像片里。"
 },
 {
  "id": "sh-datong",
  "name": "五原路 252 弄",
  "city": "上海市",
  "adcode": "310104",
  "district": "徐汇区",
  "address": "五原路252弄1-18号",
  "poiId": "B0FFG1M0NI",
  "location": [
   121.444362,
   31.212369
  ],
  "title": "爱情神话",
  "year": 2021,
  "kind": "film",
  "scene": "老白的家在这条弄堂里，进进出出都被拍过。",
  "shot": "弄堂口往里拍，让晾衣杆和红砖墙做前景。"
 },
 {
  "id": "sh-theatre",
  "name": "上海话剧艺术中心",
  "city": "上海市",
  "adcode": "310104",
  "district": "徐汇区",
  "address": "安福路288号话剧大厦",
  "poiId": "B00151E89A",
  "location": [
   121.441313,
   31.213545
  ],
  "title": "爱情神话",
  "year": 2021,
  "kind": "film",
  "scene": "开头李小姐和老白，就是在这儿看的同一场话剧。",
  "shot": "安福路门口拍台阶和海报墙。"
 },
 {
  "id": "sh-wuzhong",
  "name": "乌中市集",
  "city": "上海市",
  "adcode": "310104",
  "district": "徐汇区",
  "address": "乌鲁木齐路318号(上海图书馆地铁站2号口步行430米)",
  "poiId": "B0G3A66G7J",
  "location": [
   121.446425,
   31.211132
  ],
  "title": "好东西",
  "year": 2024,
  "kind": "film",
  "scene": "菜场里那部复古绿色的楼梯。",
  "shot": "上到二楼往下拍楼梯，等人从下面走上来。"
 },
 {
  "id": "sh-waibaidu",
  "name": "外白渡桥",
  "city": "上海市",
  "adcode": "310101",
  "district": "黄浦区",
  "address": "北苏州路111号",
  "poiId": "B00155IL1T",
  "location": [
   121.49006,
   31.242896
  ],
  "title": "苏州河",
  "year": 2000,
  "kind": "film",
  "scene": "苏州河在这里汇进黄浦江，铁桥架在水面上。",
  "shot": "黄昏在桥北拍桥体，和陆家嘴的楼一起入画。"
 },
 {
  "id": "sh-taishengyuan",
  "name": "苔圣园酒家",
  "city": "上海市",
  "adcode": "310101",
  "district": "黄浦区",
  "address": "黄河路50号(人民广场地铁站8号口步行210米)",
  "poiId": "B00153C454",
  "location": [
   121.47116,
   31.234005
  ],
  "title": "繁花",
  "year": 2023,
  "kind": "series",
  "scene": "剧里「至真园」的原型，霓虹灯牌正对着黄河路。",
  "shot": "黄河路一侧拍招牌，等华灯刚上。"
 },
 {
  "id": "sh-peacehotel",
  "name": "和平饭店",
  "city": "上海市",
  "adcode": "310101",
  "district": "黄浦区",
  "address": "南京东路20号",
  "poiId": "B00154DRA8",
  "location": [
   121.489233,
   31.239098
  ],
  "title": "繁花",
  "year": 2023,
  "kind": "series",
  "scene": "外滩那座墨绿色尖顶，剧里最认得出来的一格。",
  "shot": "外滩对面江堤上拍整栋，别贴太近。"
 },
 {
  "id": "sh-international",
  "name": "国际饭店",
  "city": "上海市",
  "adcode": "310101",
  "district": "黄浦区",
  "address": "南京西路170号",
  "poiId": "B00155R1GE",
  "location": [
   121.471513,
   31.233654
  ],
  "title": "繁花",
  "year": 2023,
  "kind": "series",
  "scene": "宝总常站着看的那个路口，楼下是蝴蝶酥的长队。",
  "shot": "黄河路口仰拍，把楼和人流一起收。"
 },
 {
  "id": "sh-shengli",
  "name": "胜利电影院",
  "city": "上海市",
  "adcode": "310109",
  "district": "虹口区",
  "address": "乍浦路408号(四川北路地铁站2号口步行340米)",
  "poiId": "B0JAXZZ2R4",
  "location": [
   121.486889,
   31.251356
  ],
  "title": "酱园弄·悬案",
  "year": 2024,
  "kind": "film",
  "scene": "乍浦路被复原成四十年代的街，招牌一路挂过去。",
  "shot": "海宁路口拍影院立面，等一辆电车经过。"
 },
 {
  "id": "sh-hebin",
  "name": "河滨大楼",
  "city": "上海市",
  "adcode": "310109",
  "district": "虹口区",
  "address": "北苏州路370号(天潼路地铁站3号口步行230米)",
  "poiId": "B00155L44T",
  "location": [
   121.483476,
   31.24335
  ],
  "title": "三十而已",
  "year": 2020,
  "kind": "series",
  "scene": "王漫妮的家，S 形的楼体沿着苏州河拐过去。",
  "shot": "苏州河北岸拍整条 S 形外立面。"
 },
 {
  "id": "sh-1933",
  "name": "1933 老场坊",
  "city": "上海市",
  "adcode": "310109",
  "district": "虹口区",
  "address": "沙泾路10号",
  "poiId": "B00155LPBC",
  "location": [
   121.491884,
   31.254559
  ],
  "title": "小时代",
  "year": 2013,
  "kind": "film",
  "scene": "伞形的廊桥绕着中庭一圈圈往上。",
  "shot": "顶层往下拍中庭，把一圈廊桥收圆。"
 },
 {
  "id": "sh-thames",
  "name": "泰晤士小镇",
  "city": "上海市",
  "adcode": "310117",
  "district": "松江区",
  "address": "三新北路900弄",
  "poiId": "B00155L4EC",
  "location": [
   121.19811,
   31.033358
  ],
  "title": "小时代",
  "year": 2013,
  "kind": "film",
  "scene": "教堂前的广场和那只红色电话亭。",
  "shot": "教堂正立面偏一点角度，避开旅行团。"
 },
 {
  "id": "sh-guo-tai",
  "name": "国泰电影院",
  "city": "上海市",
  "adcode": "310101",
  "district": "黄浦区",
  "address": "淮海中路870号(陕西南路地铁站3号口旁)",
  "poiId": "B001526481",
  "location": [
   121.461337,
   31.218158
  ],
  "title": "好东西",
  "year": 2024,
  "kind": "film",
  "scene": "王铁梅从国泰门口匆匆走过，紫酱红的砖墙一闪而过。",
  "shot": "马路对面等一次绿灯，把整面立面和「CATHAY」一起拍进来。"
 },
 {
  "id": "sh-zhangyuan",
  "name": "张园",
  "city": "上海市",
  "adcode": "310106",
  "district": "静安区",
  "address": "茂名北路258号(南京西路地铁站13号口步行50米)",
  "poiId": "B00155QIPB",
  "location": [
   121.460064,
   31.227971
  ],
  "title": "繁花",
  "year": 2023,
  "kind": "series",
  "scene": "雪芝家就在这片石库门里，木窗和八仙桌都是当年的旧物。",
  "shot": "茂名北路一侧拍泰兴路大弄堂，让两侧山墙一路收进去。"
 },
 {
  "id": "bj-gongwangfu",
  "name": "恭王府",
  "city": "北京市",
  "adcode": "110102",
  "district": "西城区",
  "address": "前海西街17号",
  "poiId": "B000A645D9",
  "location": [
   116.386315,
   39.937222
  ],
  "title": "阳光灿烂的日子",
  "year": 1995,
  "kind": "film",
  "scene": "马小军在大院和花园里奔跑的夏天。",
  "shot": "后花园的长廊往里拍，让廊柱一格一格退远。"
 },
 {
  "id": "bj-meilanfang",
  "name": "梅兰芳纪念馆",
  "city": "北京市",
  "adcode": "110102",
  "district": "西城区",
  "address": "什刹海街道什刹海街道德胜门内大街护国寺街9号",
  "poiId": "B000A34706",
  "location": [
   116.3794,
   39.935539
  ],
  "title": "霸王别姬",
  "year": 1993,
  "kind": "film",
  "scene": "程蝶衣的家，一座规规矩矩的四合院。",
  "shot": "正房前的院子里拍，用门框做取景框。"
 },
 {
  "id": "bj-duanqirui",
  "name": "段祺瑞执政府旧址",
  "city": "北京市",
  "adcode": "110101",
  "district": "东城区",
  "address": "张自忠路3号(张自忠路地铁站A西北口步行160米)",
  "poiId": "B000A81INF",
  "location": [
   116.415071,
   39.934112
  ],
  "title": "阳光灿烂的日子",
  "year": 1995,
  "kind": "film",
  "scene": "马小军沿着这座西式建筑的房顶走，全片大部分场景在这儿。",
  "shot": "院墙外沿街拍立面，院内不对外开放。"
 },
 {
  "id": "bj-moscow",
  "name": "莫斯科餐厅",
  "city": "北京市",
  "adcode": "110102",
  "district": "西城区",
  "address": "展览路街道西直门外大街135号",
  "poiId": "B0FFHE5TUT",
  "location": [
   116.343,
   39.940184
  ],
  "title": "阳光灿烂的日子",
  "year": 1995,
  "kind": "film",
  "scene": "「老莫」，那年月在北京吃西餐的地方。",
  "shot": "门口拍那块招牌和旋转门。"
 },
 {
  "id": "bj-shichahai",
  "name": "什刹海",
  "city": "北京市",
  "adcode": "110102",
  "district": "西城区",
  "address": "地安门西大街49号",
  "poiId": "B000A7O5PK",
  "location": [
   116.385121,
   39.941893
  ],
  "title": "甲方乙方",
  "year": 1997,
  "kind": "film",
  "scene": "冬天的冰场，夏天的荷塘，都是片里的北京。",
  "shot": "银锭桥上拍湖面，晴天能看见西山。"
 },
 {
  "id": "bj-xiaojinsi",
  "name": "小金丝胡同",
  "city": "北京市",
  "adcode": "110102",
  "district": "西城区",
  "address": "西城区",
  "poiId": "B0FFGQ7ASV",
  "location": [
   116.391646,
   39.938392
  ],
  "title": "老炮儿",
  "year": 2015,
  "kind": "film",
  "scene": "六爷住的那条胡同，窄得只够过一辆自行车。",
  "shot": "胡同口往里拍，等一个人走进光里。"
 },
 {
  "id": "bj-798",
  "name": "798·751 园区",
  "city": "北京市",
  "adcode": "110105",
  "district": "朝阳区",
  "address": "酒仙桥路4号",
  "poiId": "B000A81FY5",
  "location": [
   116.494784,
   39.985063
  ],
  "title": "失恋33天",
  "year": 2011,
  "kind": "film",
  "scene": "老厂房改的画廊，管道还挂在头顶。",
  "shot": "包豪斯厂房前拍锯齿形屋顶和烟囱。"
 },
 {
  "id": "bj-sanlitun",
  "name": "三里屯太古里",
  "city": "北京市",
  "adcode": "110105",
  "district": "朝阳区",
  "address": "三里屯路11、19号院(工人体育场地铁站D口步行240米)",
  "poiId": "B0FFFT5A1C",
  "location": [
   116.45399,
   39.934871
  ],
  "title": "失恋33天",
  "year": 2011,
  "kind": "film",
  "scene": "北京最热闹的那片商业街。",
  "shot": "南区广场二层往外拍，让玻璃幕墙反光。"
 },
 {
  "id": "bj-tanzhesi",
  "name": "潭柘寺",
  "city": "北京市",
  "adcode": "110109",
  "district": "门头沟区",
  "address": "潭柘寺镇潭柘山下",
  "poiId": "B000A0B46C",
  "location": [
   116.0306,
   39.903428
  ],
  "title": "非诚勿扰2",
  "year": 2010,
  "kind": "film",
  "scene": "山门、古树与一路向上的石阶。",
  "shot": "山门前仰拍古树和匾额。"
 },
 {
  "id": "bj-mutianyu",
  "name": "慕田峪长城",
  "city": "北京市",
  "adcode": "110116",
  "district": "怀柔区",
  "address": "渤海镇慕田峪村",
  "poiId": "B000A09F5A",
  "location": [
   116.565052,
   40.431668
  ],
  "title": "非诚勿扰2",
  "year": 2010,
  "kind": "film",
  "scene": "长城一段段爬上山脊。",
  "shot": "十四号敌楼往西拍，城墙的曲线最完整。"
 },
 {
  "id": "bj-cuandixia",
  "name": "爨底下村",
  "city": "北京市",
  "adcode": "110109",
  "district": "门头沟区",
  "address": "斋堂镇",
  "poiId": "B000AA6T53",
  "location": [
   115.646083,
   39.995675
  ],
  "title": "手机",
  "year": 2003,
  "kind": "film",
  "scene": "整座村子用石头垒在坡上，屋顶一层层错开。",
  "shot": "村口高处往下拍，让屋顶铺满画面。"
 },
 {
  "id": "bj-gubei",
  "name": "古北水镇",
  "city": "北京市",
  "adcode": "110118",
  "district": "密云区",
  "address": "古北口镇司马台村(京承高速司马台长城出口向北2公里)",
  "poiId": "B000AABXEH",
  "location": [
   117.277314,
   40.654264
  ],
  "title": "邪不压正",
  "year": 2018,
  "kind": "film",
  "scene": "屋顶上的戏，背后就是司马台长城。",
  "shot": "镇里高处拍屋顶与长城同框。"
 },
 {
  "id": "bj-baita",
  "name": "妙应寺白塔",
  "city": "北京市",
  "adcode": "110102",
  "district": "西城区",
  "address": "阜成门内大街171号",
  "poiId": "B000A7H0F3",
  "location": [
   116.363323,
   39.925652
  ],
  "title": "白塔之光",
  "year": 2023,
  "kind": "film",
  "scene": "白塔从胡同的屋顶之间露出来。",
  "shot": "白塔寺东夹道往西拍，红墙夹着白塔。"
 },
 {
  "id": "bj-greatwallhouse",
  "name": "长城脚下的公社",
  "city": "北京市",
  "adcode": "110119",
  "district": "延庆区",
  "address": "八达岭镇石佛寺村京藏高速路水关长城G53出口",
  "poiId": "B0MBGS3D4Q",
  "location": [
   116.058429,
   40.341381
  ],
  "title": "春娇与志明",
  "year": 2012,
  "kind": "film",
  "scene": "山里的那排建筑师别墅。",
  "shot": "竹屋外的平台上拍山谷。"
 },
 {
  "id": "bj-jingshan",
  "name": "景山公园万春亭",
  "city": "北京市",
  "adcode": "110102",
  "district": "西城区",
  "address": "景山西街44号景山公园内",
  "poiId": "B0FFFVCIGR",
  "location": [
   116.396715,
   39.924863
  ],
  "title": "北京爱情故事",
  "year": 2014,
  "kind": "film",
  "scene": "从万春亭望下去，整座紫禁城在脚下。",
  "shot": "万春亭南侧栏杆边，日落前一小时。"
 },
 {
  "id": "hz-duanqiao",
  "name": "断桥残雪",
  "city": "杭州市",
  "adcode": "330106",
  "district": "西湖区",
  "address": "龙井路1号杭州西湖风景名胜区内(东北角)",
  "poiId": "B023B01EE6",
  "location": [
   120.151347,
   30.258151
  ],
  "title": "新白娘子传奇",
  "year": 1992,
  "kind": "series",
  "scene": "水漫金山之后，许仙和白素贞在断桥上重逢。",
  "shot": "清晨从北山街一侧拍，让保俶塔进背景。"
 },
 {
  "id": "hz-guanshan",
  "name": "鹳山·龟川阁",
  "city": "杭州市",
  "adcode": "330111",
  "district": "富阳区",
  "address": "鹳山路2号",
  "poiId": "B023B073N7",
  "location": [
   119.964008,
   30.046052
  ],
  "title": "春江水暖",
  "year": 2019,
  "kind": "film",
  "scene": "片头那只长镜头，从龟川阁前的一江春水慢慢展开。",
  "shot": "江边石滩凉亭，复刻海报的构图。"
 },
 {
  "id": "hz-shililangdang",
  "name": "十里琅珰",
  "city": "杭州市",
  "adcode": "330106",
  "district": "西湖区",
  "address": "郊万林背山五云山间龙井村(近梅家坞)",
  "poiId": "B0FFFAFFBT",
  "location": [
   120.099351,
   30.207115
  ],
  "title": "草木人间",
  "year": 2023,
  "kind": "film",
  "scene": "开篇的「喊山」，人站在山脊上朝远处喊。",
  "shot": "步道最高处回拍茶山，一层层往远处退。"
 },
 {
  "id": "hz-zhijiang",
  "name": "浙江大学之江校区",
  "city": "杭州市",
  "adcode": "330106",
  "district": "西湖区",
  "address": "之江路51号",
  "poiId": "B0FFFDSZKV",
  "location": [
   120.124889,
   30.19264
  ],
  "title": "唐山大地震",
  "year": 2010,
  "kind": "film",
  "scene": "方登读书的校园，红砖房和青苔地。",
  "shot": "钟楼前拍整排红砖立面。"
 },
 {
  "id": "hz-xixi",
  "name": "西溪湿地·深潭口",
  "city": "杭州市",
  "adcode": "330106",
  "district": "西湖区",
  "address": "天目山路518号西溪国家湿地公园内(东北角)",
  "poiId": "B0FFGM2N0V",
  "location": [
   120.068661,
   30.27271
  ],
  "title": "非诚勿扰",
  "year": 2008,
  "kind": "film",
  "scene": "葛优和舒淇坐着摇橹船，从这片水巷里划进去。",
  "shot": "深潭口那棵百年古樟下，往水面拍。"
 },
 {
  "id": "hz-huangongwang",
  "name": "黄公望隐居地",
  "city": "杭州市",
  "adcode": "330111",
  "district": "富阳区",
  "address": "黄公望村(黄公望纪念馆)",
  "poiId": "B023B1990G",
  "location": [
   120.011553,
   30.087764
  ],
  "title": "天机·富春山居图",
  "year": 2013,
  "kind": "film",
  "scene": "《富春山居图》画的就是这一带山水。",
  "shot": "小洞天一带拍江面和对岸的山。"
 },
 {
  "id": "hz-xiangjisi",
  "name": "香积寺",
  "city": "杭州市",
  "adcode": "330105",
  "district": "拱墅区",
  "address": "香积寺巷1号(近信义坊)",
  "poiId": "B023B09YPP",
  "location": [
   120.146556,
   30.298666
  ],
  "title": "天机·富春山居图",
  "year": 2013,
  "kind": "film",
  "scene": "片尾，女主回到这座运河边的寺庙。",
  "shot": "大兜路一侧拍铜殿和塔。"
 },
 {
  "id": "hz-xinyifang",
  "name": "信义坊",
  "city": "杭州市",
  "adcode": "330105",
  "district": "拱墅区",
  "address": "湖墅街道小区11幢",
  "poiId": "B0L02ZNHBP",
  "location": [
   120.143809,
   30.294709
  ],
  "title": "80后",
  "year": 2010,
  "kind": "film",
  "scene": "运河边的老街，片里那间玻璃房。",
  "shot": "河边步道拍玻璃房和桥。"
 },
 {
  "id": "hz-xiangshan",
  "name": "中国美术学院象山校区",
  "city": "杭州市",
  "adcode": "330106",
  "district": "西湖区",
  "address": "转塘街道象山村352号",
  "poiId": "B023B1A0E1",
  "location": [
   120.07669,
   30.155446
  ],
  "title": "80后",
  "year": 2010,
  "kind": "film",
  "scene": "校园里的清水墙和坡屋顶。",
  "shot": "水岸山居前拍那面斜墙。"
 },
 {
  "id": "hz-gongchenqiao",
  "name": "拱宸桥",
  "city": "杭州市",
  "adcode": "330105",
  "district": "拱墅区",
  "address": "桥弄街1号",
  "poiId": "B023B1BGM6",
  "location": [
   120.139844,
   30.318101
  ],
  "title": "运河边的人们",
  "year": 2022,
  "kind": "series",
  "scene": "京杭大运河到杭州，就从这座桥下过。",
  "shot": "桥西街区一侧拍桥洞和夜灯。"
 },
 {
  "id": "hz-qianwangci",
  "name": "钱王祠",
  "city": "杭州市",
  "adcode": "330102",
  "district": "上城区",
  "address": "南山路11号",
  "poiId": "B0FFFESC91",
  "location": [
   120.157932,
   30.242848
  ],
  "title": "太平年",
  "year": 2026,
  "kind": "series",
  "scene": "纳土归宋的那场戏，就在这座祠里。",
  "shot": "表忠观牌坊前用广角拍全景。"
 },
 {
  "id": "hz-shouchang",
  "name": "寿昌古镇",
  "city": "杭州市",
  "adcode": "330182",
  "district": "建德市",
  "address": "寿昌镇东昌路与中山路交叉口西南100米",
  "poiId": "B0G33CY7JD",
  "location": [
   119.220483,
   29.359257
  ],
  "title": "剑来",
  "year": 2025,
  "kind": "series",
  "scene": "剧里的青石长街，从镇口一直铺到巷尾。",
  "shot": "东昌路牌坊下往里拍，让两侧木排门一重重叠上去。"
 },
 {
  "id": "hz-yuniaoji",
  "name": "玉鸟集",
  "city": "杭州市",
  "adcode": "330110",
  "district": "余杭区",
  "address": "良渚文化村良渚街道玉鸟街与荀甫路交叉口向西300米",
  "poiId": "B0I0HRRTKG",
  "location": [
   120.029146,
   30.3655
  ],
  "title": "蜜语纪",
  "year": 2025,
  "kind": "series",
  "scene": "镜头里那条坡屋顶的小街，两侧都是低矮的铺子。",
  "shot": "坡道中段往上拍，让屋顶线和远处的山连成一片。"
 },
 {
  "id": "hz-shenao",
  "name": "深澳古村",
  "city": "杭州市",
  "adcode": "330122",
  "district": "桐庐县",
  "address": "深澳清源村(近环溪古镇)",
  "poiId": "B0FFJ0DTAE",
  "location": [
   119.839215,
   29.851168
  ],
  "title": "想把你和时间藏起来",
  "year": 2025,
  "kind": "series",
  "scene": "片中的水塘和祠堂，就架在村口那几级石阶前。",
  "shot": "水塘对岸拍整片粉墙倒影，等水面静下来再按。"
 },
 {
  "id": "hz-wuliuxiang",
  "name": "五柳巷历史街区",
  "city": "杭州市",
  "adcode": "330102",
  "district": "上城区",
  "address": "小营街道斗富二桥西河下9号附近",
  "poiId": "B0FFFA3PD5",
  "location": [
   120.176615,
   30.242162
  ],
  "title": "爱你",
  "year": 2025,
  "kind": "series",
  "scene": "沿着东河走的那几场戏，白墙和河埠头轮着出现。",
  "shot": "斗富二桥桥面往北拍，把河道和两侧白墙一起收进去。"
 },
 {
  "id": "jm-meijiadayuan",
  "name": "梅家大院",
  "city": "江门市",
  "adcode": "440781",
  "district": "台山市",
  "address": "端芬镇六乡村",
  "poiId": "B02EE01XLY",
  "location": [
   112.747211,
   22.041529
  ],
  "title": "让子弹飞",
  "year": 2010,
  "kind": "film",
  "scene": "鹅城的主街，黄四郎的宅子就在这条骑楼方阵里。",
  "shot": "站在大院正中朝牌坊方向拍，让两侧骑楼收成一个透视。"
 },
 {
  "id": "jm-ziliduncun",
  "name": "自力村碉楼群",
  "city": "江门市",
  "adcode": "440783",
  "district": "开平市",
  "address": "塘口镇",
  "poiId": "B0FFGKNGRU",
  "location": [
   112.580081,
   22.369751
  ],
  "title": "让子弹飞",
  "year": 2010,
  "kind": "film",
  "scene": "黄四郎的家——铭石楼就立在稻田后面。",
  "shot": "从村口水塘边取景，把碉楼和倒影一起收进去。"
 },
 {
  "id": "jm-chikanggu",
  "name": "赤坎华侨古镇",
  "city": "江门市",
  "adcode": "440783",
  "district": "开平市",
  "address": "赤坎镇堤东路18号赤坎·广东华侨国际旅游度假区内(南侧)",
  "poiId": "B0KKVUTB1O",
  "location": [
   112.589483,
   22.321106
  ],
  "title": "一代宗师",
  "year": 2013,
  "kind": "film",
  "scene": "叶问与宫二交手的那条骑楼长街。",
  "shot": "站在街心低机位，让骑楼往画面深处退。"
 },
 {
  "id": "jm-guanzutushuguan",
  "name": "关族图书馆",
  "city": "江门市",
  "adcode": "440783",
  "district": "开平市",
  "address": "赤坎镇堤东路18号赤坎·广东华侨国际旅游度假区(西南角)",
  "poiId": "B0HRPZ4U5S",
  "location": [
   112.58521,
   22.319401
  ],
  "title": "一代宗师",
  "year": 2013,
  "kind": "film",
  "scene": "叶问与宫二在图书馆里那场对手戏。",
  "shot": "从阅览室门口往里拍，让天井的光落在长桌上。"
 },
 {
  "id": "jm-changdijie",
  "name": "长堤历史文化街区",
  "city": "江门市",
  "adcode": "440703",
  "district": "蓬江区",
  "address": "堤中路与宝善路交叉口东北180米",
  "poiId": "B0J3DMJBQW",
  "location": [
   113.090424,
   22.579093
  ],
  "title": "狂飙",
  "year": 2023,
  "kind": "series",
  "scene": "高启强卖小灵通的那条街，也是安欣追人的地方。",
  "shot": "沿河堤走，把骑楼和江面一起入画。"
 },
 {
  "id": "jm-taichengjie",
  "name": "台山历史文化街区",
  "city": "江门市",
  "adcode": "440781",
  "district": "台山市",
  "address": "祥兴街1号",
  "poiId": "B0LGPAKMDO",
  "location": [
   112.804625,
   22.372797
  ],
  "title": "狂飙",
  "year": 2023,
  "kind": "series",
  "scene": "老厂街一带的骑楼，剧里反复出现。",
  "shot": "站在南门路口，顺着骑楼廊柱往北拍。"
 },
 {
  "id": "jm-gangningxu",
  "name": "冈宁影视城",
  "city": "江门市",
  "adcode": "440781",
  "district": "台山市",
  "address": "冈宁村",
  "poiId": "B0FFGM01H3",
  "location": [
   112.74465,
   22.37484
  ],
  "title": "一代宗师",
  "year": 2013,
  "kind": "film",
  "scene": "民国街景，两层骑楼夹着一条丁字街。",
  "shot": "从街口正面拍，把红黄蓝玻璃窗都收进来。"
 },
 {
  "id": "jm-feishatan",
  "name": "上川岛飞沙滩",
  "city": "江门市",
  "adcode": "440781",
  "district": "台山市",
  "address": "飞霞路35号之36号",
  "poiId": "B0FFGX2KTD",
  "location": [
   112.805069,
   21.696099
  ],
  "title": "狂飙",
  "year": 2023,
  "kind": "series",
  "scene": "高启强海边追逐戏的那段沙滩。",
  "shot": "站在沙滩尽头回望，让海浪线和脚印同时入镜。"
 },
 {
  "id": "jm-majianglong",
  "name": "马降龙碉楼群",
  "city": "江门市",
  "adcode": "440783",
  "district": "开平市",
  "address": "开平碉楼与村落西南侧",
  "poiId": "B0FFG2CDTG",
  "location": [
   112.567945,
   22.286031
  ],
  "title": "让子弹飞",
  "year": 2010,
  "kind": "film",
  "scene": "竹林里的碉楼群。",
  "shot": "从竹林小径往外拍，碉楼从竹叶缝里露出来。"
 },
 {
  "id": "qd-badaguan",
  "name": "八大关风景区",
  "city": "青岛市",
  "adcode": "370202",
  "district": "市南区",
  "address": "山海关路19号",
  "poiId": "B0214019EF",
  "location": [
   120.346871,
   36.050617
  ],
  "title": "送你一朵小红花",
  "year": 2020,
  "kind": "film",
  "scene": "韦一航骑车穿过的那条梧桐坡道。",
  "shot": "紫荆关路往南走到海边，回拍坡道。"
 },
 {
  "id": "qd-taipingshan",
  "name": "太平山索道",
  "city": "青岛市",
  "adcode": "370202",
  "district": "市南区",
  "address": "八大关街道文登路28号青岛中山公园内",
  "poiId": "B0FFGPP67O",
  "location": [
   120.359331,
   36.065367
  ],
  "title": "送你一朵小红花",
  "year": 2020,
  "kind": "film",
  "scene": "从索道上俯瞰红瓦绿树。",
  "shot": "坐上行段，等缆车过树冠时往外拍。"
 },
 {
  "id": "qd-erzhong",
  "name": "青岛二中分校",
  "city": "青岛市",
  "adcode": "370202",
  "district": "市南区",
  "address": "江西路70号(江西路地铁站C口步行290米)",
  "poiId": "B021403209",
  "location": [
   120.391196,
   36.075639
  ],
  "title": "最好的我们",
  "year": 2016,
  "kind": "series",
  "scene": "振华中学的原型，耿耿余淮的校门。",
  "shot": "站在校门斜对面，把校牌和梧桐一起拍。"
 },
 {
  "id": "qd-xinhaoshan",
  "name": "信号山公园",
  "city": "青岛市",
  "adcode": "370202",
  "district": "市南区",
  "address": "龙山路16号甲",
  "poiId": "B021401767",
  "location": [
   120.331561,
   36.066446
  ],
  "title": "最好的我们",
  "year": 2016,
  "kind": "series",
  "scene": "振华少年春游喊话的山顶。",
  "shot": "上到旋转观景楼平台，朝老城方向拍。"
 },
 {
  "id": "qd-jidi",
  "name": "青岛极地海洋世界",
  "city": "青岛市",
  "adcode": "370212",
  "district": "崂山区",
  "address": "东海东路60号海合安·青岛极地海洋公园(西南角)",
  "poiId": "B0MUXRA9ZH",
  "location": [
   120.441675,
   36.068125
  ],
  "title": "海洋天堂",
  "year": 2010,
  "kind": "film",
  "scene": "父亲带自闭症儿子看海豚的那片玻璃前。",
  "shot": "站在海底隧道中段，等鱼群游过来。"
 },
 {
  "id": "qd-dongfangyingdu",
  "name": "东方影都",
  "city": "青岛市",
  "adcode": "370211",
  "district": "黄岛区",
  "address": "星海滩路与滨海大道交叉口西北180米",
  "poiId": "B0LBFUTGIL",
  "location": [
   120.099199,
   35.903407
  ],
  "title": "流浪地球",
  "year": 2019,
  "kind": "film",
  "scene": "太空舱和地下城的棚拍都在这里。",
  "shot": "产业园门口的水景广场，仰拍园区招牌。"
 },
 {
  "id": "qd-xihai",
  "name": "西海美术馆",
  "city": "青岛市",
  "adcode": "370211",
  "district": "黄岛区",
  "address": "银沙滩路1111号",
  "poiId": "B0HGV5Q8HL",
  "location": [
   120.184987,
   35.914054
  ],
  "title": "流浪地球2",
  "year": 2023,
  "kind": "film",
  "scene": "太空电梯的起点就在馆外海滨步道。",
  "shot": "从美术馆外廊往外拍，让海平线接住建筑曲线。"
 },
 {
  "id": "qd-fushanlu30",
  "name": "福山路30号",
  "city": "青岛市",
  "adcode": "370202",
  "district": "市南区",
  "address": "市南区",
  "poiId": "B0FFGQGGVA",
  "location": [
   120.337442,
   36.06106
  ],
  "title": "送你一朵小红花",
  "year": 2020,
  "kind": "film",
  "scene": "韦一航的家。",
  "shot": "站在坡下往上拍，把红瓦坡屋顶收进来。"
 },
 {
  "id": "qd-youyuli",
  "name": "有余里",
  "city": "青岛市",
  "adcode": "370203",
  "district": "市北区",
  "address": "长山路13号",
  "poiId": "B0FFK860P6",
  "location": [
   120.328125,
   36.083715
  ],
  "title": "抓娃娃",
  "year": 2024,
  "kind": "film",
  "scene": "西虹市的里院，马继业跑过的青石板。",
  "shot": "从天井中心仰拍一圈回廊。"
 },
 {
  "id": "qd-dabaodao",
  "name": "大鲍岛里院",
  "city": "青岛市",
  "adcode": "370203",
  "district": "市北区",
  "address": "市场三路19号105室(中山路地铁站A口步行340米)",
  "poiId": "B0K6XS4QS2",
  "location": [
   120.321228,
   36.074144
  ],
  "title": "莫斯科行动",
  "year": 2023,
  "kind": "film",
  "scene": "老里院改造的街区。",
  "shot": "从中山路拐进大鲍岛，站在巷口平视。"
 },
 {
  "id": "qd-liutingjichang",
  "name": "流亭机场",
  "city": "青岛市",
  "adcode": "370214",
  "district": "城阳区",
  "address": "流亭机场新郑路5号(流亭地铁站B口步行480米)",
  "poiId": "B0FFGFVHFT",
  "location": [
   120.385853,
   36.271331
  ],
  "title": "流浪地球2",
  "year": 2023,
  "kind": "film",
  "scene": "机库改的太空基地。",
  "shot": "在航站楼外的空地，把塔台和跑道一起拍。"
 },
 {
  "id": "qd-zhanqiao",
  "name": "栈桥",
  "city": "青岛市",
  "adcode": "370202",
  "district": "市南区",
  "address": "市南区",
  "poiId": "B0IA3PI63W",
  "location": [
   120.319841,
   36.060317
  ],
  "title": "早安，冬日海",
  "year": 2015,
  "kind": "film",
  "scene": "冬天海鸥落在回澜阁前的栏杆上。",
  "shot": "从回澜阁往回拍，把海鸥群和岸线一起收。"
 },
 {
  "id": "xm-zhenbanglu",
  "name": "镇邦路",
  "city": "厦门市",
  "adcode": "350203",
  "district": "思明区",
  "address": "思明区",
  "poiId": "B0FFGQQMAG",
  "location": [
   118.075847,
   24.454897
  ],
  "title": "疯狂的赛车",
  "year": 2009,
  "kind": "film",
  "scene": "耿浩开车反复经过的 Y 字骑楼路口。",
  "shot": "站在路口斜对角，把两条骑楼街一起拍。"
 },
 {
  "id": "xm-renmintiyuchang",
  "name": "厦门人民体育场",
  "city": "厦门市",
  "adcode": "350203",
  "district": "思明区",
  "address": "幸福路与厦禾路交汇处",
  "poiId": "B0250043T9",
  "location": [
   118.086577,
   24.460475
  ],
  "title": "西虹市首富",
  "year": 2018,
  "kind": "film",
  "scene": "王多鱼踢假球的大翔队主场。",
  "shot": "从看台最高一排往下拍，把球场草坪收满。"
 },
 {
  "id": "xm-huaxinlu",
  "name": "华新路",
  "city": "厦门市",
  "adcode": "350203",
  "district": "思明区",
  "address": "思明区",
  "poiId": "B0FFGQPMWD",
  "location": [
   118.087971,
   24.459705
  ],
  "title": "左耳",
  "year": 2015,
  "kind": "film",
  "scene": "小耳朵李珥家就在这条路上。",
  "shot": "从巷口往里走，拍炮仗花爬满的院墙。"
 },
 {
  "id": "xm-yizhong",
  "name": "厦门一中",
  "city": "厦门市",
  "adcode": "350203",
  "district": "思明区",
  "address": "开元街道育秀社区文园路75号",
  "poiId": "B0MG2N1B2K",
  "location": [
   118.098575,
   24.459675
  ],
  "title": "快把我哥带走",
  "year": 2018,
  "kind": "film",
  "scene": "时分时秒的学校。",
  "shot": "站在校门外的天桥，俯拍放学人流。"
 },
 {
  "id": "xm-jimeicaijing",
  "name": "集美大学财经学院",
  "city": "厦门市",
  "adcode": "350211",
  "district": "集美区",
  "address": "集美街道石鼓路78号",
  "poiId": "B025003LP2",
  "location": [
   118.100964,
   24.571132
  ],
  "title": "左耳",
  "year": 2015,
  "kind": "film",
  "scene": "天一中学的原型。",
  "shot": "从嘉庚建筑的回廊外拍，把拱券和红砖一起收。"
 },
 {
  "id": "xm-shapowei",
  "name": "沙坡尾",
  "city": "厦门市",
  "adcode": "350203",
  "district": "思明区",
  "address": "思明区",
  "poiId": "B0FFGQNO60",
  "location": [
   118.087854,
   24.43799
  ],
  "title": "我的早更女友",
  "year": 2014,
  "kind": "film",
  "scene": "避风坞边的那场告白。",
  "shot": "站在避风坞木栈道上，朝渔船方向拍。"
 },
 {
  "id": "xm-yongchunlu14",
  "name": "鼓浪屿永春路14号",
  "city": "厦门市",
  "adcode": "350203",
  "district": "思明区",
  "address": "思明区",
  "poiId": "B0FFGQQBSR",
  "location": [
   118.068204,
   24.443063
  ],
  "title": "云水谣",
  "year": 2006,
  "kind": "film",
  "scene": "陈秋水与王碧云定情的那栋老别墅。",
  "shot": "从巷口拍门廊，让三角梅压住画面上沿。"
 },
 {
  "id": "xm-gulangyu",
  "name": "鼓浪屿",
  "city": "厦门市",
  "adcode": "350203",
  "district": "思明区",
  "address": "思明区",
  "poiId": "B0FFGIJ31G",
  "location": [
   118.066102,
   24.446214
  ],
  "title": "第一炉香",
  "year": 2020,
  "kind": "film",
  "scene": "葛薇龙初到香港的那条坡道。",
  "shot": "从日光岩下的石阶往下拍，把屋顶和海一起收。"
 },
 {
  "id": "xm-bashi",
  "name": "第八市场",
  "city": "厦门市",
  "adcode": "350203",
  "district": "思明区",
  "address": "开禾路44号",
  "poiId": "B0JG9C6ZWG",
  "location": [
   118.075017,
   24.457902
  ],
  "title": "快把我哥带走",
  "year": 2018,
  "kind": "film",
  "scene": "时分骑车穿过的老菜市。",
  "shot": "站在市场入口，让摊位和招牌挤满画面。"
 },
 {
  "id": "xm-huandaolu",
  "name": "环岛路",
  "city": "厦门市",
  "adcode": "350206",
  "district": "湖里区",
  "address": "湖里区",
  "poiId": "B0IA3YLDMF",
  "location": [
   118.156407,
   24.545715
  ],
  "title": "西虹市首富",
  "year": 2018,
  "kind": "film",
  "scene": "夏竹出走时走过的那段海边公路。",
  "shot": "在音乐广场附近，把海岸线和骑行道一起拍。"
 },
 {
  "id": "xm-yanwudaqiao",
  "name": "演武大桥",
  "city": "厦门市",
  "adcode": "350203",
  "district": "思明区",
  "address": "思明区",
  "poiId": "B0FFFAEOXO",
  "location": [
   118.089166,
   24.434014
  ],
  "title": "烈日灼心",
  "year": 2015,
  "kind": "film",
  "scene": "桥上跨年飙车那段。",
  "shot": "从桥下沙滩仰拍桥身，把车流拉成线。"
 },
 {
  "id": "xm-tieluwenhua",
  "name": "铁路文化公园",
  "city": "厦门市",
  "adcode": "350203",
  "district": "思明区",
  "address": "厦港街道思明南路439号(万石湖西北面)",
  "poiId": "B02500S5YS",
  "location": [
   118.086824,
   24.445089
  ],
  "title": "快把我哥带走",
  "year": 2018,
  "kind": "film",
  "scene": "兄妹放学必经的那条隧道。",
  "shot": "站在隧道口往里拍，让轨道消失点居中。"
 },
 {
  "id": "cd-dongjiaojuyi",
  "name": "东郊记忆",
  "city": "成都市",
  "adcode": "510108",
  "district": "成华区",
  "address": "跳蹬河街道建设南支路1号",
  "poiId": "B001C8NUD2",
  "location": [
   104.122906,
   30.668697
  ],
  "title": "前任3",
  "year": 2017,
  "kind": "film",
  "scene": "孟云扮成至尊宝喊「我爱你」的那片厂房。",
  "shot": "在红光电子管厂老烟囱下，仰拍厂房天际线。"
 },
 {
  "id": "cd-xicundayuan",
  "name": "西村大院",
  "city": "成都市",
  "adcode": "510105",
  "district": "青羊区",
  "address": "贝森北路1号",
  "poiId": "B0FFG75NYP",
  "location": [
   104.002572,
   30.670628
  ],
  "title": "春树",
  "year": 2025,
  "kind": "film",
  "scene": "缓坡跑道绕着院子转一整圈。",
  "shot": "上到二楼环形跑道，顺着坡道往下拍。"
 },
 {
  "id": "cd-taiguli",
  "name": "太古里",
  "city": "成都市",
  "adcode": "510104",
  "district": "锦江区",
  "address": "中纱帽街8号",
  "poiId": "B0FFF6X49V",
  "location": [
   104.083809,
   30.653358
  ],
  "title": "前任3",
  "year": 2017,
  "kind": "film",
  "scene": "男女主角擦肩而过的那个广场。",
  "shot": "站在广场中轴，把川西坡屋顶和大慈寺一起收。"
 },
 {
  "id": "cd-jiuyanqiao",
  "name": "九眼桥",
  "city": "成都市",
  "adcode": "510104",
  "district": "锦江区",
  "address": "锦江区",
  "poiId": "B0FFGQ5RIP",
  "location": [
   104.08958,
   30.640332
  ],
  "title": "前任3",
  "year": 2017,
  "kind": "film",
  "scene": "成都夜生活的标志，沿河灯一排排亮。",
  "shot": "在合江亭对岸，拍廊桥灯光落在水面。"
 },
 {
  "id": "cd-xiongmaota",
  "name": "天府熊猫塔",
  "city": "成都市",
  "adcode": "510108",
  "district": "成华区",
  "address": "猛追湾街道猛追湾街道猛追湾街道猛追湾街168号成都339购物中心",
  "poiId": "B001C7X80K",
  "location": [
   104.09458,
   30.662303
  ],
  "title": "前任3",
  "year": 2017,
  "kind": "film",
  "scene": "片头一闪而过的城市鸟瞰。",
  "shot": "从猛追湾河边往上拍，让塔身高出楼群。"
 },
 {
  "id": "cd-kongganghuatian",
  "name": "空港花田",
  "city": "成都市",
  "adcode": "510116",
  "district": "双流区",
  "address": "胜利镇牧华路(菜鸟网络成都双流园区东)",
  "poiId": "B0FFJ5WOWB",
  "location": [
   103.93052,
   30.503254
  ],
  "title": "中国机长",
  "year": 2019,
  "kind": "film",
  "scene": "8633 降落时人群站在坡上张望。",
  "shot": "站在花田观景台，等飞机从头顶压下来。"
 },
 {
  "id": "cd-guihu",
  "name": "桂湖公园",
  "city": "成都市",
  "adcode": "510114",
  "district": "新都区",
  "address": "桂湖西路3号桂湖森林广场内",
  "poiId": "B0FFHFYQJD",
  "location": [
   104.159079,
   30.822617
  ],
  "title": "小小的我",
  "year": 2024,
  "kind": "film",
  "scene": "刘春和陪外婆在湖边散步。",
  "shot": "从荷塘对岸拍亭子，让荷叶铺满前景。"
 },
 {
  "id": "cd-wudongtian",
  "name": "青城山五洞天",
  "city": "成都市",
  "adcode": "510181",
  "district": "都江堰市",
  "address": "青城山镇青城村2组青城山景区",
  "poiId": "B0FFG6PXDU",
  "location": [
   103.561458,
   30.901904
  ],
  "title": "西游记",
  "year": 1986,
  "kind": "series",
  "scene": "孙悟空学艺的方寸山。",
  "shot": "站在道观山门外，顺着石阶往上拍。"
 },
 {
  "id": "cd-erwangmiao",
  "name": "都江堰二王庙",
  "city": "成都市",
  "adcode": "510181",
  "district": "都江堰市",
  "address": "百花岭路3号",
  "poiId": "B001C072UK",
  "location": [
   103.613164,
   31.004354
  ],
  "title": "西游记",
  "year": 1986,
  "kind": "series",
  "scene": "孙悟空大战蜈蚣精的地方。",
  "shot": "从庙前平台俯拍岷江分水。"
 },
 {
  "id": "cd-yanhuachi",
  "name": "罨画池",
  "city": "成都市",
  "adcode": "510184",
  "district": "崇州市",
  "address": "大东街52-54号",
  "poiId": "B001C8NRBW",
  "location": [
   103.67445,
   30.627289
  ],
  "title": "红楼梦",
  "year": 1987,
  "kind": "series",
  "scene": "判冤决狱那场戏的园子。",
  "shot": "在池边回廊拍对岸的亭台倒影。"
 },
 {
  "id": "cd-xicaotianjie",
  "name": "席草田街",
  "city": "成都市",
  "adcode": "510106",
  "district": "金牛区",
  "address": "金牛区",
  "poiId": "B0FFH6JOHD",
  "location": [
   104.049859,
   30.674073
  ],
  "title": "失孤",
  "year": 2015,
  "kind": "film",
  "scene": "刘德华夜里找孩子的那条夜市。",
  "shot": "晚上从街口往里拍，让灯牌连成一片。"
 },
 {
  "id": "cd-tianfulangdao",
  "name": "天府长岛",
  "city": "成都市",
  "adcode": "510107",
  "district": "武侯区",
  "address": "盛通街16号",
  "poiId": "B0LAKZJB12",
  "location": [
   104.040759,
   30.567794
  ],
  "title": "哪吒之魔童闹海",
  "year": 2025,
  "kind": "film",
  "scene": "可可豆动画就在这个园区里。",
  "shot": "站在园区门口，把园区标识和楼一块收。"
 },
 {
  "id": "xa-yongningmen",
  "name": "西安城墙永宁门",
  "city": "西安市",
  "adcode": "610103",
  "district": "碑林区",
  "address": "南大街2号西安城墙内(南侧)",
  "poiId": "B0FFKG0HLU",
  "location": [
   108.94701,
   34.251573
  ],
  "title": "长安十二时辰",
  "year": 2019,
  "kind": "series",
  "scene": "张小敬在城墙下策马的那段。",
  "shot": "傍晚从永宁门登城，顺着城砖往西拍落日。"
 },
 {
  "id": "xa-datangbuyecheng",
  "name": "大唐不夜城",
  "city": "西安市",
  "adcode": "610113",
  "district": "雁塔区",
  "address": "雁塔南路428号",
  "poiId": "B001D0VWAX",
  "location": [
   108.964046,
   34.213866
  ],
  "title": "长安三万里",
  "year": 2023,
  "kind": "film",
  "scene": "复刻的盛唐长安街市。",
  "shot": "夜幕降临站在大雁塔南广场，让灯阵往远处铺开。"
 },
 {
  "id": "xa-datangxishi",
  "name": "大唐西市",
  "city": "西安市",
  "adcode": "610104",
  "district": "莲湖区",
  "address": "劳动南路118号",
  "poiId": "B001D0VWVB",
  "location": [
   108.907984,
   34.246363
  ],
  "title": "长安三万里",
  "year": 2023,
  "kind": "film",
  "scene": "胡商云集、驼铃阵阵的西市。",
  "shot": "站在西市牌坊下，把仿唐市楼收进画面。"
 },
 {
  "id": "xa-shiershichen",
  "name": "长安十二时辰主题街区",
  "city": "西安市",
  "adcode": "610113",
  "district": "雁塔区",
  "address": "雁南一路9号曼蒂广场B座东2门",
  "poiId": "B0JUGBXK5B",
  "location": [
   108.966413,
   34.213643
  ],
  "title": "长安十二时辰",
  "year": 2019,
  "kind": "series",
  "scene": "1:1 还原的唐风市井。",
  "shot": "换上唐装站在坊门底下，让灯笼串一路往后。"
 },
 {
  "id": "xa-bailuyuan",
  "name": "白鹿原影视城",
  "city": "西安市",
  "adcode": "610122",
  "district": "蓝田县",
  "address": "焦岱镇杨木寨村",
  "poiId": "B0FFGAB102",
  "location": [
   109.278101,
   34.076758
  ],
  "title": "白鹿原",
  "year": 2012,
  "kind": "film",
  "scene": "白嘉轩的祠堂、田小娥的窑洞都在这儿。",
  "shot": "从滋水县城门洞往里拍，把土墙和牌楼一起收。"
 },
 {
  "id": "xa-huaqinggong",
  "name": "华清宫",
  "city": "西安市",
  "adcode": "610115",
  "district": "临潼区",
  "address": "华清路38号",
  "poiId": "B001D006F1",
  "location": [
   109.215759,
   34.356728
  ],
  "title": "长恨歌",
  "year": 2006,
  "kind": "film",
  "scene": "海棠汤就在骊山脚下。",
  "shot": "站在九龙湖边，把飞霜殿和骊山一起拍。"
 },
 {
  "id": "xa-dayanta",
  "name": "大雁塔",
  "city": "西安市",
  "adcode": "610113",
  "district": "雁塔区",
  "address": "慈恩路1号大慈恩寺内",
  "poiId": "B001D023F0",
  "location": [
   108.964176,
   34.218229
  ],
  "title": "长安十二时辰",
  "year": 2019,
  "kind": "series",
  "scene": "剧里反复出现的地标。",
  "shot": "大悦城四楼露台，把塔和天空一起收。"
 },
 {
  "id": "xa-xujiazhuang",
  "name": "徐家庄",
  "city": "西安市",
  "adcode": "610113",
  "district": "雁塔区",
  "address": "科技路",
  "poiId": "B001D07QWP",
  "location": [
   108.910589,
   34.230152
  ],
  "title": "装台",
  "year": 2020,
  "kind": "series",
  "scene": "刁家村的原型，城中村巷子交错。",
  "shot": "站在村口，让高楼和矮房在同一画面里对撞。"
 },
 {
  "id": "xa-fuchazhen",
  "name": "茯茶镇",
  "city": "西安市",
  "adcode": "610423",
  "district": "泾阳县",
  "address": "茶马大道与高泾中路交叉处西北角",
  "poiId": "B0FFGG4MG0",
  "location": [
   108.897797,
   34.519545
  ],
  "title": "那年花开月正圆",
  "year": 2017,
  "kind": "series",
  "scene": "周莹打天下的泾阳茯茶。",
  "shot": "站在茶镇主街，拍晾茶的竹匾。"
 },
 {
  "id": "xa-bingmayong",
  "name": "秦始皇帝陵博物院",
  "city": "西安市",
  "adcode": "610115",
  "district": "临潼区",
  "address": "秦陵北路",
  "poiId": "B001D09OYW",
  "location": [
   109.282057,
   34.386299
  ],
  "title": "复活的军团",
  "year": 2024,
  "kind": "film",
  "scene": "一号坑的军阵。",
  "shot": "从坑道东端往里拍，让人潮和陶俑分列。"
 },
 {
  "id": "xa-lianhugongyuan",
  "name": "莲湖公园",
  "city": "西安市",
  "adcode": "610104",
  "district": "莲湖区",
  "address": "莲湖路58号(近莲花池街)",
  "poiId": "B001D00CCF",
  "location": [
   108.940372,
   34.268806
  ],
  "title": "黄金时代",
  "year": 2014,
  "kind": "film",
  "scene": "萧红在西安的那段。",
  "shot": "从公园北门进去，拍荷塘和城墙。"
 },
 {
  "id": "xa-zhonglou",
  "name": "钟楼",
  "city": "西安市",
  "adcode": "610103",
  "district": "碑林区",
  "address": "碑林区",
  "poiId": "B0KUNLRP4V",
  "location": [
   108.94774,
   34.259968
  ],
  "title": "一生一世",
  "year": 2021,
  "kind": "series",
  "scene": "雪落在钟楼上的那一幕。",
  "shot": "从开元商城门口仰拍，把钟楼架在两条街中间。"
 },
 {
  "id": "nj-pukouhuochezhan",
  "name": "浦口火车站旧址",
  "city": "南京市",
  "adcode": "320111",
  "district": "浦口区",
  "address": "临江路1号浦口站(旧址)",
  "poiId": "B0FFHRRLNA",
  "location": [
   118.720209,
   32.097647
  ],
  "title": "情深深雨濛濛",
  "year": 2001,
  "kind": "series",
  "scene": "依萍和书桓分别的站台。",
  "shot": "站在月台尽头，把雨棚和铁轨一起收。"
 },
 {
  "id": "nj-yinyuetai",
  "name": "中山陵音乐台",
  "city": "南京市",
  "adcode": "320102",
  "district": "玄武区",
  "address": "石象路7号",
  "poiId": "B001909G6V",
  "location": [
   118.855382,
   32.055096
  ],
  "title": "建国大业",
  "year": 2009,
  "kind": "film",
  "scene": "群鸽起落的那片弧形台阶。",
  "shot": "坐在观众席最高处俯拍，等鸽群飞起来。"
 },
 {
  "id": "nj-zongtongfu",
  "name": "总统府",
  "city": "南京市",
  "adcode": "320102",
  "district": "玄武区",
  "address": "长江路292号",
  "poiId": "B00190BMRC",
  "location": [
   118.797398,
   32.044228
  ],
  "title": "建国大业",
  "year": 2009,
  "kind": "film",
  "scene": "门楼与子超楼。",
  "shot": "站在长江路口，正面拍门楼和旗杆。"
 },
 {
  "id": "nj-dongnan",
  "name": "东南大学四牌楼校区",
  "city": "南京市",
  "adcode": "320102",
  "district": "玄武区",
  "address": "新街口街道四牌楼2号(鸡鸣寺地铁站6号口步行300米)",
  "poiId": "B00190B8QT",
  "location": [
   118.795193,
   32.054213
  ],
  "title": "致我们终将逝去的青春",
  "year": 2013,
  "kind": "film",
  "scene": "中央大道边的法国梧桐和大礼堂。",
  "shot": "站在大道南端，让梧桐拱成一条隧道。"
 },
 {
  "id": "nj-hehai",
  "name": "河海大学",
  "city": "南京市",
  "adcode": "320106",
  "district": "鼓楼区",
  "address": "西康路1号",
  "poiId": "B00190B4EB",
  "location": [
   118.759579,
   32.055706
  ],
  "title": "致我们终将逝去的青春",
  "year": 2013,
  "kind": "film",
  "scene": "图书馆里的旋转楼梯。",
  "shot": "站在楼梯底部往上仰拍，让螺旋收成一点。"
 },
 {
  "id": "nj-shiqiu",
  "name": "石湫影视基地",
  "city": "南京市",
  "adcode": "320117",
  "district": "溧水区",
  "address": "243省道附近",
  "poiId": "B0FFFWKEXE",
  "location": [
   118.899739,
   31.658219
  ],
  "title": "金陵十三钗",
  "year": 2011,
  "kind": "film",
  "scene": "那座教堂就在基地里。",
  "shot": "从基地广场正面拍教堂立面。"
 },
 {
  "id": "nj-xuanwuhu",
  "name": "玄武湖",
  "city": "南京市",
  "adcode": "320102",
  "district": "玄武区",
  "address": "玄武区",
  "poiId": "B0FFIW7DUI",
  "location": [
   118.801541,
   32.072217
  ],
  "title": "推拿",
  "year": 2014,
  "kind": "film",
  "scene": "沙复明在湖边吟诗。",
  "shot": "站在湖边朝紫金山方向，让城墙压住水岸。"
 },
 {
  "id": "nj-xichangmen",
  "name": "西厂门",
  "city": "南京市",
  "adcode": "320116",
  "district": "六合区",
  "address": "六合区",
  "poiId": "B00190ZFPO",
  "location": [
   118.759512,
   32.213014
  ],
  "title": "我不是药神",
  "year": 2018,
  "kind": "film",
  "scene": "程勇那间印度神油店所在的厂区老街。",
  "shot": "站在街口拍老厂门，让梧桐枝干切进画面。"
 },
 {
  "id": "nj-nengrenli",
  "name": "能仁里",
  "city": "南京市",
  "adcode": "320114",
  "district": "雨花台区",
  "address": "雨花北路与能仁里二村路交叉口西南200米",
  "poiId": "B0FFFVJ2PZ",
  "location": [
   118.770436,
   31.998852
  ],
  "title": "我不是药神",
  "year": 2018,
  "kind": "film",
  "scene": "那家夫子庙面馆。",
  "shot": "站在巷口往里拍，把面馆招牌和锅炉蒸汽一起收。"
 },
 {
  "id": "nj-yihelu",
  "name": "颐和路",
  "city": "南京市",
  "adcode": "320106",
  "district": "鼓楼区",
  "address": "鼓楼区",
  "poiId": "BZAPQF03LZ",
  "location": [
   118.767072,
   32.063603
  ],
  "title": "乔家的儿女",
  "year": 2021,
  "kind": "series",
  "scene": "梧桐夹道的民国公馆区。",
  "shot": "顺着颐和路往北走，回拍一整排黄色院墙。"
 },
 {
  "id": "nj-changjiangdaqiao",
  "name": "南京长江大桥",
  "city": "南京市",
  "adcode": "320111",
  "district": "浦口区",
  "address": "江山路6号(横跨于鼓楼区下关和浦口区桥北之间的长江上)",
  "poiId": "B001900009",
  "location": [
   118.738835,
   32.116067
  ],
  "title": "乔家的儿女",
  "year": 2021,
  "kind": "series",
  "scene": "桥头堡和江面。",
  "shot": "从南堡公园江边仰拍桥身，把钢梁结构收满。"
 },
 {
  "id": "nj-yeshan",
  "name": "冶山铁矿",
  "city": "南京市",
  "adcode": "320116",
  "district": "六合区",
  "address": "六合区",
  "poiId": "B00190AFET",
  "location": [
   118.968505,
   32.503401
  ],
  "title": "大江大河",
  "year": 2018,
  "kind": "series",
  "scene": "剧里的晋陵县老街。",
  "shot": "站在矿区铁轨边，让绿皮车和红砖楼同框。"
 },
 {
  "id": "nj-jimingsi",
  "name": "鸡鸣寺",
  "city": "南京市",
  "adcode": "320102",
  "district": "玄武区",
  "address": "鸡鸣寺路1号钟山风景名胜区玄武湖景区内西南侧",
  "poiId": "B0FFH62KNA",
  "location": [
   118.795246,
   32.061061
  ],
  "title": "新白娘子传奇",
  "year": 1992,
  "kind": "series",
  "scene": "雷峰塔其实是鸡鸣寺的药师塔。",
  "shot": "从台城城墙上拍药师塔，让樱花枝压住上沿。"
 },
 {
  "id": "sz-tongdeli",
  "name": "同德里",
  "city": "苏州市",
  "adcode": "320508",
  "district": "姑苏区",
  "address": "五卅路、干将路口(乐桥地铁站5号口步行450米)",
  "poiId": "B02000IS5K",
  "location": [
   120.625249,
   31.305842
  ],
  "title": "都挺好",
  "year": 2019,
  "kind": "series",
  "scene": "苏家老宅就在这条巷子里。",
  "shot": "站在巷口石库门下，顺着青石板往里拍。"
 },
 {
  "id": "sz-pingjianglu",
  "name": "平江路",
  "city": "苏州市",
  "adcode": "320508",
  "district": "姑苏区",
  "address": "白塔东路65号",
  "poiId": "B0FFG6OTD5",
  "location": [
   120.634556,
   31.313969
  ],
  "title": "都挺好",
  "year": 2019,
  "kind": "series",
  "scene": "翰尔园茶楼在河边。",
  "shot": "站在桥上往下拍，让摇橹船和水巷一起收。"
 },
 {
  "id": "sz-mingyuewan",
  "name": "明月湾古村",
  "city": "苏州市",
  "adcode": "320506",
  "district": "吴中区",
  "address": "西山岛南端",
  "poiId": "B020001ADC",
  "location": [
   120.275767,
   31.067196
  ],
  "title": "都挺好",
  "year": 2019,
  "kind": "series",
  "scene": "西山岛上的老村。",
  "shot": "从村口古樟下拍石板街。"
 },
 {
  "id": "sz-huayixiongdi",
  "name": "华谊兄弟电影世界",
  "city": "苏州市",
  "adcode": "320506",
  "district": "吴中区",
  "address": "工业园区阳澄湖大道188号苏州阳澄半岛乐园内(东侧)",
  "poiId": "B0MRV1EBUQ",
  "location": [
   120.788275,
   31.374925
  ],
  "title": "八佰",
  "year": 2020,
  "kind": "film",
  "scene": "四行仓库的实景就搭在阳澄湖边。",
  "shot": "站在苏州河南岸，正面拍仓库墙和弹孔。"
 },
 {
  "id": "sz-luxuguzhen",
  "name": "芦墟古镇",
  "city": "苏州市",
  "adcode": "320509",
  "district": "吴江区",
  "address": "吴江区",
  "poiId": "B0FFJK3VUK",
  "location": [
   120.838132,
   31.007539
  ],
  "title": "沐浴之王",
  "year": 2020,
  "kind": "film",
  "scene": "肖翔和周东海夜里走过的那座观音桥。",
  "shot": "站在桥洞里往外拍，让两岸老屋收成框。"
 },
 {
  "id": "sz-panmen",
  "name": "盘门",
  "city": "苏州市",
  "adcode": "320508",
  "district": "姑苏区",
  "address": "姑苏区",
  "poiId": "B00190ZFQL",
  "location": [
   120.615146,
   31.288039
  ],
  "title": "西游记",
  "year": 1986,
  "kind": "series",
  "scene": "女儿国的城门。",
  "shot": "站在水陆城门外的河对岸，拍城楼和护城河。"
 },
 {
  "id": "sz-shizilin",
  "name": "狮子林",
  "city": "苏州市",
  "adcode": "320508",
  "district": "姑苏区",
  "address": "园林路23号",
  "poiId": "B020001B0C",
  "location": [
   120.629095,
   31.321068
  ],
  "title": "西游记",
  "year": 1986,
  "kind": "series",
  "scene": "假山迷宫。",
  "shot": "站在假山高处往下拍，让石径绕成迷宫。"
 },
 {
  "id": "sz-wangshiyuan",
  "name": "网师园",
  "city": "苏州市",
  "adcode": "320508",
  "district": "姑苏区",
  "address": "带城桥路阔家头巷11号",
  "poiId": "B02000IUPA",
  "location": [
   120.63377,
   31.298075
  ],
  "title": "西游记",
  "year": 1986,
  "kind": "series",
  "scene": "乌鸡国国王诉冤的院子。",
  "shot": "在殿春簃前的月洞门取景，把竹影框进来。"
 },
 {
  "id": "sz-tianpingshan",
  "name": "天平山",
  "city": "苏州市",
  "adcode": "320506",
  "district": "吴中区",
  "address": "木渎镇灵天路",
  "poiId": "B02000IC4W",
  "location": [
   120.504155,
   31.287304
  ],
  "title": "西游记",
  "year": 1986,
  "kind": "series",
  "scene": "黄风怪捉唐僧的那片山林。",
  "shot": "秋天从山门往上拍，让红枫铺满石阶。"
 },
 {
  "id": "sz-hongyinshanfang",
  "name": "虹饮山房",
  "city": "苏州市",
  "adcode": "320506",
  "district": "吴中区",
  "address": "木渎镇山塘街66号",
  "poiId": "B02000IX58",
  "location": [
   120.511694,
   31.251359
  ],
  "title": "如懿传",
  "year": 2018,
  "kind": "series",
  "scene": "乾隆下江南的行宫。",
  "shot": "从戏台前的院子里拍，把飞檐和匾额一起收。"
 },
 {
  "id": "sz-dongfangzhimen",
  "name": "东方之门",
  "city": "苏州市",
  "adcode": "320506",
  "district": "吴中区",
  "address": "星融街与星港街辅路交叉口西南140米",
  "poiId": "B020017GRH",
  "location": [
   120.679002,
   31.316853
  ],
  "title": "逆流而上的你",
  "year": 2019,
  "kind": "series",
  "scene": "金鸡湖畔的「秋裤楼」。",
  "shot": "站在湖滨大道，让倒影把楼连成一条。"
 },
 {
  "id": "sz-jinjihu",
  "name": "金鸡湖",
  "city": "苏州市",
  "adcode": "320506",
  "district": "吴中区",
  "address": "吴中区",
  "poiId": "B0G2MBU5FW",
  "location": [
   120.690891,
   31.30008
  ],
  "title": "下一站是幸福",
  "year": 2020,
  "kind": "series",
  "scene": "元宋和贺繁星夜跑的那段湖岸。",
  "shot": "傍晚在步道上拍对岸灯火。"
 },
 {
  "id": "gz-shamian",
  "name": "沙面岛",
  "city": "广州市",
  "adcode": "440103",
  "district": "荔湾区",
  "address": "荔湾区",
  "poiId": "B0FFHOSSGH",
  "location": [
   113.244611,
   23.108002
  ],
  "title": "爱情慢慢",
  "year": 2026,
  "kind": "film",
  "scene": "雨中相拥的那条复古拱廊。",
  "shot": "站在沙面大街中段，让榕树和拱廊排成两列。"
 },
 {
  "id": "gz-dongwuyuan",
  "name": "广州动物园",
  "city": "广州市",
  "adcode": "440104",
  "district": "越秀区",
  "address": "先烈中路120号",
  "poiId": "B00140UEO1",
  "location": [
   113.305342,
   23.140884
  ],
  "title": "我爱你！",
  "year": 2023,
  "kind": "film",
  "scene": "四位老人结伴看大象的那场。",
  "shot": "站在大象馆外运动场围栏边，把象和老人一起收。"
 },
 {
  "id": "gz-yanfang",
  "name": "艳芳照相馆",
  "city": "广州市",
  "adcode": "440104",
  "district": "越秀区",
  "address": "朝天路51号(近朝天路小学)",
  "poiId": "B001400CBC",
  "location": [
   113.260258,
   23.123492
  ],
  "title": "风中有朵雨做的云",
  "year": 2019,
  "kind": "film",
  "scene": "那张决定命运的老照片。",
  "shot": "站在照相馆门口，拍木质柜台和老相机。"
 },
 {
  "id": "gz-xinghaigongyuan",
  "name": "星海公园",
  "city": "广州市",
  "adcode": "440113",
  "district": "番禺区",
  "address": "市桥环城中路120号",
  "poiId": "B00140SJMY",
  "location": [
   113.370467,
   22.942764
  ],
  "title": "日掛中天",
  "year": 2025,
  "kind": "film",
  "scene": "最关键的那场决裂戏在凉亭里。",
  "shot": "从湖畔小径拍凉亭，让树影落到柱子上。"
 },
 {
  "id": "gz-liwanhu",
  "name": "荔湾湖公园",
  "city": "广州市",
  "adcode": "440103",
  "district": "荔湾区",
  "address": "龙津西路155号",
  "poiId": "B00140AP13",
  "location": [
   113.231472,
   23.121297
  ],
  "title": "雄狮少年",
  "year": 2021,
  "kind": "film",
  "scene": "醒狮比赛的场景原型。",
  "shot": "站在湖边拍水榭，等晨练的人入镜。"
 },
 {
  "id": "gz-zinitang",
  "name": "紫泥堂创意园",
  "city": "广州市",
  "adcode": "440113",
  "district": "番禺区",
  "address": "沙湾镇三善村三益围自编1号",
  "poiId": "B0FFIRYQ07",
  "location": [
   113.302216,
   22.884916
  ],
  "title": "热辣滚烫",
  "year": 2024,
  "kind": "film",
  "scene": "拳击赛场的取景地。",
  "shot": "站在老糖厂筒仓下，仰拍锈红的管道。"
 },
 {
  "id": "gz-nanshayoutinghui",
  "name": "南沙游艇会",
  "city": "广州市",
  "adcode": "440115",
  "district": "南沙区",
  "address": "港前大道南5号(近南沙高尔夫,英东中学)",
  "poiId": "B00141KBG9",
  "location": [
   113.601633,
   22.777364
  ],
  "title": "美人鱼",
  "year": 2016,
  "kind": "film",
  "scene": "刘轩和珊珊并肩走的那段长堤。",
  "shot": "站在堤岸尽头回拍，让桅杆排成一片。"
 },
 {
  "id": "gz-panxijiujia",
  "name": "泮溪酒家",
  "city": "广州市",
  "adcode": "440103",
  "district": "荔湾区",
  "address": "龙津西路155号荔湾湖公园内(东侧)",
  "poiId": "B0LGKHN6CS",
  "location": [
   113.236159,
   23.121326
  ],
  "title": "风中有朵雨做的云",
  "year": 2019,
  "kind": "film",
  "scene": "老广州的园林酒家。",
  "shot": "从荔湾湖边拍酒家的水榭和九曲桥。"
 },
 {
  "id": "gz-baitianee",
  "name": "白天鹅宾馆",
  "city": "广州市",
  "adcode": "440103",
  "district": "荔湾区",
  "address": "沙面岛沙面南街1号",
  "poiId": "B00140UFE8",
  "location": [
   113.24255,
   23.105878
  ],
  "title": "我爱你！",
  "year": 2023,
  "kind": "film",
  "scene": "中庭「故乡水」瀑布。",
  "shot": "站在中庭仰拍，让瀑布和玻璃顶一起收。"
 },
 {
  "id": "gz-yongqingfang",
  "name": "永庆坊",
  "city": "广州市",
  "adcode": "440103",
  "district": "荔湾区",
  "address": "恩宁路99号",
  "poiId": "B0IUPDSJHU",
  "location": [
   113.237495,
   23.114821
  ],
  "title": "我和我的家乡",
  "year": 2020,
  "kind": "film",
  "scene": "西关骑楼和麻石街。",
  "shot": "从恩宁路口进，拍镬耳墙和趟栊门。"
 },
 {
  "id": "gz-yuehaiguan",
  "name": "粤海关大楼",
  "city": "广州市",
  "adcode": "440103",
  "district": "荔湾区",
  "address": "沿江西路29号(文化公园地铁站A口步行350米)",
  "poiId": "B0FFGOF2EV",
  "location": [
   113.251037,
   23.107268
  ],
  "title": "追风者",
  "year": 2024,
  "kind": "series",
  "scene": "沿江的钟楼。",
  "shot": "从沿江路对岸拍，把钟楼和珠江一起收。"
 },
 {
  "id": "gz-guangzhouta",
  "name": "广州塔滨江路",
  "city": "广州市",
  "adcode": "440105",
  "district": "海珠区",
  "address": "阅江西路222号",
  "poiId": "B00140WBI1",
  "location": [
   113.324521,
   23.106428
  ],
  "title": "想你了",
  "year": 2026,
  "kind": "film",
  "scene": "闺蜜并肩骑行的那段江边。",
  "shot": "站在滨江东路，让塔身从树梢后面露出来。"
 },
 {
  "id": "cs-yuelushuyuan",
  "name": "岳麓书院",
  "city": "长沙市",
  "adcode": "430104",
  "district": "岳麓区",
  "address": "麓山路273号",
  "poiId": "B02DB05TQH",
  "location": [
   112.940805,
   28.180397
  ],
  "title": "长沙夜生活",
  "year": 2023,
  "kind": "film",
  "scene": "山门和讲堂。",
  "shot": "站在赫曦台上，把山门和古樟一起收。"
 },
 {
  "id": "cs-juzizhou",
  "name": "橘子洲",
  "city": "长沙市",
  "adcode": "430104",
  "district": "岳麓区",
  "address": "岳麓区",
  "poiId": "B0HD2ZB2M1",
  "location": [
   112.960976,
   28.184095
  ],
  "title": "长沙夜生活",
  "year": 2023,
  "kind": "film",
  "scene": "江心的那条长洲。",
  "shot": "站在洲头，让青年雕像和湘江对岸同框。"
 },
 {
  "id": "cs-huangxinglu",
  "name": "黄兴南路步行街",
  "city": "长沙市",
  "adcode": "430103",
  "district": "天心区",
  "address": "黄兴南路383号(南门口地铁站1号口步行50米)",
  "poiId": "B0G1DSFNG9",
  "location": [
   112.975908,
   28.184013
  ],
  "title": "长沙夜生活",
  "year": 2023,
  "kind": "film",
  "scene": "黄兴铜像是「接头暗号」。",
  "shot": "从铜像正面拍，让整条街往深处退。"
 },
 {
  "id": "cs-taipingjie",
  "name": "太平街",
  "city": "长沙市",
  "adcode": "430103",
  "district": "天心区",
  "address": "天心区",
  "poiId": "BZ9FP401JZ",
  "location": [
   112.97164,
   28.191993
  ],
  "title": "长沙夜生活",
  "year": 2023,
  "kind": "film",
  "scene": "笨萝卜浏阳菜馆就在这条街。",
  "shot": "站在贾谊故居门口，拍石板街和招牌。"
 },
 {
  "id": "cs-motianlun",
  "name": "长沙摩天轮",
  "city": "长沙市",
  "adcode": "430103",
  "district": "天心区",
  "address": "芙蓉中路二段172号",
  "poiId": "B0FFF4QZHX",
  "location": [
   112.98566,
   28.178744
  ],
  "title": "长沙夜生活",
  "year": 2023,
  "kind": "film",
  "scene": "两个异乡人在舱里闲聊。",
  "shot": "从贺龙体育场外广场仰拍转轮。"
 },
 {
  "id": "cs-wenheyou",
  "name": "长沙文和友",
  "city": "长沙市",
  "adcode": "430103",
  "district": "天心区",
  "address": "湘江中路36号海信广场1-6层",
  "poiId": "B0FFJ0SCDN",
  "location": [
   112.96966,
   28.189065
  ],
  "title": "长沙夜生活",
  "year": 2023,
  "kind": "film",
  "scene": "复刻的老长沙楼道。",
  "shot": "站在楼梯井底往上拍，让招牌层层叠上去。"
 },
 {
  "id": "cs-meixihu",
  "name": "梅溪湖城市岛",
  "city": "长沙市",
  "adcode": "430104",
  "district": "岳麓区",
  "address": "岳麓区",
  "poiId": "B0KUBMQI6Z",
  "location": [
   112.892936,
   28.19254
  ],
  "title": "长沙夜生活",
  "year": 2023,
  "kind": "film",
  "scene": "螺旋观景台。",
  "shot": "站在岛顶，顺着螺旋往下拍湖面。"
 },
 {
  "id": "cs-huochezhan",
  "name": "长沙火车站",
  "city": "长沙市",
  "adcode": "430102",
  "district": "芙蓉区",
  "address": "车站中路406号",
  "poiId": "B02DB0696H",
  "location": [
   113.014603,
   28.19358
  ],
  "title": "黄雀",
  "year": 2025,
  "kind": "series",
  "scene": "钟楼上的火炬。",
  "shot": "站在站前广场正对面，把钟楼和火炬收满。"
 },
 {
  "id": "cs-lieshigongyuan",
  "name": "烈士公园",
  "city": "长沙市",
  "adcode": "430105",
  "district": "开福区",
  "address": "东风路22号",
  "poiId": "B02DB0TWXG",
  "location": [
   112.996432,
   28.209521
  ],
  "title": "扫黑风暴",
  "year": 2021,
  "kind": "series",
  "scene": "李成阳和督导组对峙的园子。",
  "shot": "从年嘉湖边拍纪念塔，让湖面收住倒影。"
 },
 {
  "id": "cs-yurendmatou",
  "name": "渔人码头",
  "city": "长沙市",
  "adcode": "430104",
  "district": "岳麓区",
  "address": "观沙岭街道滨汇社区潇湘北路三段1088号",
  "poiId": "B0FFF473IF",
  "location": [
   112.964227,
   28.230957
  ],
  "title": "底线",
  "year": 2022,
  "kind": "series",
  "scene": "江边的欧式骑楼和夜宵摊。",
  "shot": "站在湘江边，拍霓虹落在水面。"
 },
 {
  "id": "cs-fayuan",
  "name": "长沙县人民法院",
  "city": "长沙市",
  "adcode": "430121",
  "district": "长沙县",
  "address": "板仓路321号",
  "poiId": "B02DB0TS9J",
  "location": [
   113.076989,
   28.24881
  ],
  "title": "底线",
  "year": 2022,
  "kind": "series",
  "scene": "剧里大部分法院戏在这儿实拍。",
  "shot": "站在法院门前的台阶下，正面拍门廊。"
 },
 {
  "id": "cs-aiwanting",
  "name": "爱晚亭",
  "city": "长沙市",
  "adcode": "430104",
  "district": "岳麓区",
  "address": "桔子洲街道桔子洲街道登高路58号岳麓山风景区内",
  "poiId": "B02DB06929",
  "location": [
   112.937564,
   28.180437
  ],
  "title": "我们一起摇太阳",
  "year": 2024,
  "kind": "film",
  "scene": "岳麓山下的红亭。",
  "shot": "秋天从枫林里拍亭子，让红叶压满画面上沿。"
 },
 {
  "id": "cs-tongguanyao",
  "name": "铜官窑古镇",
  "city": "长沙市",
  "adcode": "430112",
  "district": "望城区",
  "address": "古城大道与丽景大道交叉口东北440米",
  "poiId": "B0FFL0YNX7",
  "location": [
   112.836239,
   28.409224
  ],
  "title": "我们一起摇太阳",
  "year": 2024,
  "kind": "film",
  "scene": "湘江边的古镇。",
  "shot": "站在码头边拍窑址和江面。"
 },
 {
  "id": "cs-songyahu",
  "name": "松雅湖",
  "city": "长沙市",
  "adcode": "430121",
  "district": "长沙县",
  "address": "长沙县",
  "poiId": "B0FFG7L4XL",
  "location": [
   113.100641,
   28.266224
  ],
  "title": "年会不能停！2",
  "year": 2026,
  "kind": "film",
  "scene": "湖光和杉林。",
  "shot": "站在滨水步道拍水杉倒影。"
 },
 {
  "id": "dl-fengyangyi",
  "name": "凤阳邑村",
  "city": "大理白族自治州",
  "adcode": "532901",
  "district": "大理市",
  "address": "KINKY秋卜民宿(苍山风景区2号店)东南侧",
  "poiId": "B0LGPZHXFW",
  "location": [
   100.192426,
   25.639263
  ],
  "title": "去有风的地方",
  "year": 2023,
  "kind": "series",
  "scene": "有风小院就在这条茶马古道上。",
  "shot": "站在古道石阶上往下拍，让土墙夹成一条缝。"
 },
 {
  "id": "dl-xizhou",
  "name": "喜洲古镇",
  "city": "大理白族自治州",
  "adcode": "532901",
  "district": "大理市",
  "address": "清真路130号",
  "poiId": "B0FFH27SSH",
  "location": [
   100.131582,
   25.85295
  ],
  "title": "去有风的地方",
  "year": 2023,
  "kind": "series",
  "scene": "转角楼和喜林苑黄墙。",
  "shot": "站在稻田边拍转角楼，让稻田铺满前景。"
 },
 {
  "id": "dl-guchengnanmen",
  "name": "大理古城南城门",
  "city": "大理白族自治州",
  "adcode": "532901",
  "district": "大理市",
  "address": "古城区大理古城一塔路42号大理古城内(南侧)",
  "poiId": "B0FFIG7SRR",
  "location": [
   100.163916,
   25.687803
  ],
  "title": "西游记",
  "year": 1986,
  "kind": "series",
  "scene": "宝象国的城门。",
  "shot": "从复兴路往北拍，把城楼压在街尾。"
 },
 {
  "id": "dl-renminlu",
  "name": "大理古城人民路",
  "city": "大理白族自治州",
  "adcode": "532901",
  "district": "大理市",
  "address": "大理市",
  "poiId": "B0KKY9H5ZU",
  "location": [
   100.219656,
   25.604599
  ],
  "title": "心花路放",
  "year": 2014,
  "kind": "film",
  "scene": "耿浩驻唱的酒吧街。",
  "shot": "傍晚从街口往里拍，让木招牌一路亮过去。"
 },
 {
  "id": "dl-shuanglang",
  "name": "双廊古镇",
  "city": "大理白族自治州",
  "adcode": "532901",
  "district": "大理市",
  "address": "S314(环海东路)",
  "poiId": "B036814RT7",
  "location": [
   100.194322,
   25.908323
  ],
  "title": "心花路放",
  "year": 2014,
  "kind": "film",
  "scene": "玉几岛的海景客栈。",
  "shot": "站在岛末端观景台，让苍山洱海和渔村同框。"
 },
 {
  "id": "dl-longkan",
  "name": "龙龛码头",
  "city": "大理白族自治州",
  "adcode": "532901",
  "district": "大理市",
  "address": "环海西路270号",
  "poiId": "B0FFI6ZBLL",
  "location": [
   100.207278,
   25.69683
  ],
  "title": "心花路放",
  "year": 2014,
  "kind": "film",
  "scene": "洱海边的旧渡口。",
  "shot": "清晨站在栈道上，等日出把水面染金。"
 },
 {
  "id": "dl-chongshengsi",
  "name": "崇圣寺三塔",
  "city": "大理白族自治州",
  "adcode": "532901",
  "district": "大理市",
  "address": "大理镇214国道",
  "poiId": "B0HKLRTS6R",
  "location": [
   100.147313,
   25.705605
  ],
  "title": "司藤",
  "year": 2021,
  "kind": "series",
  "scene": "三塔倒影。",
  "shot": "在倒影池边蹲低，把塔和倒影拍成对称。"
 },
 {
  "id": "dl-xiaoputuo",
  "name": "小普陀",
  "city": "大理白族自治州",
  "adcode": "532901",
  "district": "大理市",
  "address": "海东镇海印村77号",
  "poiId": "B0368000B7",
  "location": [
   100.223013,
   25.807452
  ],
  "title": "司藤",
  "year": 2021,
  "kind": "series",
  "scene": "洱海中的小岛。",
  "shot": "站在岸边的礁石上，把小岛框在苍山前。"
 },
 {
  "id": "dl-shaxi",
  "name": "沙溪古镇寺登街",
  "city": "大理白族自治州",
  "adcode": "532931",
  "district": "剑川县",
  "address": "084县道",
  "poiId": "B03680I3LO",
  "location": [
   99.849895,
   26.315721
  ],
  "title": "去有风的地方",
  "year": 2023,
  "kind": "series",
  "scene": "古戏台和四方街。",
  "shot": "站在戏台对面，把青石板和马蹄印一起拍。"
 },
 {
  "id": "dl-tiandeng",
  "name": "天灯海坪",
  "city": "大理白族自治州",
  "adcode": "532929",
  "district": "云龙县",
  "address": "",
  "poiId": "B0LD4OQIAO",
  "location": [
   99.195923,
   25.961762
  ],
  "title": "去有风的地方",
  "year": 2023,
  "kind": "series",
  "scene": "高山草甸上的马场。",
  "shot": "站在草甸边缘，让牛羊和远山连成一片。"
 },
 {
  "id": "dl-mizhi",
  "name": "密祉文盛街",
  "city": "大理白族自治州",
  "adcode": "532925",
  "district": "弥渡县",
  "address": "弥渡县",
  "poiId": "BZ8EMD000A",
  "location": [
   100.521645,
   25.148919
  ],
  "title": "去有风的地方",
  "year": 2023,
  "kind": "series",
  "scene": "茶马古道上的古驿站。",
  "shot": "站在街心拍文盛街牌坊。"
 },
 {
  "id": "dl-panxi",
  "name": "磻溪村S弯",
  "city": "大理白族自治州",
  "adcode": "532901",
  "district": "大理市",
  "address": "银桥镇大理惠爱部落A栋养生度假花园",
  "poiId": "B036815BEK",
  "location": [
   100.14807,
   25.769885
  ],
  "title": "去有风的地方",
  "year": 2023,
  "kind": "series",
  "scene": "许红豆骑车经过的那个弯道。",
  "shot": "站在S弯外侧高处，把公路曲线和洱海一起收。"
 },
 {
  "id": "dl-hudiequan",
  "name": "蝴蝶泉",
  "city": "大理白族自治州",
  "adcode": "532901",
  "district": "大理市",
  "address": "永兴公路035乡",
  "poiId": "B0368000AS",
  "location": [
   100.098652,
   25.906777
  ],
  "title": "五朵金花",
  "year": 1959,
  "kind": "film",
  "scene": "阿鹏和金花对歌定情的泉边。",
  "shot": "站在泉池边，让古树和泉碑入镜。"
 },
 {
  "id": "dl-tianlongbabu",
  "name": "天龙八部影视城",
  "city": "大理白族自治州",
  "adcode": "532901",
  "district": "大理市",
  "address": "大理古城(洗马潭索道东北)",
  "poiId": "B036815DC0",
  "location": [
   100.149121,
   25.680112
  ],
  "title": "天龙八部",
  "year": 2003,
  "kind": "series",
  "scene": "珍珑棋局。",
  "shot": "站在城墙下仰拍，把城楼和苍山一起收。"
 },
 {
  "id": "wh-dajiajie",
  "name": "三曙街与大夹街交叉口",
  "city": "武汉市",
  "adcode": "420104",
  "district": "硚口区",
  "address": "硚口区",
  "poiId": "B0FFHPJL0J",
  "location": [
   114.274668,
   30.567673
  ],
  "title": "万箭穿心",
  "year": 2012,
  "kind": "film",
  "scene": "李宝莉在汉正街当「扁担」，天不亮就蹲在这个路口等活，一根扁担挑一天。",
  "shot": "站在路口往大夹街里拍，早市人挤人的时候最有味道。"
 },
 {
  "id": "wh-changjiangdaqiao",
  "name": "武汉长江大桥",
  "city": "武汉市",
  "adcode": "420106",
  "district": "武昌区",
  "address": "临江大道19附近",
  "poiId": "B001B0JP4S",
  "location": [
   114.292874,
   30.547225
  ],
  "title": "失孤",
  "year": 2015,
  "kind": "film",
  "scene": "雷泽宽骑着摩托找孩子，桥上来回穿行的那几段就在这座桥上拍。",
  "shot": "武昌桥头堡引桥边往下拍，桥身和江面能一起进画。"
 },
 {
  "id": "gl-darongshu",
  "name": "大榕树景区",
  "city": "桂林市",
  "adcode": "450321",
  "district": "阳朔县",
  "address": "桂阳公路",
  "poiId": "B0305017ED",
  "location": [
   110.486134,
   24.731619
  ],
  "title": "刘三姐",
  "year": 1961,
  "kind": "film",
  "scene": "刘三姐和阿牛哥在这棵大榕树下对歌、抛绣球，唱「连就连，我俩结交定百年」。",
  "shot": "退到树冠外沿，把整片气根和树下的人一起收进去。"
 },
 {
  "id": "gl-yulongqiao",
  "name": "遇龙桥",
  "city": "桂林市",
  "adcode": "450321",
  "district": "阳朔县",
  "address": "遇龙河景区（白沙镇遇龙村遇龙桥漂游）",
  "poiId": "B0FFFSQKVM",
  "location": [
   110.398792,
   24.809467
  ],
  "title": "刘三姐",
  "year": 1961,
  "kind": "film",
  "scene": "片子一开场就是遇龙河，竹筏破开水面，石拱桥从江雾里慢慢出来。",
  "shot": "站桥上往下拍竹筏，清晨起雾时最像电影里那一帧。"
 },
 {
  "id": "zz-shaolinsi",
  "name": "少林寺",
  "city": "郑州市",
  "adcode": "410185",
  "district": "登封市",
  "address": "河南省郑州市登封市少林街道",
  "poiId": "B0173065N4",
  "location": [
   112.941373,
   34.507029
  ],
  "title": "少林寺",
  "year": 1982,
  "kind": "film",
  "scene": "觉远从山门走进来，在殿前拜师、在院里练功，全片就长在这座寺里。",
  "shot": "山门外石阶上取景，把「少林寺」匾额和香炉一起框住。"
 },
 {
  "id": "hs-hongcunnanhu",
  "name": "宏村-南湖",
  "city": "黄山市",
  "adcode": "341023",
  "district": "黟县",
  "address": "476省道与066乡道交叉口西240米",
  "poiId": "B0FFFEDCGA",
  "location": [
   117.989479,
   30.000382
  ],
  "title": "卧虎藏龙",
  "year": 2000,
  "kind": "film",
  "scene": "李慕白牵着马走过南湖画桥，白墙黑瓦整排倒进水里。",
  "shot": "从南湖东岸拍画桥，等一个没人的空镜。"
 },
 {
  "id": "hs-mukengzhuhai",
  "name": "木坑竹海",
  "city": "黄山市",
  "adcode": "341023",
  "district": "黟县",
  "address": "宏村木坑",
  "poiId": "B022F00VO6",
  "location": [
   118.025748,
   29.997141
  ],
  "title": "卧虎藏龙",
  "year": 2000,
  "kind": "film",
  "scene": "李慕白和玉娇龙在竹梢上追打，整片竹海被踩得一波一波往下倒。",
  "shot": "观景台上俯拍竹梢，起风那一下最像。"
 },
 {
  "id": "as-shuilianodng",
  "name": "黄果树景区大瀑布区域-水帘洞",
  "city": "安顺市",
  "adcode": "520423",
  "district": "镇宁布依族苗族自治县",
  "address": "黄果树镇黄果树风景名胜区黄果树大瀑布景区内",
  "poiId": "B03550059V",
  "location": [
   105.66958,
   25.989538
  ],
  "title": "西游记",
  "year": 1986,
  "kind": "series",
  "scene": "86 版的水帘洞就在瀑布背后这条岩缝里，猴儿们从水帘里穿进穿出。",
  "shot": "洞里往外拍，水帘把光切成一条一条。"
 },
 {
  "id": "gy-qingyan",
  "name": "青岩古镇",
  "city": "贵阳市",
  "adcode": "520111",
  "district": "花溪区",
  "address": "青岩镇",
  "poiId": "B035300ESE",
  "location": [
   106.686834,
   26.331095
  ],
  "title": "寻枪",
  "year": 2002,
  "kind": "film",
  "scene": "马山发现枪丢了，就在这些石板巷子里一趟一趟地跑、一家一家地问。",
  "shot": "定广门进来那条主街，雨后的青石板最出片。"
 },
 {
  "id": "sy-guijianglongsuoqiao",
  "name": "过江龙索桥",
  "city": "三亚市",
  "adcode": "460203",
  "district": "吉阳区",
  "address": "吉阳镇亚龙湾热带森林公园内",
  "poiId": "B0FFF33ROG",
  "location": [
   109.632129,
   18.260802
  ],
  "title": "非诚勿扰2",
  "year": 2010,
  "kind": "film",
  "scene": "葛优和舒淇试婚时走过的就是这座 168 米的铁索吊桥，桥下整片雨林。",
  "shot": "走到桥中间回头看亚龙湾，山、海、林一次收完。"
 },
 {
  "id": "wn-shimeiwan",
  "name": "石梅湾",
  "city": "万宁市",
  "adcode": "469006",
  "district": "万宁市",
  "address": "滨海路1号",
  "poiId": "B076A00310",
  "location": [
   110.27209,
   18.661922
  ],
  "title": "非诚勿扰2",
  "year": 2010,
  "kind": "film",
  "scene": "剧组包下艾美酒店的大堂、西餐厅和沙滩，试婚那几场海边的戏就在这片湾里。",
  "shot": "沙滩往海里拍，下午退潮时沙滩最宽。"
 },
 {
  "id": "tj-guangdong-huiguan",
  "name": "天津戏剧博物馆(广东会馆)",
  "city": "天津市",
  "adcode": "120104",
  "district": "南开区",
  "address": "南门内大街",
  "poiId": "B00160720D",
  "location": [
   117.181868,
   39.141302
  ],
  "title": "师父",
  "year": 2015,
  "kind": "film",
  "scene": "陈识北上天津开馆，在武行众人面前立规矩、让徒弟代师踢馆的重头戏，就在这座老戏台上。",
  "shot": "从戏台正对面的二层看台拍，把藻井和戏台一起收进画幅。"
 },
 {
  "id": "tj-shijiadayuan",
  "name": "石家大院",
  "city": "天津市",
  "adcode": "120111",
  "district": "西青区",
  "address": "杨柳青镇估衣街47号",
  "poiId": "B00160D0P3",
  "location": [
   117.010667,
   39.13494
  ],
  "title": "活着",
  "year": 1994,
  "kind": "film",
  "scene": "福贵在赌桌上把祖宅一间间输光，最后连整座宅子也押了出去。",
  "shot": "站在石府戏楼的回廊上俯拍院子，青砖和红柱会自己排成对称的框。"
 },
 {
  "id": "qhd-beidaihe",
  "name": "北戴河海滩",
  "city": "秦皇岛市",
  "adcode": "130304",
  "district": "北戴河区",
  "address": "滨海大道",
  "poiId": "B0KRK983XQ",
  "location": [
   119.528564,
   39.863952
  ],
  "title": "西游记",
  "year": 1986,
  "kind": "series",
  "scene": "第一集《猴王初问世》，石猴从海边的石头里迸出来，一路奔向花果山。",
  "shot": "退潮时贴着湿沙拍，把海平线压到画面下三分之一。"
 },
 {
  "id": "sxjz-qiaojiadayuan",
  "name": "乔家大院",
  "city": "晋中市",
  "adcode": "140727",
  "district": "祁县",
  "address": "东观镇乔家堡村",
  "poiId": "B016200AUC",
  "location": [
   112.437238,
   37.406608
  ],
  "title": "大红灯笼高高挂",
  "year": 1991,
  "kind": "film",
  "scene": "颂莲被抬进陈家大宅，四房太太的院子里从此开始点灯、封灯、灭灯。",
  "shot": "站上二层平台俯拍方正的四合院，让对称的屋脊线把画面切成两半。"
 },
 {
  "id": "as-angang",
  "name": "鞍山钢铁集团有限公司",
  "city": "鞍山市",
  "adcode": "210303",
  "district": "铁西区",
  "address": "环钢路1号",
  "poiId": "B0FFH7QJJG",
  "location": [
   122.980957,
   41.120751
  ],
  "title": "钢的琴",
  "year": 2010,
  "kind": "film",
  "scene": "陈桂林和一群下岗工友在废弃车间里，用炼钢剩下的料真刀真枪浇出一架钢琴。",
  "shot": "站在厂区大门口把高炉和烟囱一起拍进去，人放在画面最下沿。"
 },
 {
  "id": "yb-changbaishan",
  "name": "长白山天池",
  "city": "延边朝鲜族自治州",
  "adcode": "222426",
  "district": "安图县",
  "address": "长白山主峰火山锥体顶部",
  "poiId": "B05990MAAQ",
  "location": [
   128.070873,
   42.025816
  ],
  "title": "西游记",
  "year": 1986,
  "kind": "series",
  "scene": "《大战红孩儿》里，红孩儿在长白山的林海雪原间喷出三昧真火。",
  "shot": "站上火山口边缘用广角，让水面和天空各占一半。"
 },
 {
  "id": "hrb-songhua-bridge",
  "name": "松花江铁路大桥",
  "city": "哈尔滨市",
  "adcode": "230104",
  "district": "道外区",
  "address": "道外区",
  "poiId": "B0FFH6KSLD",
  "location": [
   126.625933,
   45.78424
  ],
  "title": "白日焰火",
  "year": 2014,
  "kind": "film",
  "scene": "梁志军被击毙后，张自力和吴志贞走上亮起灯的老江桥，她压了一整部片子的情绪在这里绷断。",
  "shot": "冬天从斯大林公园一侧上桥，让桥身的钢桁架一路退到对岸。"
 },
 {
  "id": "jj-bailudong",
  "name": "白鹿洞书院",
  "city": "九江市",
  "adcode": "360483",
  "district": "庐山市",
  "address": "牯岭镇河西路48号庐山国家级旅游风景名胜区内(东侧)",
  "poiId": "B031801XL2",
  "location": [
   116.041881,
   29.517095
  ],
  "title": "庐山恋",
  "year": 1980,
  "kind": "film",
  "scene": "周筠和耿桦第一次相遇，就在书院外的枕流石边。",
  "shot": "站在枕流石下游往上拍，让溪水和书院的飞檐叠在一起。"
 },
 {
  "id": "zy-qicaidanxia",
  "name": "张掖七彩丹霞景区",
  "city": "张掖市",
  "adcode": "620723",
  "district": "临泽县",
  "address": "213省道张掖丹霞国家地质公园内",
  "poiId": "B0FFF63UG9",
  "location": [
   100.062804,
   38.97201
  ],
  "title": "三枪拍案惊奇",
  "year": 2009,
  "kind": "film",
  "scene": "李四穿着红肚兜在火红的山脊上狂奔，麻子面馆就搭在丹霞脚下的戈壁滩上。",
  "shot": "站上观景台用长焦压山脊，让红黄条纹一层层堆到天边。"
 },
 {
  "id": "ys-suonandajie",
  "name": "索南达杰保护站",
  "city": "玉树藏族自治州",
  "adcode": "632724",
  "district": "治多县",
  "address": "昆仑山区的纪念碑",
  "poiId": "B0JG7MRDWH",
  "location": [
   93.601127,
   35.431497
  ],
  "title": "可可西里",
  "year": 2004,
  "kind": "film",
  "scene": "巡山队从这座保护站出发，开进无人区去追盗猎的人。",
  "shot": "站前的纪念碑和经幡一起入画，背后留出整片荒原。"
 },
 {
  "id": "als-sidaoqiao",
  "name": "四道桥",
  "city": "阿拉善盟",
  "adcode": "152923",
  "district": "额济纳旗",
  "address": "额济纳胡杨林旅游区(东北角)",
  "poiId": "B0G36ZMQSU",
  "location": [
   101.124381,
   41.984862
  ],
  "title": "英雄",
  "year": 2002,
  "kind": "film",
  "scene": "飞雪和如月在漫天黄叶里比剑，两身红衣掠过一片金色的胡杨。",
  "shot": "十月初进四道桥，逆光拍飘落的胡杨叶，人站在画面偏下的三分之一。"
 },
 {
  "id": "rkz-karuola",
  "name": "卡若拉冰川",
  "city": "日喀则市",
  "adcode": "540222",
  "district": "江孜县",
  "address": "卡若拉山口",
  "poiId": "B037C005VV",
  "location": [
   90.166506,
   28.883271
  ],
  "title": "红河谷",
  "year": 1996,
  "kind": "film",
  "scene": "雪儿达娃在冰川脚下唱歌，身后的雪山塌下一整片。",
  "shot": "从349国道边的观景台往上拍，把冰舌和被炸出的缺口一起收进去。"
 },
 {
  "id": "yc-zhenbeipu",
  "name": "镇北堡西部影城",
  "city": "银川市",
  "adcode": "640105",
  "district": "西夏区",
  "address": "镇北堡110国道路东",
  "poiId": "B03B70256E",
  "location": [
   106.071976,
   38.61538
  ],
  "title": "大话西游",
  "year": 1995,
  "kind": "film",
  "scene": "至尊宝和紫霞站在土城楼上，说出那句「如果非要在这份爱上加一个期限」。",
  "shot": "站在城墙下往上拍，让两个人只剩剪影贴在黄土色的天上。"
 },
 {
  "id": "tlf-huoyanshan",
  "name": "火焰山景区",
  "city": "吐鲁番市",
  "adcode": "650402",
  "district": "高昌区",
  "address": "312国道北",
  "poiId": "B0FFFTMYIO",
  "location": [
   89.513296,
   42.918783
  ],
  "title": "西游记",
  "year": 1986,
  "kind": "series",
  "scene": "《三调芭蕉扇》，孙悟空借来一把假扇子，飞过八百里火焰山，火反而越扇越旺。",
  "shot": "傍晚拍赤红山体，把金箍棒温度计放在画面一侧当参照。"
 },
 {
  "id": "mo-lianaixiang",
  "name": "恋爱巷",
  "city": "澳门特别行政区",
  "adcode": "820002",
  "district": "花王堂区",
  "address": "恋爱巷",
  "poiId": "B0IA3BGQMC",
  "location": [
   113.545592,
   22.194272
  ],
  "title": "伊莎贝拉",
  "year": 2006,
  "kind": "film",
  "scene": "马振成和张碧欣喝了酒，半夜在这条五十米的小巷里一路追着跑。",
  "shot": "从巷口往里拍，让两侧的粉黄墙面被压成一条透视走廊。"
 },
 {
  "id": "hk-monster",
  "name": "海山楼（怪兽大厦）",
  "city": "香港特别行政区",
  "adcode": "810003",
  "district": "东区",
  "address": "鲗鱼涌英皇道1028号",
  "poiId": "B073C0RM8B",
  "location": [
   114.216861,
   22.281295
  ],
  "title": "变形金刚4",
  "year": 2014,
  "kind": "film",
  "scene": "剧组在这片楼群的天井里取景，抬头只剩一圈天。",
  "shot": "站在天井正中往上拍，五座大厦把天空压成一个形状。"
 },
 {
  "id": "hk-laitak",
  "name": "励德邨",
  "city": "香港特别行政区",
  "adcode": "810002",
  "district": "湾仔区",
  "address": "大坑励德村道2号",
  "poiId": "B073C04FX6",
  "location": [
   114.199359,
   22.275467
  ],
  "title": "攻壳机动队",
  "year": 2017,
  "kind": "film",
  "scene": "剧组站在圆形天井中央仰拍，二十七层楼道绕成一圈。",
  "shot": "贴着一侧墙往上拍，让环形楼道转成一个漩涡。"
 },
 {
  "id": "hk-goldfinch",
  "name": "兰芳道（金雀餐厅旧址）",
  "city": "香港特别行政区",
  "adcode": "810002",
  "district": "湾仔区",
  "address": "湾仔区",
  "poiId": "BZ7GPE01YT",
  "location": [
   114.188744,
   22.275766
  ],
  "title": "花样年华",
  "year": 2000,
  "kind": "film",
  "scene": "周慕云约苏丽珍在金雀餐厅吃饭，隔着一张小桌探问彼此的配偶。",
  "shot": "坐进卡座斜对面拍，把墙裙和那盏小壁灯一起框进来。"
 },
 {
  "id": "hk-jackson",
  "name": "昃臣道",
  "city": "香港特别行政区",
  "adcode": "810001",
  "district": "中西区",
  "address": "中西区",
  "poiId": "B0FFGQPZH3",
  "location": [
   114.165514,
   22.277869
  ],
  "title": "英雄本色",
  "year": 1986,
  "kind": "film",
  "scene": "小马哥戴着墨镜在路边吃肠粉，身后是汇丰银行和前立法会大楼。",
  "shot": "站在昃臣道路口朝汇丰方向拍，等人走进画面正中。"
 },
 {
  "id": "hk-meiwa",
  "name": "美华工业中心",
  "city": "香港特别行政区",
  "adcode": "810007",
  "district": "九龙城区",
  "address": "九龙城土瓜湾土瓜湾道94号",
  "poiId": "B073C03JFA",
  "location": [
   114.196619,
   22.316317
  ],
  "title": "英雄本色",
  "year": 1986,
  "kind": "film",
  "scene": "瘸了腿的小马哥窝在停车场替人擦车，蹲在地上吃盒饭。",
  "shot": "站在车库入口往里拍，让人和背后的水泥柱一层层退进去。"
 },
 {
  "id": "hk-fatmoon",
  "name": "佛堂门天后古庙",
  "city": "香港特别行政区",
  "adcode": "810015",
  "district": "西贡区",
  "address": "香港西贡",
  "poiId": "B073C03F2H",
  "location": [
   114.275633,
   22.378204
  ],
  "title": "英雄本色",
  "year": 1986,
  "kind": "film",
  "scene": "豪哥和小马哥在大庙等大哥成，说出「我咪神啰」。",
  "shot": "从庙前石阶往下拍，把海面和码头一起收进来。"
 },
 {
  "id": "hk-onpont",
  "name": "安邦商业大厦",
  "city": "香港特别行政区",
  "adcode": "810002",
  "district": "湾仔区",
  "address": "香港湾仔告士打道171-172号",
  "poiId": "B073C04FAL",
  "location": [
   114.183174,
   22.276992
  ],
  "title": "英雄本色",
  "year": 1986,
  "kind": "film",
  "scene": "小马哥在湾仔这栋楼的天台上被大哥成一伙人围打。",
  "shot": "站在天台边沿往外拍，一面是车流，一面是旧楼。"
 },
 {
  "id": "hk-tamar",
  "name": "添马政府总部",
  "city": "香港特别行政区",
  "adcode": "810001",
  "district": "中西区",
  "address": "金钟添马添美道2号",
  "poiId": "B073C0SXSZ",
  "location": [
   114.170684,
   22.278385
  ],
  "title": "寒战",
  "year": 2012,
  "kind": "film",
  "scene": "警队高层在这座「门常开」的大楼里对峙，门外就是维港。",
  "shot": "从添马公园草坪朝拱门拍，把门洞里的楼一起框进来。"
 },
 {
  "id": "hk-npgo",
  "name": "北角政府合署",
  "city": "香港特别行政区",
  "adcode": "810003",
  "district": "东区",
  "address": "北角渣华道333号13层",
  "poiId": "B073C04KNS",
  "location": [
   114.213055,
   22.289396
  ],
  "title": "无间道",
  "year": 2002,
  "kind": "film",
  "scene": "陈永仁和刘建明在天台对峙，「对不起，我是警察」。",
  "shot": "上天台朝维港方向拍，把人放在栏杆和天际线之间。"
 },
 {
  "id": "hk-wanfotemple",
  "name": "万佛寺",
  "city": "香港特别行政区",
  "adcode": "810016",
  "district": "沙田区",
  "address": "新界沙田排头村221号",
  "poiId": "B073C03DOD",
  "location": [
   114.189983,
   22.384974
  ],
  "title": "无间道",
  "year": 2002,
  "kind": "film",
  "scene": "韩琛在万佛寺向一众年轻社团成员祝酒。",
  "shot": "从殿前石阶往上拍，让一排佛像压在头顶。"
 },
 {
  "id": "hk-yuehai",
  "name": "粤海投资大厦",
  "city": "香港特别行政区",
  "adcode": "810001",
  "district": "中西区",
  "address": "干诺道中148号",
  "poiId": "B073C04635",
  "location": [
   114.156167,
   22.284479
  ],
  "title": "无间道",
  "year": 2002,
  "kind": "film",
  "scene": "黄志诚被从高楼抛下，落在的士车顶。",
  "shot": "站在干诺道中对面的行人道往上拍，把整面楼和街口收进去。"
 },
 {
  "id": "hk-leiyuemun",
  "name": "鲤鱼门公园及度假村",
  "city": "香港特别行政区",
  "adcode": "810003",
  "district": "东区",
  "address": "西湾山柴湾道75号",
  "poiId": "B073C04LOI",
  "location": [
   114.239661,
   22.272896
  ],
  "title": "无间道",
  "year": 2002,
  "kind": "film",
  "scene": "陈永仁被革出警校，走出操场时回头看了一眼。",
  "shot": "站在操场外沿往里拍，让营房排成一条斜线。"
 },
 {
  "id": "hk-westpier",
  "name": "海事处西区公众货物装卸区",
  "city": "香港特别行政区",
  "adcode": "810001",
  "district": "中西区",
  "address": "坚尼地城城西道",
  "poiId": "B073C04CMP",
  "location": [
   114.139527,
   22.286195
  ],
  "title": "春娇救志明",
  "year": 2017,
  "kind": "film",
  "scene": "春娇和志明在这片码头空地上玩滑板，海风把话吹散。",
  "shot": "贴着地面朝海拍，等日落把水泥地照成一片橘色。"
 },
 {
  "id": "hk-chingfung",
  "name": "清风街",
  "city": "香港特别行政区",
  "adcode": "810003",
  "district": "东区",
  "address": "清风街与英皇道交叉口西北20米",
  "poiId": "B0FFKXF7O1",
  "location": [
   114.197404,
   22.282104
  ],
  "title": "三岔口",
  "year": 2005,
  "kind": "film",
  "scene": "高架桥底三人追撞成一团，车灯在窄街里来回扫。",
  "shot": "站在英皇道口往桥底拍，让高架压住画面上半部。"
 },
 {
  "id": "hk-shekobeach",
  "name": "石澳海滩",
  "city": "香港特别行政区",
  "adcode": "810004",
  "district": "南区",
  "address": "Hong Kong,石澳半岛以东",
  "poiId": "B0FFHCTO6J",
  "location": [
   114.255906,
   22.22595
  ],
  "title": "喜剧之王",
  "year": 1999,
  "kind": "film",
  "scene": "尹天仇和柳飘飘沿着石澳的沙滩走，一路给彼此打气。",
  "shot": "顺着海岸线低角度拍，把人和浪放在同一条斜线上。"
 },
 {
  "id": "am-b001702cbc",
  "name": "罗汉寺",
  "city": "重庆市",
  "adcode": "500103",
  "district": "渝中区",
  "address": "解放碑街道罗汉寺街7号",
  "poiId": "B001702CBC",
  "location": [
   106.581619,
   29.559756
  ],
  "title": "疯狂的石头",
  "year": 2006,
  "kind": "film",
  "scene": "开场谢小盟在寺里拍照，道哥一伙假扮搬家公司从寺门口把玉石拎走。",
  "shot": "站在山门外的台阶下往上拍，把「罗汉寺」匾额和石阶一起框进来。"
 },
 {
  "id": "am-bv10452730",
  "name": "朝天门码头",
  "city": "重庆市",
  "adcode": "500103",
  "district": "渝中区",
  "address": "(停运)大竹林一一朝天门;(停运)朝天门-江北嘴",
  "poiId": "BV10452730",
  "location": [
   106.589277,
   29.563021
  ],
  "title": "疯狂的石头",
  "year": 2006,
  "kind": "film",
  "scene": "两江交汇的码头台阶上，几拨人各怀心事地错身而过。",
  "shot": "从码头高处往下拍台阶，让两江的分色线露在画面右上角。"
 },
 {
  "id": "am-bz9vnp0104",
  "name": "白象街",
  "city": "重庆市",
  "adcode": "500103",
  "district": "渝中区",
  "address": "渝中区",
  "poiId": "BZ9VNP0104",
  "location": [
   106.584233,
   29.554939
  ],
  "title": "火锅英雄",
  "year": 2016,
  "kind": "film",
  "scene": "洞子火锅开在老防空洞里，三兄弟的店就在这条街上。",
  "shot": "站在街口顺着防空洞的纵深拍，让门洞一圈圈往里收。"
 },
 {
  "id": "am-b0ffgbj8u6",
  "name": "千厮门大桥",
  "city": "重庆市",
  "adcode": "500157",
  "district": "两江新区",
  "address": "两江新区",
  "poiId": "B0FFGBJ8U6",
  "location": [
   106.57679,
   29.569264
  ],
  "title": "火锅英雄",
  "year": 2016,
  "kind": "film",
  "scene": "桥下江边的那场追逐，人和车在桥墩之间绕。",
  "shot": "退到江北一侧的江滩，低机位往上拍桥身和洪崖洞的灯。"
 },
 {
  "id": "am-b0ffgi0jvf",
  "name": "解放碑",
  "city": "重庆市",
  "adcode": "500103",
  "district": "渝中区",
  "address": "渝中区",
  "poiId": "B0FFGI0JVF",
  "location": [
   106.57688,
   29.556728
  ],
  "title": "从你的全世界路过",
  "year": 2016,
  "kind": "film",
  "scene": "全城双闪那一夜，镜头扫过碑下的十字路口。",
  "shot": "贴近碑座仰拍，把四面涌来的人流留在边缘。"
 },
 {
  "id": "am-bv11607370",
  "name": "渣滓洞",
  "city": "重庆市",
  "adcode": "500106",
  "district": "沙坪坝区",
  "address": "T003路;T198路",
  "poiId": "BV11607370",
  "location": [
   106.435452,
   29.582985
  ],
  "title": "烈火中永生",
  "year": 1965,
  "kind": "film",
  "scene": "影片里关押革命者的那座煤窑看守所，铁栅和石墙就是这里。",
  "shot": "站在院子中间朝天井上方拍，让三面高墙框住一小块天。"
 },
 {
  "id": "am-bv10045676",
  "name": "白公馆",
  "city": "重庆市",
  "adcode": "500106",
  "district": "沙坪坝区",
  "address": "210路;227路;T003路;T198路",
  "poiId": "BV10045676",
  "location": [
   106.433884,
   29.576311
  ],
  "title": "烈火中永生",
  "year": 1965,
  "kind": "film",
  "scene": "山腰上那栋被改成监狱的白色洋楼，影片的主要场景之一。",
  "shot": "从山下仰拍整栋楼和它背靠的山坡。"
 },
 {
  "id": "am-b001793zxl",
  "name": "夔门",
  "city": "重庆市",
  "adcode": "500236",
  "district": "奉节县",
  "address": "瞿塘峡西门",
  "poiId": "B001793ZXL",
  "location": [
   109.582154,
   31.038128
  ],
  "title": "三峡好人",
  "year": 2006,
  "kind": "film",
  "scene": "长江在这里被两山夹成一道门，船从门中穿过。",
  "shot": "在瞿塘峡口的高处俯拍，把两岸崖壁和江面收进同一竖幅。"
 },
 {
  "id": "am-b001707jk6",
  "name": "白帝城瞿塘峡",
  "city": "重庆市",
  "adcode": "500236",
  "district": "奉节县",
  "address": "夔门街道白帝山",
  "poiId": "B001707JK6",
  "location": [
   109.572869,
   31.0461
  ],
  "title": "三峡好人",
  "year": 2006,
  "kind": "film",
  "scene": "蓄水前的老县城与这座城中之城，是影片反复回望的地方。",
  "shot": "从对岸渡口往山上拍，让城楼压在山脊线上。"
 },
 {
  "id": "am-b0fff2rwfc",
  "name": "巫山神女峰",
  "city": "重庆市",
  "adcode": "500237",
  "district": "巫山县",
  "address": "滨江路9码头",
  "poiId": "B0FFF2RWFC",
  "location": [
   110.014172,
   31.032123
  ],
  "title": "巫山云雨",
  "year": 1996,
  "kind": "film",
  "scene": "江边的信号台和远处的神女峰，是这部片子最常出现的空镜。",
  "shot": "在江面船上朝岸上拍，把信号台和峰顶放在一条斜线上。"
 },
 {
  "id": "am-b0ffg8696h",
  "name": "南滨路",
  "city": "重庆市",
  "adcode": "500108",
  "district": "南岸区",
  "address": "南岸区",
  "poiId": "B0FFG8696H",
  "location": [
   106.576856,
   29.541622
  ],
  "title": "日照重庆",
  "year": 2010,
  "kind": "film",
  "scene": "父亲沿着江边一路打听儿子的下落，江对岸就是渝中半岛。",
  "shot": "贴着护栏拍对岸的天际线，人只留一个背影在画面边缘。"
 },
 {
  "id": "am-b001786tue",
  "name": "四川美术学院",
  "city": "重庆市",
  "adcode": "500107",
  "district": "九龙坡区",
  "address": "黄桷坪正街108号(四川美术学院地铁站4号口步行260米)",
  "poiId": "B001786TUE",
  "location": [
   106.541138,
   29.487559
  ],
  "title": "疯狂的石头",
  "year": 2006,
  "kind": "film",
  "scene": "老校区一带的厂房和铁轨，是影片几场追逐戏的背景。",
  "shot": "站在铁轨中间顺着轨道拍，让两侧的旧砖墙一路收到远处。"
 },
 {
  "id": "am-b00170aopa",
  "name": "重庆站",
  "city": "重庆市",
  "adcode": "500103",
  "district": "渝中区",
  "address": "菜袁路3号",
  "poiId": "B00170AOPA",
  "location": [
   106.545881,
   29.548814
  ],
  "title": "周渔的火车",
  "year": 2003,
  "kind": "film",
  "scene": "周渔每周坐火车往返两座城，站台是她反复出现的场景。",
  "shot": "在站台尽头朝铁轨拍，等一列车进站时按快门。"
 },
 {
  "id": "am-b00170ife4",
  "name": "磁器口古镇",
  "city": "重庆市",
  "adcode": "500106",
  "district": "沙坪坝区",
  "address": "磁南街1号",
  "poiId": "B00170IFE4",
  "location": [
   106.449705,
   29.581184
  ],
  "title": "一九四二",
  "year": 2012,
  "kind": "film",
  "scene": "抗战时期重庆的街市场景，青石板和吊脚楼是这里的底子。",
  "shot": "从巷口顺着石板路往里拍，把两侧的挑檐收进画面上沿。"
 },
 {
  "id": "am-b0ffi4au9h",
  "name": "安福路",
  "city": "上海市",
  "adcode": "310104",
  "district": "徐汇区",
  "address": "徐汇区",
  "poiId": "B0FFI4AU9H",
  "location": [
   121.444117,
   31.214114
  ],
  "title": "爱情神话",
  "year": 2021,
  "kind": "film",
  "scene": "老白和李小姐在这条路上走动、争执、和好。",
  "shot": "找一段梧桐树荫最密的地方顺着人行道拍，让树影落在地上。"
 },
 {
  "id": "am-b0ffgqbc5q",
  "name": "五原路",
  "city": "上海市",
  "adcode": "310104",
  "district": "徐汇区",
  "address": "徐汇区",
  "poiId": "B0FFGQBC5Q",
  "location": [
   121.444344,
   31.212268
  ],
  "title": "爱情神话",
  "year": 2021,
  "kind": "film",
  "scene": "老白去李小姐家要走过这条安静的小马路。",
  "shot": "贴着围墙边走边拍，把晾衣杆和花窗留在画面两侧。"
 },
 {
  "id": "am-b0ffgq57dc",
  "name": "永康路",
  "city": "上海市",
  "adcode": "310104",
  "district": "徐汇区",
  "address": "徐汇区",
  "poiId": "B0FFGQ57DC",
  "location": [
   121.456624,
   31.210392
  ],
  "title": "爱情神话",
  "year": 2021,
  "kind": "film",
  "scene": "几个人的日常都绕着这片街区转。",
  "shot": "在一家小店门口坐下，把街对面的人和招牌一起框进来。"
 },
 {
  "id": "am-b0ffgq6l24",
  "name": "黄河路",
  "city": "上海市",
  "adcode": "310101",
  "district": "黄浦区",
  "address": "黄浦区",
  "poiId": "B0FFGQ6L24",
  "location": [
   121.470057,
   31.235847
  ],
  "title": "繁花",
  "year": 2023,
  "kind": "series",
  "scene": "至真园开在这条路上，泡饭和生意一起在这条街翻滚。",
  "shot": "站在路口朝里拍，让两侧的霓虹招牌一层层叠上去。"
 },
 {
  "id": "am-b001574i9i",
  "name": "思南公馆",
  "city": "上海市",
  "adcode": "310101",
  "district": "黄浦区",
  "address": "瑞金二路街道复兴中路509号",
  "poiId": "B001574I9I",
  "location": [
   121.468956,
   31.214509
  ],
  "title": "罗曼蒂克消亡史",
  "year": 2016,
  "kind": "film",
  "scene": "老上海的洋房与法租界街景，影片的体面与崩塌都发生在这种房子里。",
  "shot": "在院子里顺着连廊拍，让红砖墙和梧桐各占一半。"
 },
 {
  "id": "am-b00155fxb3",
  "name": "外滩",
  "city": "上海市",
  "adcode": "310101",
  "district": "黄浦区",
  "address": "中山东一路",
  "poiId": "B00155FXB3",
  "location": [
   121.492127,
   31.233516
  ],
  "title": "罗曼蒂克消亡史",
  "year": 2016,
  "kind": "film",
  "scene": "黄浦江边那一排银行大楼，是老上海的门面。",
  "shot": "清晨人少时沿江拍建筑的侧立面，避免逆光。"
 },
 {
  "id": "am-b00155ho6y",
  "name": "上海田子坊",
  "city": "上海市",
  "adcode": "310101",
  "district": "黄浦区",
  "address": "泰康路210号(打浦桥地铁站1号口旁)",
  "poiId": "B00155HO6Y",
  "location": [
   121.468662,
   31.208197
  ],
  "title": "小时代",
  "year": 2013,
  "kind": "film",
  "scene": "石库门弄堂被改成小店，是片中年轻人常去的地方。",
  "shot": "站在弄堂口往里拍，让两侧招牌和头顶晾衣杆构成夹道。"
 },
 {
  "id": "am-b0fffdscnh",
  "name": "朱家角",
  "city": "上海市",
  "adcode": "310118",
  "district": "青浦区",
  "address": "青浦区",
  "poiId": "B0FFFDSCNH",
  "location": [
   121.044846,
   31.105314
  ],
  "title": "摇啊摇，摇到外婆桥",
  "year": 1995,
  "kind": "film",
  "scene": "水乡的河道和石桥，是影片里旧上海外围的那一层。",
  "shot": "站在放生桥上俯拍河道，等一条摇橹船进画面。"
 },
 {
  "id": "am-b00156dhew",
  "name": "上海大厦",
  "city": "上海市",
  "adcode": "310109",
  "district": "虹口区",
  "address": "北苏州路20号辅楼2楼",
  "poiId": "B00156DHEW",
  "location": [
   121.489948,
   31.244455
  ],
  "title": "苏州河",
  "year": 2000,
  "kind": "film",
  "scene": "苏州河口的这栋高楼，在片子里一次次出现在河的对岸。",
  "shot": "从外白渡桥北端朝大厦拍，把河面和楼身一起收进去。"
 },
 {
  "id": "am-b0fff5vnsv",
  "name": "南京路步行街",
  "city": "上海市",
  "adcode": "310101",
  "district": "黄浦区",
  "address": "南京东路558号",
  "poiId": "B0FFF5VNSV",
  "location": [
   121.479494,
   31.235983
  ],
  "title": "繁花",
  "year": 2023,
  "kind": "series",
  "scene": "宝总在这条路上来去，霓虹和人流是它的底色。",
  "shot": "在步行街中段等一班观光小火车经过，用慢门拉出光带。"
 },
 {
  "id": "am-b00157i9nm",
  "name": "进贤路",
  "city": "上海市",
  "adcode": "310101",
  "district": "黄浦区",
  "address": "黄浦区",
  "poiId": "B00157I9NM",
  "location": [
   121.458994,
   31.221427
  ],
  "title": "繁花",
  "year": 2023,
  "kind": "series",
  "scene": "玲子的小饭店开在这条小马路上，夜宵和心事都在这儿。",
  "shot": "站在路口朝里拍，把一排小店的门头和灯箱叠起来。"
 },
 {
  "id": "am-b001542f38",
  "name": "上海展览中心",
  "city": "上海市",
  "adcode": "310106",
  "district": "静安区",
  "address": "延安中路1000号(静安寺地铁站8号口步行340米)",
  "poiId": "B001542F38",
  "location": [
   121.45276,
   31.224701
  ],
  "title": "小时代",
  "year": 2013,
  "kind": "film",
  "scene": "苏式尖顶和柱廊，是片中最气派的一场戏的场地。",
  "shot": "从延安中路一侧退到马路对面，拍整座建筑的对称立面。"
 },
 {
  "id": "am-b00156evqo",
  "name": "陆家嘴",
  "city": "上海市",
  "adcode": "310115",
  "district": "浦东新区",
  "address": "浦东新区",
  "poiId": "B00156EVQO",
  "location": [
   121.5025,
   31.237015
  ],
  "title": "杜拉拉升职记",
  "year": 2010,
  "kind": "film",
  "scene": "玻璃幕墙里的一间间格子间，是这部职场片的全部战场。",
  "shot": "从天桥或滨江大道拍三件套，把人物放在前景的护栏边。"
 },
 {
  "id": "am-b00154bde9",
  "name": "静安寺",
  "city": "上海市",
  "adcode": "310106",
  "district": "静安区",
  "address": "南京西路1686号",
  "poiId": "B00154BDE9",
  "location": [
   121.44532,
   31.223505
  ],
  "title": "爱情神话",
  "year": 2021,
  "kind": "film",
  "scene": "金顶在车流里一闪而过，是这一带最显眼的路标。",
  "shot": "站在人行天桥上朝寺顶拍，用长焦压缩车流和屋檐。"
 },
 {
  "id": "am-bzagr0033n",
  "name": "多伦路",
  "city": "上海市",
  "adcode": "310109",
  "district": "虹口区",
  "address": "虹口区",
  "poiId": "BZAGR0033N",
  "location": [
   121.481702,
   31.264469
  ],
  "title": "鲁迅",
  "year": 2005,
  "kind": "film",
  "scene": "上世纪二三十年代的虹口街景，影片里的文人聚散都在这条小街上。",
  "shot": "顺着石板路拍两侧的旧洋房，避开新装的店招。"
 },
 {
  "id": "am-b000a8uin8",
  "name": "故宫博物院",
  "city": "北京市",
  "adcode": "110101",
  "district": "东城区",
  "address": "景山前街4号",
  "poiId": "B000A8UIN8",
  "location": [
   116.397029,
   39.917839
  ],
  "title": "末代皇帝",
  "year": 1987,
  "kind": "film",
  "scene": "溥仪在紫禁城里长大，红墙和金水桥是他全部的世界。",
  "shot": "在午门前用长焦压缩广场，把人拍成一个小点。"
 },
 {
  "id": "am-bv11266825",
  "name": "天坛",
  "city": "北京市",
  "adcode": "110101",
  "district": "东城区",
  "address": "夜间农业展览馆线(夜航2线);大兴机场巴士北京站线",
  "poiId": "BV11266825",
  "location": [
   116.420677,
   39.885061
  ],
  "title": "末代皇帝",
  "year": 1987,
  "kind": "film",
  "scene": "祈年殿的蓝顶下，皇权只剩一个空壳。",
  "shot": "从丹陛桥南端朝祈年殿拍，让三层檐在一条中轴上。"
 },
 {
  "id": "am-b0ffl0dzyp",
  "name": "钟鼓楼",
  "city": "北京市",
  "adcode": "110111",
  "district": "房山区",
  "address": "韩村河镇圣水峪村旁边上方山国家森林公园(东南角)",
  "poiId": "B0FFL0DZYP",
  "location": [
   115.83255,
   39.670677
  ],
  "title": "邪不压正",
  "year": 2018,
  "kind": "film",
  "scene": "李天然在钟楼的屋顶上飞檐走壁，俯瞰整片灰瓦。",
  "shot": "上到鼓楼一侧的高处平拍屋顶，让人只占画面十分之一。"
 },
 {
  "id": "am-b000a8ur3u",
  "name": "前门大街",
  "city": "北京市",
  "adcode": "110101",
  "district": "东城区",
  "address": "前门西河沿街1号",
  "poiId": "B000A8UR3U",
  "location": [
   116.403895,
   39.896152
  ],
  "title": "邪不压正",
  "year": 2018,
  "kind": "film",
  "scene": "有轨电车和牌楼之间，是这部片最热闹的一条街。",
  "shot": "站在街心等电车进画，用广角把两侧牌楼一起收进去。"
 },
 {
  "id": "am-b0fffdppfr",
  "name": "紫檀雕故宫角楼",
  "city": "北京市",
  "adcode": "110105",
  "district": "朝阳区",
  "address": "建国路23号中国紫檀博物馆紫檀宫1层",
  "poiId": "B0FFFDPPFR",
  "location": [
   116.526152,
   39.910305
  ],
  "title": "邪不压正",
  "year": 2018,
  "kind": "film",
  "scene": "筒子河围着的那座角楼，是北京最常见的空镜。",
  "shot": "在河对岸拍倒影，等无风的清晨。"
 },
 {
  "id": "am-b0ffg6vf81",
  "name": "正阳门箭楼",
  "city": "北京市",
  "adcode": "110101",
  "district": "东城区",
  "address": "前门大街2号前门商业区A2地块",
  "poiId": "B0FFG6VF81",
  "location": [
   116.39791,
   39.899368
  ],
  "title": "邪不压正",
  "year": 2018,
  "kind": "film",
  "scene": "城楼下的广场，是片中几场对峙的地方。",
  "shot": "从南往北拍城楼正面，避开前景的车流。"
 },
 {
  "id": "am-b0ffff7sw7",
  "name": "后海",
  "city": "北京市",
  "adcode": "110102",
  "district": "西城区",
  "address": "西城区",
  "poiId": "B0FFFF7SW7",
  "location": [
   116.385357,
   39.942603
  ],
  "title": "老炮儿",
  "year": 2015,
  "kind": "film",
  "scene": "沿湖的酒吧和胡同口，是六爷活动的半径。",
  "shot": "在银锭桥上朝湖面拍，把两岸的柳树收进画框。"
 },
 {
  "id": "am-b0fffah7i9",
  "name": "南锣鼓巷",
  "city": "北京市",
  "adcode": "110101",
  "district": "东城区",
  "address": "交道口街道南大街(南锣鼓巷地铁站E西北口旁)",
  "poiId": "B0FFFAH7I9",
  "location": [
   116.402394,
   39.937182
  ],
  "title": "老炮儿",
  "year": 2015,
  "kind": "film",
  "scene": "老北京的胡同肌理，在片子里是六爷守的那点规矩。",
  "shot": "从巷口沿主街拍，两侧门墩和店招一起进画。"
 },
 {
  "id": "am-b000a8wsbe",
  "name": "中关村",
  "city": "北京市",
  "adcode": "110108",
  "district": "海淀区",
  "address": "海淀区",
  "poiId": "B000A8WSBE",
  "location": [
   116.321669,
   39.985266
  ],
  "title": "中国合伙人",
  "year": 2013,
  "kind": "film",
  "scene": "三个年轻人从这里起步，把补习班办成了一家公司。",
  "shot": "在写字楼群里仰拍玻璃幕墙，让人站在光斑最亮处。"
 },
 {
  "id": "am-bv10013408",
  "name": "圆明园",
  "city": "北京市",
  "adcode": "110108",
  "district": "海淀区",
  "address": "4号线/大兴线",
  "poiId": "BV10013408",
  "location": [
   116.309879,
   39.999581
  ],
  "title": "火烧圆明园",
  "year": 1983,
  "kind": "film",
  "scene": "西洋楼残柱立在荒草里，是这部片子最后的画面。",
  "shot": "在大水法前低角度仰拍，让断柱顶住画面上沿。"
 },
 {
  "id": "am-b000a61f7a",
  "name": "卢沟桥",
  "city": "北京市",
  "adcode": "110106",
  "district": "丰台区",
  "address": "宛平城西城门马路对面",
  "poiId": "B000A61F7A",
  "location": [
   116.220684,
   39.850474
  ],
  "title": "七七事变",
  "year": 1995,
  "kind": "film",
  "scene": "石狮子和桥面，是这场战争开始的地方。",
  "shot": "贴着桥栏拍石狮，用长焦把远处的桥拱压在一起。"
 },
 {
  "id": "am-b000a7i1ol",
  "name": "景山公园",
  "city": "北京市",
  "adcode": "110102",
  "district": "西城区",
  "address": "景山西街44号",
  "poiId": "B000A7I1OL",
  "location": [
   116.396551,
   39.925875
  ],
  "title": "末代皇帝",
  "year": 1987,
  "kind": "film",
  "scene": "从万春亭往下看，整座紫禁城在脚下铺开。",
  "shot": "上到万春亭，朝南拍故宫全景，等落日前的侧光。"
 },
 {
  "id": "am-bzdbpw01yy",
  "name": "东交民巷",
  "city": "北京市",
  "adcode": "110101",
  "district": "东城区",
  "address": "东城区",
  "poiId": "BZDBPW01YY",
  "location": [
   116.407941,
   39.902463
  ],
  "title": "邪不压正",
  "year": 2018,
  "kind": "film",
  "scene": "旧使馆区的洋楼和梧桐，是片中另一片天地。",
  "shot": "顺着巷子拍两侧的红砖洋房，让路面占下三分之一。"
 },
 {
  "id": "am-bzdcpw029k",
  "name": "内务部街",
  "city": "北京市",
  "adcode": "110101",
  "district": "东城区",
  "address": "东城区",
  "poiId": "BZDCPW029K",
  "location": [
   116.420318,
   39.919138
  ],
  "title": "邪不压正",
  "year": 2018,
  "kind": "film",
  "scene": "李天然藏身的那片胡同就在这一带。",
  "shot": "从胡同口往里拍，把门楼和山墙的层次留住。"
 },
 {
  "id": "am-b0fffwaiwk",
  "name": "首钢园",
  "city": "北京市",
  "adcode": "110107",
  "district": "石景山区",
  "address": "石景山路68号",
  "poiId": "B0FFFWAIWK",
  "location": [
   116.155232,
   39.915415
  ],
  "title": "钢铁年代",
  "year": 2011,
  "kind": "series",
  "scene": "高炉和铁轨还在，是这部工业剧的全部背景。",
  "shot": "站在高炉下仰拍钢架，人站在廊道里做比例。"
 },
 {
  "id": "am-bzd2q204dw",
  "name": "解放北路",
  "city": "天津市",
  "adcode": "120103",
  "district": "河西区",
  "address": "河西区",
  "poiId": "BZD2Q204DW",
  "location": [
   117.219775,
   39.116216
  ],
  "title": "师父",
  "year": 2015,
  "kind": "film",
  "scene": "民国天津的银行街，武行的人和钱庄的事都在这条路上。",
  "shot": "顺着街拍两侧的西洋立面，用长焦压缩纵深。"
 },
 {
  "id": "am-b00160e5vj",
  "name": "天津五大道文化",
  "city": "天津市",
  "adcode": "120101",
  "district": "和平区",
  "address": "重庆道83号",
  "poiId": "B00160E5VJ",
  "location": [
   117.203601,
   39.110567
  ],
  "title": "师父",
  "year": 2015,
  "kind": "film",
  "scene": "小洋楼围成的街区，是片中几位武师的住处。",
  "shot": "在民园广场外沿街拍，把梧桐和砖墙一起收进来。"
 },
 {
  "id": "am-bv11275350",
  "name": "意式风情区",
  "city": "天津市",
  "adcode": "120105",
  "district": "河北区",
  "address": "156路;176路;24路专线;27路;324路;5路;634路;635路;638路;639路东线定点;639路西线;645路;645路区间;663路快线;802路;806路;827路;832路;8路;905路;观光3路",
  "poiId": "BV11275350",
  "location": [
   117.196159,
   39.135652
  ],
  "title": "师父",
  "year": 2015,
  "kind": "film",
  "scene": "意式的拱廊和广场，是天津最不像北方的一块地方。",
  "shot": "站在广场中央朝拱廊拍，等没有游人的清晨。"
 },
 {
  "id": "am-b00160f6y9",
  "name": "天津之眼",
  "city": "天津市",
  "adcode": "120106",
  "district": "红桥区",
  "address": "三岔河口永乐桥上",
  "poiId": "B00160F6Y9",
  "location": [
   117.186217,
   39.154286
  ],
  "title": "天台爱情",
  "year": 2013,
  "kind": "film",
  "scene": "横跨河面的摩天轮，是这座城市最好认的轮廓。",
  "shot": "在对岸河堤上等天黑，用慢门拍轮圈的光。"
 },
 {
  "id": "am-b0i1419u2r",
  "name": "古文化街",
  "city": "天津市",
  "adcode": "120104",
  "district": "南开区",
  "address": "南开区",
  "poiId": "B0I1419U2R",
  "location": [
   117.192192,
   39.143891
  ],
  "title": "神鞭",
  "year": 1986,
  "kind": "film",
  "scene": "清末天津卫的市井，就在这条街的牌楼和幌子之间。",
  "shot": "从牌楼下往街里拍，让两侧的挑檐夹住视线。"
 },
 {
  "id": "am-bv10060883",
  "name": "汉正街",
  "city": "武汉市",
  "adcode": "420104",
  "district": "硚口区",
  "address": "6号线",
  "poiId": "BV10060883",
  "location": [
   114.274677,
   30.571218
  ],
  "title": "万箭穿心",
  "year": 2012,
  "kind": "film",
  "scene": "李宝莉挑着扁担在这条街上讨生活，一挑就是十年。",
  "shot": "站在街口往里拍，让挑担的人从画面中间穿过去。"
 },
 {
  "id": "am-b0ffgja77f",
  "name": "江汉关大楼",
  "city": "武汉市",
  "adcode": "420103",
  "district": "江汉区",
  "address": "民生路与花楼街交叉口东100米",
  "poiId": "B0FFGJA77F",
  "location": [
   114.297393,
   30.576071
  ],
  "title": "南方车站的聚会",
  "year": 2019,
  "kind": "film",
  "scene": "钟楼下的江边，是这部片子里少有的城市中心画面。",
  "shot": "退到江滩上拍钟楼和背后的老房子。"
 },
 {
  "id": "am-b0ffgcig85",
  "name": "汉口江滩",
  "city": "武汉市",
  "adcode": "420102",
  "district": "江岸区",
  "address": "江滩大道1号",
  "poiId": "B0FFGCIG85",
  "location": [
   114.319404,
   30.610162
  ],
  "title": "南方车站的聚会",
  "year": 2019,
  "kind": "film",
  "scene": "芦苇和江水，是片中人物逃离的那一侧。",
  "shot": "在芦苇丛里朝江面拍，让人只露半个身子。"
 },
 {
  "id": "am-b001b0i4k0",
  "name": "黄鹤楼",
  "city": "武汉市",
  "adcode": "420106",
  "district": "武昌区",
  "address": "蛇山西山坡特1号(地铁司门口黄鹤楼站A出口步行500m)",
  "poiId": "B001B0I4K0",
  "location": [
   114.302467,
   30.544649
  ],
  "title": "长安三万里",
  "year": 2023,
  "kind": "film",
  "scene": "片中李白与崔颢的诗都落在这座楼上。",
  "shot": "从长江大桥引桥上拍楼身全景，避开前景的树。"
 },
 {
  "id": "am-b001b1h7is",
  "name": "昙华林",
  "city": "武汉市",
  "adcode": "420106",
  "district": "武昌区",
  "address": "粮道街道胭脂路仁济医院西侧",
  "poiId": "B001B1H7IS",
  "location": [
   114.308791,
   30.55194
  ],
  "title": "南方车站的聚会",
  "year": 2019,
  "kind": "film",
  "scene": "武昌的老街和矮房，是这部片子里的生活底色。",
  "shot": "顺着坡道往下拍，让两侧的红砖墙在尽头合上。"
 },
 {
  "id": "am-b001b0a0ck",
  "name": "东湖生态旅游",
  "city": "武汉市",
  "adcode": "420106",
  "district": "武昌区",
  "address": "沿湖大道16号",
  "poiId": "B001B0A0CK",
  "location": [
   114.41397,
   30.549509
  ],
  "title": "万箭穿心",
  "year": 2012,
  "kind": "film",
  "scene": "湖边的长堤，是李宝莉少数喘口气的地方。",
  "shot": "在堤上朝湖心拍，把对岸的树线压在水面附近。"
 },
 {
  "id": "am-b0ffhveecg",
  "name": "中山陵",
  "city": "南京市",
  "adcode": "320102",
  "district": "玄武区",
  "address": "石象路7号",
  "poiId": "B0FFHVEECG",
  "location": [
   118.854097,
   32.054508
  ],
  "title": "建国大业",
  "year": 2009,
  "kind": "film",
  "scene": "392 级台阶之上，是这座城最庄重的一处。",
  "shot": "从博爱坊下往上拍台阶，人站在中轴上。"
 },
 {
  "id": "am-b001905n9d",
  "name": "侵华日军南京大屠杀遇难同胞纪念馆",
  "city": "南京市",
  "adcode": "320105",
  "district": "建邺区",
  "address": "水西门大街418号",
  "poiId": "B001905N9D",
  "location": [
   118.742372,
   32.035217
  ],
  "title": "南京！南京！",
  "year": 2009,
  "kind": "film",
  "scene": "灰色的墙和碎石广场，是这部片子最沉重的一段。",
  "shot": "在广场边缘拍墙面和天空，平视，不摆人。"
 },
 {
  "id": "am-b00190bset",
  "name": "秦淮河",
  "city": "南京市",
  "adcode": "320104",
  "district": "秦淮区",
  "address": "钞库街",
  "poiId": "B00190BSET",
  "location": [
   118.792026,
   32.021196
  ],
  "title": "桃花扇",
  "year": 1963,
  "kind": "film",
  "scene": "画舫和灯影，是这条河几百年不变的样子。",
  "shot": "在夫子庙一侧的桥上俯拍，等画舫进画。"
 },
 {
  "id": "am-b0fffnpeef",
  "name": "明城墙遗址",
  "city": "南京市",
  "adcode": "320104",
  "district": "秦淮区",
  "address": "中华路",
  "poiId": "B0FFFNPEEF",
  "location": [
   118.768463,
   32.019499
  ],
  "title": "建国大业",
  "year": 2009,
  "kind": "film",
  "scene": "砖墙上还能看到铭文，是这座城最老的一层皮。",
  "shot": "在城墙上朝垛口拍，让墙砖的纹理占满画面。"
 },
 {
  "id": "am-b001905yq1",
  "name": "先锋书店",
  "city": "南京市",
  "adcode": "320106",
  "district": "鼓楼区",
  "address": "广州路173号五台山体育馆地下车库(古南都饭店对面)",
  "poiId": "B001905YQ1",
  "location": [
   118.773496,
   32.05072
  ],
  "title": "推拿",
  "year": 2014,
  "kind": "film",
  "scene": "由地下车库改成的书店，是这座城爱书人的据点。",
  "shot": "站在坡道尽头往下拍，把书墙和顶上的十字架一起收进来。"
 },
 {
  "id": "am-b023b09lkr",
  "name": "雷峰塔",
  "city": "杭州市",
  "adcode": "330106",
  "district": "西湖区",
  "address": "南山路15号",
  "poiId": "B023B09LKR",
  "location": [
   120.148849,
   30.230934
  ],
  "title": "新白娘子传奇",
  "year": 1992,
  "kind": "series",
  "scene": "塔倒之日，是这部戏最痛的一场。",
  "shot": "在净慈寺前朝塔拍，把夕照山的轮廓带进画面。"
 },
 {
  "id": "am-b0mum5vsrp",
  "name": "西溪湿地洪园奇妙游",
  "city": "杭州市",
  "adcode": "330110",
  "district": "余杭区",
  "address": "天目山路518号西溪国家湿地公园(西北角)",
  "poiId": "B0MUM5VSRP",
  "location": [
   120.049486,
   30.265452
  ],
  "title": "非诚勿扰",
  "year": 2008,
  "kind": "film",
  "scene": "摇橹船穿过芦苇荡，是片中杭州那一整段的外景。",
  "shot": "坐在船头朝前拍，让两侧芦苇夹出一条水路。"
 },
 {
  "id": "am-b023b02842",
  "name": "灵隐寺",
  "city": "杭州市",
  "adcode": "330106",
  "district": "西湖区",
  "address": "法云弄1号",
  "poiId": "B023B02842",
  "location": [
   120.101406,
   30.240826
  ],
  "title": "非诚勿扰",
  "year": 2008,
  "kind": "film",
  "scene": "飞来峰下的石阶和殿宇，是片中求签的那一段。",
  "shot": "在飞来峰一侧拍大殿的檐角，用石壁当前景。"
 },
 {
  "id": "am-b0fffedks3",
  "name": "西湖",
  "city": "杭州市",
  "adcode": "330106",
  "district": "西湖区",
  "address": "西湖区",
  "poiId": "B0FFFEDKS3",
  "location": [
   120.144302,
   30.246255
  ],
  "title": "非诚勿扰",
  "year": 2008,
  "kind": "film",
  "scene": "湖面和远山，是这部片子最舒展的几组空镜。",
  "shot": "在苏堤上朝三潭印月拍，用长焦把远山压薄。"
 },
 {
  "id": "am-bv10654870",
  "name": "清河坊",
  "city": "杭州市",
  "adcode": "330102",
  "district": "上城区",
  "address": "(停运)127路;(停运)8208路;195路;4路(双休日);84路;8路",
  "poiId": "BV10654870",
  "location": [
   120.171485,
   30.240654
  ],
  "title": "非诚勿扰",
  "year": 2008,
  "kind": "film",
  "scene": "老字号的幌子和石板路，是杭州的市井一面。",
  "shot": "顺着街拍两侧的木质店招，让挑檐在画面上方合拢。"
 },
 {
  "id": "am-bv10389423",
  "name": "龙井村",
  "city": "杭州市",
  "adcode": "330106",
  "district": "西湖区",
  "address": "27B路",
  "poiId": "BV10389423",
  "location": [
   120.106641,
   30.218168
  ],
  "title": "非诚勿扰",
  "year": 2008,
  "kind": "film",
  "scene": "茶山一层层铺开，是片中喝茶那一段的实景。",
  "shot": "站在茶垄之间朝山下拍，把人放在曲线的拐点上。"
 },
 {
  "id": "am-bv10862415",
  "name": "冼村",
  "city": "广州市",
  "adcode": "440106",
  "district": "天河区",
  "address": "(在建)13号线二期;(在建)18号线后通段;18号线",
  "poiId": "BV10862415",
  "location": [
   113.328157,
   23.125722
  ],
  "title": "风中有朵雨做的云",
  "year": 2018,
  "kind": "film",
  "scene": "握手楼和拆迁工地挤在一起，是片中那桩案子的现场。",
  "shot": "站在村口的空地上朝楼群拍，让人被高密度压住。"
 },
 {
  "id": "am-bv10024361",
  "name": "珠江新城",
  "city": "广州市",
  "adcode": "440106",
  "district": "天河区",
  "address": "3号线;5号线",
  "poiId": "BV10024361",
  "location": [
   113.321202,
   23.119366
  ],
  "title": "风中有朵雨做的云",
  "year": 2018,
  "kind": "film",
  "scene": "玻璃塔楼和旧村只隔一条街，是这部片子最直接的对照。",
  "shot": "从天桥拍塔楼与旧楼同框，用长焦压平远近。"
 },
 {
  "id": "am-b00141k0nm",
  "name": "上下九",
  "city": "广州市",
  "adcode": "440103",
  "district": "荔湾区",
  "address": "荔湾区",
  "poiId": "B00141K0NM",
  "location": [
   113.251501,
   23.115824
  ],
  "title": "雅马哈鱼档",
  "year": 1984,
  "kind": "film",
  "scene": "骑楼底下的个体户，是八十年代广州最鲜活的一段。",
  "shot": "站在骑楼下拍纵深，让两侧柱子一列列收进去。"
 },
 {
  "id": "am-b0ffgiqqz9",
  "name": "石室圣心大教堂天主像",
  "city": "广州市",
  "adcode": "440104",
  "district": "越秀区",
  "address": "一德路56号",
  "poiId": "B0FFGIQQZ9",
  "location": [
   113.260097,
   23.114687
  ],
  "title": "十月围城",
  "year": 2009,
  "kind": "film",
  "scene": "花岗岩砌成的双塔，是旧广州最不像中国的一处。",
  "shot": "在广场正面拍两座尖塔，用广角把整面外墙收进来。"
 },
 {
  "id": "am-bv10015239",
  "name": "陈家祠",
  "city": "广州市",
  "adcode": "440103",
  "district": "荔湾区",
  "address": "1号线;8号线",
  "poiId": "BV10015239",
  "location": [
   113.246439,
   23.125727
  ],
  "title": "南拳王",
  "year": 1984,
  "kind": "film",
  "scene": "满屋的木雕砖雕，是岭南宗族最气派的一处。",
  "shot": "在庭院里朝正厅拍，让屋脊上的陶塑占住画面上沿。"
 },
 {
  "id": "am-b00140ufhc",
  "name": "中山纪念堂",
  "city": "广州市",
  "adcode": "440104",
  "district": "越秀区",
  "address": "东风中路299号(纪念堂地铁站C口步行130米)",
  "poiId": "B00140UFHC",
  "location": [
   113.264692,
   23.13286
  ],
  "title": "孙中山",
  "year": 1986,
  "kind": "film",
  "scene": "蓝顶的八角形殿堂，是这座城最庄重的一处。",
  "shot": "在纪念堂前的草坪拍正面，让人站在中轴线的尽头。"
 },
 {
  "id": "am-b02db05l2o",
  "name": "湖南第一师范学院东方红校区",
  "city": "长沙市",
  "adcode": "430104",
  "district": "岳麓区",
  "address": "枫林三路1015号",
  "poiId": "B02DB05L2O",
  "location": [
   112.86791,
   28.195421
  ],
  "title": "恰同学少年",
  "year": 2007,
  "kind": "series",
  "scene": "青砖回廊和旧教室，是这部戏最主要的场景。",
  "shot": "站在回廊中间拍两侧立柱，让光从檐下透进来。"
 },
 {
  "id": "am-b02db065d6",
  "name": "岳麓山",
  "city": "长沙市",
  "adcode": "430104",
  "district": "岳麓区",
  "address": "岳麓区",
  "poiId": "B02DB065D6",
  "location": [
   112.936763,
   28.187549
  ],
  "title": "恰同学少年",
  "year": 2007,
  "kind": "series",
  "scene": "山上那条路，他们跑过很多次。",
  "shot": "在登山道上朝下拍，让石阶和树冠一起入画。"
 },
 {
  "id": "am-b02db03zux",
  "name": "天心阁",
  "city": "长沙市",
  "adcode": "430103",
  "district": "天心区",
  "address": "天心路17号",
  "poiId": "B02DB03ZUX",
  "location": [
   112.981861,
   28.184754
  ],
  "title": "湘江北去",
  "year": 2011,
  "kind": "series",
  "scene": "老城墙上的阁楼，是长沙城里最老的地标。",
  "shot": "从城墙下仰拍阁楼，让条石墙基占住画面下三分之一。"
 },
 {
  "id": "am-b0214024b4",
  "name": "八大关",
  "city": "青岛市",
  "adcode": "370202",
  "district": "市南区",
  "address": "武胜关支路10号",
  "poiId": "B0214024B4",
  "location": [
   120.350903,
   36.053625
  ],
  "title": "送你一朵小红花",
  "year": 2020,
  "kind": "film",
  "scene": "每条街种一种树，红瓦黄墙散在坡上。",
  "shot": "在坡道上朝海的方向拍，让屋顶和远处的海面同框。"
 },
 {
  "id": "am-b0ffgqiqfj",
  "name": "大学路",
  "city": "青岛市",
  "adcode": "370202",
  "district": "市南区",
  "address": "市南区",
  "poiId": "B0FFGQIQFJ",
  "location": [
   120.334569,
   36.063362
  ],
  "title": "最好的我们",
  "year": 2019,
  "kind": "series",
  "scene": "红墙和梧桐搭起的这条街，是青岛最像电影的一条路。",
  "shot": "在红墙转角拍，等有人骑车经过的时候。"
 },
 {
  "id": "am-b021406xpt",
  "name": "小鱼山",
  "city": "青岛市",
  "adcode": "370202",
  "district": "市南区",
  "address": "八大关街道福山支路24号",
  "poiId": "B021406XPT",
  "location": [
   120.336558,
   36.058765
  ],
  "title": "送你一朵小红花",
  "year": 2020,
  "kind": "film",
  "scene": "从山上往下看，整片红瓦屋顶一直铺到海边。",
  "shot": "上到览潮阁，朝汇泉湾方向拍红瓦与海的交界。"
 },
 {
  "id": "am-b0214075ft",
  "name": "信号山",
  "city": "青岛市",
  "adcode": "370202",
  "district": "市南区",
  "address": "龙山路16号甲",
  "poiId": "B0214075FT",
  "location": [
   120.330961,
   36.066163
  ],
  "title": "送你一朵小红花",
  "year": 2020,
  "kind": "film",
  "scene": "三个红色的蘑菇球立在山上，是青岛最好认的高点。",
  "shot": "在观景台绕一圈拍老城，用长焦挑出屋顶的层次。"
 },
 {
  "id": "am-b0ffgqi1hs",
  "name": "中山路",
  "city": "青岛市",
  "adcode": "370203",
  "district": "市北区",
  "address": "市北区",
  "poiId": "B0FFGQI1HS",
  "location": [
   120.318493,
   36.072116
  ],
  "title": "送你一朵小红花",
  "year": 2020,
  "kind": "film",
  "scene": "老商埠的骑楼一条街，尽头就是栈桥。",
  "shot": "站在街心朝海的方向拍，让人流在两侧虚掉。"
 },
 {
  "id": "am-b0ldaujecl",
  "name": "青岛火车站栈桥海景美仑酒店",
  "city": "青岛市",
  "adcode": "370202",
  "district": "市南区",
  "address": "湖南路59号(青岛站地铁站D口旁)",
  "poiId": "B0LDAUJECL",
  "location": [
   120.314914,
   36.06495
  ],
  "title": "最好的我们",
  "year": 2019,
  "kind": "series",
  "scene": "带钟楼的老站房，是这部戏里离别的场景。",
  "shot": "在站前广场拍钟楼正面，避开新加的广告牌。"
 },
 {
  "id": "am-b025003x94",
  "name": "厦门大学",
  "city": "厦门市",
  "adcode": "350203",
  "district": "思明区",
  "address": "思明南路422号",
  "poiId": "B025003X94",
  "location": [
   118.101683,
   24.436084
  ],
  "title": "同桌的你",
  "year": 2014,
  "kind": "film",
  "scene": "芙蓉湖和上弦场，是这部片子里校园戏的主场景。",
  "shot": "在芙蓉湖边拍建南大礼堂，让水面占下半幅。"
 },
 {
  "id": "am-bz86q900pd",
  "name": "中山路",
  "city": "厦门市",
  "adcode": "350203",
  "district": "思明区",
  "address": "思明区",
  "poiId": "BZ86Q900PD",
  "location": [
   118.074456,
   24.454171
  ],
  "title": "疯狂的赛车",
  "year": 2009,
  "kind": "film",
  "scene": "骑楼老街上的追逐，是这部片子最热闹的一段。",
  "shot": "站在街口顺着骑楼拍，让人流在画面前后交错。"
 },
 {
  "id": "am-b0fff3dpig",
  "name": "集美学村",
  "city": "厦门市",
  "adcode": "350211",
  "district": "集美区",
  "address": "集美街道银江路183号",
  "poiId": "B0FFF3DPIG",
  "location": [
   118.101007,
   24.568937
  ],
  "title": "疯狂的赛车",
  "year": 2009,
  "kind": "film",
  "scene": "嘉庚建筑的红砖白石，是片子里的几场过场。",
  "shot": "在龙舟池边拍整排建筑的倒影。"
 },
 {
  "id": "am-b020001r2q",
  "name": "拙政园",
  "city": "苏州市",
  "adcode": "320508",
  "district": "姑苏区",
  "address": "东北街178号",
  "poiId": "B020001R2Q",
  "location": [
   120.629211,
   31.324194
  ],
  "title": "红楼梦",
  "year": 1987,
  "kind": "series",
  "scene": "亭台和水榭，是这部戏里大观园的那一层底色。",
  "shot": "在远香堂前拍水面和对岸的亭子，让倒影占一半。"
 },
 {
  "id": "am-b02000iqjs",
  "name": "周庄古镇",
  "city": "苏州市",
  "adcode": "320583",
  "district": "昆山市",
  "address": "周庄镇全福路43号",
  "poiId": "B02000IQJS",
  "location": [
   120.85091,
   31.114744
  ],
  "title": "摇啊摇，摇到外婆桥",
  "year": 1995,
  "kind": "film",
  "scene": "双桥下的河道，是这部片子最典型的水乡画面。",
  "shot": "站在双桥上俯拍河道，等一条船从桥洞下出来。"
 },
 {
  "id": "am-bv11147400",
  "name": "虎丘",
  "city": "苏州市",
  "adcode": "320508",
  "district": "姑苏区",
  "address": "6号线",
  "poiId": "BV11147400",
  "location": [
   120.579227,
   31.330074
  ],
  "title": "红楼梦",
  "year": 1987,
  "kind": "series",
  "scene": "斜塔立在山上，是苏州城外最好认的一处。",
  "shot": "在剑池边仰拍塔身，让树冠框住塔尖。"
 },
 {
  "id": "am-b020001285",
  "name": "苏州博物馆",
  "city": "苏州市",
  "adcode": "320508",
  "district": "姑苏区",
  "address": "东北街204号",
  "poiId": "B020001285",
  "location": [
   120.627856,
   31.322948
  ],
  "title": "都挺好",
  "year": 2019,
  "kind": "series",
  "scene": "白墙灰瓦的几何体，是这座城最新的一层皮。",
  "shot": "在水池边拍建筑的倒影，让片石假山留在画面右侧。"
 },
 {
  "id": "am-b0l2csgndx",
  "name": "洱海",
  "city": "大理白族自治州",
  "adcode": "532901",
  "district": "大理市",
  "address": "大理市",
  "poiId": "B0L2CSGNDX",
  "location": [
   100.266116,
   25.643582
  ],
  "title": "心花路放",
  "year": 2014,
  "kind": "film",
  "scene": "沿湖的公路和一片蓝，是耿浩一路向西的终点。",
  "shot": "在环海路上停车朝湖拍，用公路的弧线做引导线。"
 },
 {
  "id": "am-b0fffzh0rq",
  "name": "大理古城",
  "city": "大理白族自治州",
  "adcode": "532901",
  "district": "大理市",
  "address": "护国路172号",
  "poiId": "B0FFFZH0RQ",
  "location": [
   100.164,
   25.694836
  ],
  "title": "心花路放",
  "year": 2014,
  "kind": "film",
  "scene": "城门和石板路，是这趟旅程真正开始的地方。",
  "shot": "在南城门下朝街里拍，让城楼压住画面上沿。"
 },
 {
  "id": "am-b0368005z0",
  "name": "大理苍山世界地质公园",
  "city": "大理白族自治州",
  "adcode": "532901",
  "district": "大理市",
  "address": "Z013附近",
  "poiId": "B0368005Z0",
  "location": [
   100.119072,
   25.657252
  ],
  "title": "心花路放",
  "year": 2014,
  "kind": "film",
  "scene": "十九峰横在湖西，是这条路的背景板。",
  "shot": "在洱海边朝西拍山脊，用长焦把云压在山头上。"
 },
 {
  "id": "am-b001d0wp6v",
  "name": "西安城墙",
  "city": "西安市",
  "adcode": "610103",
  "district": "碑林区",
  "address": "顺城巷27号",
  "poiId": "B001D0WP6V",
  "location": [
   108.946504,
   34.251891
  ],
  "title": "长安十二时辰",
  "year": 2019,
  "kind": "series",
  "scene": "城墙一圈把长安城围住，是这部戏最重要的空间。",
  "shot": "在城墙上朝城门拍，让人走在墙道的中间。"
 },
 {
  "id": "am-bv10070161",
  "name": "兵马俑",
  "city": "西安市",
  "adcode": "610115",
  "district": "临潼区",
  "address": "(停运)914路;(停运)临潼826路;临潼502路;大雁塔-兵马俑;机场大巴兵马俑线;游5路(306路)",
  "poiId": "BV10070161",
  "location": [
   109.288642,
   34.390233
  ],
  "title": "神话",
  "year": 2005,
  "kind": "film",
  "scene": "一号坑的军阵，是这部片子最震撼的一镜。",
  "shot": "站在坑边的高处拍全景，用广角把整排陶俑收进来。"
 },
 {
  "id": "am-b0fff9vq3w",
  "name": "华清池",
  "city": "西安市",
  "adcode": "610115",
  "district": "临潼区",
  "address": "骊山街道华清路38号",
  "poiId": "B0FFF9VQ3W",
  "location": [
   109.212025,
   34.363241
  ],
  "title": "西安事变",
  "year": 1981,
  "kind": "film",
  "scene": "骊山脚下的温泉宫，是那场兵变发生的地方。",
  "shot": "在九龙湖边拍对岸的殿宇和背后的山。"
 },
 {
  "id": "am-b001d0zyyd",
  "name": "大明宫国家遗址公园",
  "city": "西安市",
  "adcode": "610102",
  "district": "新城区",
  "address": "自强东路585号",
  "poiId": "B001D0ZYYD",
  "location": [
   108.96353,
   34.292586
  ],
  "title": "大明宫",
  "year": 2009,
  "kind": "series",
  "scene": "含元殿的台基还在，是唐朝最气派的一处。",
  "shot": "在丹凤门遗址前拍台基全景，让人做比例尺。"
 },
 {
  "id": "am-b001d140j1",
  "name": "回民街",
  "city": "西安市",
  "adcode": "610104",
  "district": "莲湖区",
  "address": "西仓南巷4号",
  "poiId": "B001D140J1",
  "location": [
   108.936378,
   34.264587
  ],
  "title": "长安十二时辰",
  "year": 2019,
  "kind": "series",
  "scene": "市井的烟火气，是这部戏里长安的另一面。",
  "shot": "在街口朝里拍，让两侧的幌子和蒸汽一起进画。"
 },
 {
  "id": "am-b001d026d8",
  "name": "小雁塔",
  "city": "西安市",
  "adcode": "610103",
  "district": "碑林区",
  "address": "友谊西路74号",
  "poiId": "B001D026D8",
  "location": [
   108.942011,
   34.239195
  ],
  "title": "长安十二时辰",
  "year": 2019,
  "kind": "series",
  "scene": "塔身在荐福寺里，比大雁塔安静得多。",
  "shot": "在寺内庭院拍塔身，用古树做前景。"
 },
 {
  "id": "am-b001c7we5s",
  "name": "成都大熊猫繁育研究基地",
  "city": "成都市",
  "adcode": "510108",
  "district": "成华区",
  "address": "熊猫大道1375号",
  "poiId": "B001C7WE5S",
  "location": [
   104.138176,
   30.740573
  ],
  "title": "我们诞生在中国",
  "year": 2016,
  "kind": "film",
  "scene": "竹林里的幼崽，是这部自然电影的主角。",
  "shot": "用长焦在远处拍，别打扰。"
 },
 {
  "id": "am-b001c7x8qa",
  "name": "人民公园",
  "city": "成都市",
  "adcode": "510105",
  "district": "青羊区",
  "address": "小南街8号(人民公园地铁站B口步行250米)",
  "poiId": "B001C7X8QA",
  "location": [
   104.057641,
   30.65699
  ],
  "title": "前任3：再见前任",
  "year": 2017,
  "kind": "film",
  "scene": "鹤鸣茶社的竹椅和盖碗，是成都最日常的一幕。",
  "shot": "在茶座间拍一排竹椅，让热气从碗口升起来。"
 },
 {
  "id": "am-b001c7ycm4",
  "name": "宽窄巷子",
  "city": "成都市",
  "adcode": "510105",
  "district": "青羊区",
  "address": "少城街道金河路口宽窄巷子",
  "poiId": "B001C7YCM4",
  "location": [
   104.053307,
   30.663869
  ],
  "title": "前任3：再见前任",
  "year": 2017,
  "kind": "film",
  "scene": "青砖的院墙和门头，是成都老城最完整的一段。",
  "shot": "在窄巷子里顺着墙拍，让人被两侧高墙夹住。"
 },
 {
  "id": "am-b01c30klk4",
  "name": "中央大街",
  "city": "哈尔滨市",
  "adcode": "230102",
  "district": "道里区",
  "address": "道里区",
  "poiId": "B01C30KLK4",
  "location": [
   126.618958,
   45.773941
  ],
  "title": "夜幕下的哈尔滨",
  "year": 2007,
  "kind": "series",
  "scene": "面包石铺的这条街，是这部戏最主要的舞台。",
  "shot": "顺着街拍两侧的巴洛克立面，让石头路面的纹理占下三分之一。"
 },
 {
  "id": "am-b0hrd7yk0n",
  "name": "松花江",
  "city": "哈尔滨市",
  "adcode": "230111",
  "district": "呼兰区",
  "address": "呼兰区",
  "poiId": "B0HRD7YK0N",
  "location": [
   126.93219,
   46.037055
  ],
  "title": "白日焰火",
  "year": 2014,
  "kind": "film",
  "scene": "冰封的江面和白茫茫的岸，是这部片子最冷的一段。",
  "shot": "站在冰面上朝对岸拍，让人缩成一个黑点。"
 },
 {
  "id": "am-b0mu5dsy9x",
  "name": "老道外",
  "city": "哈尔滨市",
  "adcode": "230104",
  "district": "道外区",
  "address": "景阳街197号",
  "poiId": "B0MU5DSY9X",
  "location": [
   126.640427,
   45.782044
  ],
  "title": "白日焰火",
  "year": 2014,
  "kind": "film",
  "scene": "中华巴洛克的老楼和雪，是片子里最破败的一片街区。",
  "shot": "在街口拍一圈围合的老楼，让雪落在屋檐上。"
 },
 {
  "id": "am-b01c319atc",
  "name": "哈尔滨大剧院",
  "city": "哈尔滨市",
  "adcode": "230109",
  "district": "松北区",
  "address": "大剧院街1号",
  "poiId": "B01C319ATC",
  "location": [
   126.585574,
   45.809312
  ],
  "title": "白日焰火",
  "year": 2014,
  "kind": "film",
  "scene": "江边的白色曲面建筑，是片中少有的新东西。",
  "shot": "在湿地一侧拍整座建筑的曲线，用长焦压平层次。"
 },
 {
  "id": "am-b001809f61",
  "name": "沈阳故宫博物院",
  "city": "沈阳市",
  "adcode": "210103",
  "district": "沈河区",
  "address": "沈阳路171号",
  "poiId": "B001809F61",
  "location": [
   123.455677,
   41.798387
  ],
  "title": "努尔哈赤",
  "year": 1986,
  "kind": "series",
  "scene": "比北京那座小一号的宫城，是清初的样子。",
  "shot": "在大政殿前拍八角重檐，让广场留出空。"
 },
 {
  "id": "am-b001816kuk",
  "name": "铁西区",
  "city": "沈阳市",
  "adcode": "210106",
  "district": "铁西区",
  "address": "铁西区",
  "poiId": "B001816KUK",
  "location": [
   123.334781,
   41.821721
  ],
  "title": "钢的琴",
  "year": 2011,
  "kind": "film",
  "scene": "老工业区的烟囱和厂房，是这部片子绕不开的背景。",
  "shot": "站在厂区空地上拍一排烟囱，让人站在最前面。"
 },
 {
  "id": "am-bv10049410",
  "name": "中街",
  "city": "沈阳市",
  "adcode": "210103",
  "district": "沈河区",
  "address": "(在建)6号线;1号线",
  "poiId": "BV10049410",
  "location": [
   123.461001,
   41.801344
  ],
  "title": "钢的琴",
  "year": 2011,
  "kind": "film",
  "scene": "老商业街的招牌和人流，是片子里少有的热闹。",
  "shot": "在街口朝里拍，让两侧的楼招一层层叠上去。"
 },
 {
  "id": "am-b019b0an7o",
  "name": "星海广场",
  "city": "大连市",
  "adcode": "210204",
  "district": "沙河口区",
  "address": "中山路572号",
  "poiId": "B019B0AN7O",
  "location": [
   121.587922,
   38.882006
  ],
  "title": "夏洛特烦恼",
  "year": 2015,
  "kind": "film",
  "scene": "面朝大海的巨大广场，是片子里最开阔的一处。",
  "shot": "在广场中央朝海拍，用广角把人拍小。"
 },
 {
  "id": "am-b019b0147c",
  "name": "中山广场",
  "city": "大连市",
  "adcode": "210202",
  "district": "中山区",
  "address": "中山路552号(中山广场地铁站D口步行60米)",
  "poiId": "B019B0147C",
  "location": [
   121.643827,
   38.921549
  ],
  "title": "夏洛特烦恼",
  "year": 2015,
  "kind": "film",
  "scene": "一圈老银行围成的圆形广场，是大连最气派的中心。",
  "shot": "站在广场中心环拍一圈建筑立面。"
 },
 {
  "id": "am-bv10820766",
  "name": "东港",
  "city": "大连市",
  "adcode": "210202",
  "district": "中山区",
  "address": "2号线",
  "poiId": "BV10820766",
  "location": [
   121.689681,
   38.920149
  ],
  "title": "夏洛特烦恼",
  "year": 2015,
  "kind": "film",
  "scene": "海边的木栈道和游艇码头，是片中的城市新面貌。",
  "shot": "沿着栈道朝海拍，让栏杆的线条引向远处。"
 },
 {
  "id": "am-b021307rua",
  "name": "大明湖",
  "city": "济南市",
  "adcode": "370102",
  "district": "历下区",
  "address": "大明湖路271号",
  "poiId": "B021307RUA",
  "location": [
   117.016718,
   36.672584
  ],
  "title": "大明湖畔的夏雨荷",
  "year": 1998,
  "kind": "series",
  "scene": "湖面和历下亭，是这句台词真正长在的地方。",
  "shot": "在湖畔拍历下亭，用荷叶当前景。"
 },
 {
  "id": "am-b021305shc",
  "name": "趵突泉",
  "city": "济南市",
  "adcode": "370102",
  "district": "历下区",
  "address": "趵突泉南路1号",
  "poiId": "B021305SHC",
  "location": [
   117.015873,
   36.661073
  ],
  "title": "老残游记",
  "year": 1985,
  "kind": "film",
  "scene": "三股水从池底冒出来，是济南最有名的一处泉。",
  "shot": "在泉池边俯拍水面，把石碑和亭子一起收进来。"
 },
 {
  "id": "am-b021301c10",
  "name": "芙蓉街",
  "city": "济南市",
  "adcode": "370102",
  "district": "历下区",
  "address": "泉城路芙蓉街43号",
  "poiId": "B021301C10",
  "location": [
   117.023781,
   36.666999
  ],
  "title": "大宅门",
  "year": 2001,
  "kind": "series",
  "scene": "石板路和泉水人家，是老济南的市井。",
  "shot": "顺着窄街拍两侧的店招和流水。"
 },
 {
  "id": "am-b01730jjsq",
  "name": "嵩山",
  "city": "郑州市",
  "adcode": "410185",
  "district": "登封市",
  "address": "登封市",
  "poiId": "B01730JJSQ",
  "location": [
   113.004052,
   34.519664
  ],
  "title": "少林寺",
  "year": 1982,
  "kind": "film",
  "scene": "山脊上的栈道和峭壁，是片中的练功外景。",
  "shot": "在栈道上朝谷底拍，让崖壁占满一侧。"
 },
 {
  "id": "am-b017b00x4d",
  "name": "龙门石窟",
  "city": "洛阳市",
  "adcode": "410311",
  "district": "洛龙区",
  "address": "龙门中街13号",
  "poiId": "B017B00X4D",
  "location": [
   112.477482,
   34.558727
  ],
  "title": "少林寺",
  "year": 1982,
  "kind": "film",
  "scene": "伊水两岸的佛龛，是这条线路上的另一处。",
  "shot": "在伊河东岸拍西山石窟全景，等侧光。"
 },
 {
  "id": "am-b017b00lmc",
  "name": "白马寺",
  "city": "洛阳市",
  "adcode": "410304",
  "district": "瀍河回族区",
  "address": "白马寺镇洛白路6号",
  "poiId": "B017B00LMC",
  "location": [
   112.605311,
   34.721828
  ],
  "title": "狄仁杰之通天帝国",
  "year": 2010,
  "kind": "film",
  "scene": "中国第一座佛寺，是这部片子里的古都底色。",
  "shot": "在山门前拍齐云塔，用长焦压缩。"
 },
 {
  "id": "am-b017a00oox",
  "name": "清明上河园",
  "city": "开封市",
  "adcode": "410202",
  "district": "龙亭区",
  "address": "大兴街道",
  "poiId": "B017A00OOX",
  "location": [
   114.340685,
   34.809044
  ],
  "title": "大宋宫词",
  "year": 2021,
  "kind": "series",
  "scene": "照着画卷复建的宋城，是这类戏的常用外景。",
  "shot": "在虹桥上朝河面拍，让两岸的店铺一起进画。"
 },
 {
  "id": "am-b017a007a3",
  "name": "开封府",
  "city": "开封市",
  "adcode": "410204",
  "district": "鼓楼区",
  "address": "州桥街道延庆街7号",
  "poiId": "B017A007A3",
  "location": [
   114.3465,
   34.789726
  ],
  "title": "包青天",
  "year": 1993,
  "kind": "series",
  "scene": "府衙的正堂和仪门，是这部戏断案的地方。",
  "shot": "在正堂前拍匾额，用广角把两侧的楹联收进来。"
 },
 {
  "id": "am-b016200mkk",
  "name": "平遥古城",
  "city": "晋中市",
  "adcode": "140728",
  "district": "平遥县",
  "address": "古城街道",
  "poiId": "B016200MKK",
  "location": [
   112.183509,
   37.204136
  ],
  "title": "大红灯笼高高挂",
  "year": 1991,
  "kind": "film",
  "scene": "高墙围起来的院子，红灯笼一盏盏挂上去。",
  "shot": "在院子的天井里向上拍，让四面屋顶框住一小块天。"
 },
 {
  "id": "am-b02430humw",
  "name": "横店影视城",
  "city": "金华市",
  "adcode": "330783",
  "district": "东阳市",
  "address": "长征路26号",
  "poiId": "B02430HUMW",
  "location": [
   120.315738,
   29.132961
  ],
  "title": "英雄",
  "year": 2002,
  "kind": "film",
  "scene": "秦王宫的九十九级台阶，是这部片子最气派的一镜。",
  "shot": "在台阶底部仰拍大殿，让人走在正中。"
 },
 {
  "id": "am-bv10734433",
  "name": "秦王宫",
  "city": "金华市",
  "adcode": "330783",
  "district": "东阳市",
  "address": "(停运)横店A线;(停运)横店B线;东阳K220路;东阳K777路A线;横店12路",
  "poiId": "BV10734433",
  "location": [
   120.315024,
   29.131336
  ],
  "title": "无极",
  "year": 2005,
  "kind": "film",
  "scene": "黑压压的宫门和广场，是这部片子的主场景。",
  "shot": "在宫门前用广角拍整个立面，人站在门槛外。"
 },
 {
  "id": "am-b030507svw",
  "name": "漓江",
  "city": "桂林市",
  "adcode": "450323",
  "district": "灵川县",
  "address": "磨盘山",
  "poiId": "B030507SVW",
  "location": [
   110.431685,
   25.147445
  ],
  "title": "刘三姐",
  "year": 1960,
  "kind": "film",
  "scene": "竹筏在江上走，山一座座立在水边。",
  "shot": "在竹筏上朝前拍，让两侧的峰林夹住江面。"
 },
 {
  "id": "am-b030506w0w",
  "name": "象鼻山",
  "city": "桂林市",
  "adcode": "450304",
  "district": "象山区",
  "address": "民主路1号",
  "poiId": "B030506W0W",
  "location": [
   110.296573,
   25.267579
  ],
  "title": "刘三姐",
  "year": 1960,
  "kind": "film",
  "scene": "山伸进江里像一只象鼻，是桂林最好认的一处。",
  "shot": "在江对岸拍整座山和水里的倒影。"
 },
 {
  "id": "am-b0iahc7kwh",
  "name": "阳朔西街",
  "city": "桂林市",
  "adcode": "450321",
  "district": "阳朔县",
  "address": "西街117号",
  "poiId": "B0IAHC7KWH",
  "location": [
   110.493986,
   24.773869
  ],
  "title": "刘三姐",
  "year": 1960,
  "kind": "film",
  "scene": "青石板的老街，是漓江边最有烟火气的一段。",
  "shot": "顺着街拍两侧的骑楼，让人流在画面中间穿过。"
 },
 {
  "id": "am-b03050v0pb",
  "name": "遇龙河",
  "city": "桂林市",
  "adcode": "450321",
  "district": "阳朔县",
  "address": "090乡道",
  "poiId": "B03050V0PB",
  "location": [
   110.433115,
   24.77753
  ],
  "title": "刘三姐",
  "year": 1960,
  "kind": "film",
  "scene": "比漓江更静的一段水路，竹筏一条接一条。",
  "shot": "在桥上俯拍河面和竹筏，等船队排成一条线。"
 },
 {
  "id": "am-b036705y72",
  "name": "石林",
  "city": "昆明市",
  "adcode": "530126",
  "district": "石林彝族自治县",
  "address": "石林街道",
  "poiId": "B036705Y72",
  "location": [
   103.325701,
   24.812964
  ],
  "title": "阿诗玛",
  "year": 1964,
  "kind": "film",
  "scene": "石头一根根立在地上，是这部片子最出名的一景。",
  "shot": "在石林里顺着缝隙拍，让人被石柱夹住。"
 },
 {
  "id": "am-by0001pb3h",
  "name": "翠湖",
  "city": "昆明市",
  "adcode": "530102",
  "district": "五华区",
  "address": "五华区",
  "poiId": "BY0001PB3H",
  "location": [
   102.703909,
   25.048866
  ],
  "title": "云南虫谷",
  "year": 2021,
  "kind": "series",
  "scene": "城里的这片水面和红嘴鸥，是昆明冬天的样子。",
  "shot": "在湖边长椅上拍鸥群起飞的一瞬。"
 },
 {
  "id": "am-b036709hkw",
  "name": "云南大学",
  "city": "昆明市",
  "adcode": "530114",
  "district": "呈贡区",
  "address": "大学城东外环南路",
  "poiId": "B036709HKW",
  "location": [
   102.850335,
   24.826929
  ],
  "title": "云南虫谷",
  "year": 2021,
  "kind": "series",
  "scene": "会泽院的石阶和银杏，是这座城最有书卷气的一角。",
  "shot": "在会泽院前的台阶上往上拍。"
 },
 {
  "id": "am-b0378008pr",
  "name": "丽江古城",
  "city": "丽江市",
  "adcode": "530702",
  "district": "古城区",
  "address": "民主路与福慧路交叉口东南",
  "poiId": "B0378008PR",
  "location": [
   100.235517,
   26.870507
  ],
  "title": "千里走单骑",
  "year": 2005,
  "kind": "film",
  "scene": "石板路和流水穿城而过，是片子里父子相处的地方。",
  "shot": "在四方街的巷口朝里拍，让屋檐一层层错开。"
 },
 {
  "id": "am-b03780hqxm",
  "name": "玉龙雪山",
  "city": "丽江市",
  "adcode": "530721",
  "district": "玉龙纳西族自治县",
  "address": "玉龙纳西族自治县",
  "poiId": "B03780HQXM",
  "location": [
   100.179253,
   27.096143
  ],
  "title": "千里走单骑",
  "year": 2005,
  "kind": "film",
  "scene": "雪线以上的白，是片中最干净的一组空镜。",
  "shot": "在甘海子草原朝雪山拍，用长焦把山体压满。"
 },
 {
  "id": "am-b03780huin",
  "name": "束河古镇",
  "city": "丽江市",
  "adcode": "530702",
  "district": "古城区",
  "address": "束河镇",
  "poiId": "B03780HUIN",
  "location": [
   100.205679,
   26.9196
  ],
  "title": "千里走单骑",
  "year": 2005,
  "kind": "film",
  "scene": "比大研更安静的村子，溪水从每家门口过。",
  "shot": "在青龙桥边拍水渠和石阶。"
 },
 {
  "id": "am-b037b01f68",
  "name": "布达拉宫",
  "city": "拉萨市",
  "adcode": "540102",
  "district": "城关区",
  "address": "北京中路35号",
  "poiId": "B037B01F68",
  "location": [
   91.118463,
   29.654471
  ],
  "title": "红河谷",
  "year": 1997,
  "kind": "film",
  "scene": "红山上的宫堡，是这部片子最后仰望的地方。",
  "shot": "在药王山观景台拍正面全景，清晨侧光最好。"
 },
 {
  "id": "am-b037b00f2d",
  "name": "大昭寺",
  "city": "拉萨市",
  "adcode": "540102",
  "district": "城关区",
  "address": "八廓西街2号",
  "poiId": "B037B00F2D",
  "location": [
   91.132802,
   29.650209
  ],
  "title": "红河谷",
  "year": 1997,
  "kind": "film",
  "scene": "金顶和转经的人流，是这座城的心脏。",
  "shot": "在广场上拍金顶，让桑烟从画面一侧升起。"
 },
 {
  "id": "am-b0fff5qrt7",
  "name": "西藏自治区拉萨市八廓街步行街",
  "city": "拉萨市",
  "adcode": "540102",
  "district": "城关区",
  "address": "宇拓路大昭寺",
  "poiId": "B0FFF5QRT7",
  "location": [
   91.133541,
   29.64999
  ],
  "title": "红河谷",
  "year": 1997,
  "kind": "film",
  "scene": "围着大昭寺转的一圈街，是片子里反复出现的路。",
  "shot": "顺着转经的方向拍人流，用长焦压缩。"
 },
 {
  "id": "am-b03a900102",
  "name": "莫高窟",
  "city": "酒泉市",
  "adcode": "620982",
  "district": "敦煌市",
  "address": "314省道太阳温泉酒店13.6公里处",
  "poiId": "B03A900102",
  "location": [
   94.809374,
   40.042511
  ],
  "title": "敦煌",
  "year": 1988,
  "kind": "film",
  "scene": "崖壁上的洞窟一层层排开，是这部片子全部的故事。",
  "shot": "在九层楼前仰拍，让人站在台阶下。"
 },
 {
  "id": "am-b03a9000zn",
  "name": "鸣沙山月牙泉",
  "city": "酒泉市",
  "adcode": "620982",
  "district": "敦煌市",
  "address": "鸣山南路1950-8号",
  "poiId": "B03A9000ZN",
  "location": [
   94.680396,
   40.088833
  ],
  "title": "敦煌",
  "year": 1988,
  "kind": "film",
  "scene": "沙山围着一汪水，是沙漠里最不真实的一处。",
  "shot": "爬上沙脊俯拍月牙泉全景，等日落前半小时。"
 },
 {
  "id": "am-b0ffku5b7d",
  "name": "敦煌雅丹国家地质公园管理处",
  "city": "酒泉市",
  "adcode": "620982",
  "district": "敦煌市",
  "address": "国营敦煌农场鸣山路7号粮食局三楼",
  "poiId": "B0FFKU5B7D",
  "location": [
   94.662287,
   40.140156
  ],
  "title": "敦煌",
  "year": 1988,
  "kind": "film",
  "scene": "风把土台削成一条条船，是片子里的荒漠段。",
  "shot": "在观景台上拍整片土丘，用长焦压出层次。"
 },
 {
  "id": "am-b03a30wy2w",
  "name": "中山桥",
  "city": "兰州市",
  "adcode": "620102",
  "district": "城关区",
  "address": "南滨河路与中山路交叉口",
  "poiId": "B03A30WY2W",
  "location": [
   103.816868,
   36.06514
  ],
  "title": "天下无贼",
  "year": 2004,
  "kind": "film",
  "scene": "黄河上的第一座铁桥，是这座城最好认的地标。",
  "shot": "在黄河北岸拍桥身全景，让白塔山做背景。"
 },
 {
  "id": "am-bv10504515",
  "name": "黄河母亲",
  "city": "兰州市",
  "adcode": "620103",
  "district": "七里河区",
  "address": "(停运)铛铛车旅游专线;142路;25路",
  "poiId": "BV10504515",
  "location": [
   103.799216,
   36.065603
  ],
  "title": "天下无贼",
  "year": 2004,
  "kind": "film",
  "scene": "河边的这尊石像，是兰州人约见面的地方。",
  "shot": "在河堤上拍雕像和背后的河面。"
 },
 {
  "id": "am-b03cb06n7f",
  "name": "塔尔寺",
  "city": "西宁市",
  "adcode": "630106",
  "district": "湟中区",
  "address": "居板古巷26号",
  "poiId": "B03CB06N7F",
  "location": [
   101.567788,
   36.487524
  ],
  "title": "静静的嘛呢石",
  "year": 2005,
  "kind": "film",
  "scene": "酥油花和转经筒，是这部片子里的信仰底色。",
  "shot": "在八宝如意塔前拍一排白塔，用广角把纵深感做足。"
 },
 {
  "id": "am-b03df05v5i",
  "name": "新疆国际大巴扎",
  "city": "乌鲁木齐市",
  "adcode": "650102",
  "district": "天山区",
  "address": "解放南路518号",
  "poiId": "B03DF05V5I",
  "location": [
   87.617977,
   43.780006
  ],
  "title": "无人区",
  "year": 2013,
  "kind": "film",
  "scene": "黄墙和市场，是这部片子进入西北后的一段。",
  "shot": "在广场上拍宣礼塔，让黄墙占住画面一半。"
 },
 {
  "id": "am-b0ffi7r0ra",
  "name": "大召无量寺大召寺明清一条街",
  "city": "呼和浩特市",
  "adcode": "150104",
  "district": "玉泉区",
  "address": "大召寺西",
  "poiId": "B0FFI7R0RA",
  "location": [
   111.654043,
   40.799166
  ],
  "title": "蒙古精神",
  "year": 1991,
  "kind": "film",
  "scene": "银佛和召庙，是这座城最老的一处。",
  "shot": "在寺前广场拍门楼和经幡。"
 },
 {
  "id": "am-b0ffi6v5z6",
  "name": "长春电影制片厂",
  "city": "长春市",
  "adcode": "220104",
  "district": "朝阳区",
  "address": "红旗街1118号",
  "poiId": "B0FFI6V5Z6",
  "location": [
   125.292319,
   43.86364
  ],
  "title": "末代皇帝",
  "year": 1987,
  "kind": "film",
  "scene": "新中国电影的摇篮，也是这部片子的合作方之一。",
  "shot": "在厂区大门拍门楼，让旧砖墙保留原样。"
 },
 {
  "id": "am-bv11201452",
  "name": "伪满皇宫",
  "city": "长春市",
  "adcode": "220103",
  "district": "宽城区",
  "address": "3号线;4号线",
  "poiId": "BV11201452",
  "location": [
   125.352451,
   43.906613
  ],
  "title": "末代皇帝",
  "year": 1987,
  "kind": "film",
  "scene": "溥仪在东北住的那座院子，是片子的后半段。",
  "shot": "在缉熙楼前拍庭院，让两侧的廊道夹住视线。"
 },
 {
  "id": "am-b0j6moqbtg",
  "name": "小公园",
  "city": "汕头市",
  "adcode": "440511",
  "district": "金平区",
  "address": "小公园街道延寿一横街14号(近国平路)",
  "poiId": "B0J6MOQBTG",
  "location": [
   116.671519,
   23.353395
  ],
  "title": "爸，我一定行的",
  "year": 2018,
  "kind": "film",
  "scene": "一圈骑楼围成的放射状街区，是汕头老城的中心。",
  "shot": "站在亭子中央环拍骑楼立面，用广角。"
 },
 {
  "id": "am-b030000e1k",
  "name": "广济桥",
  "city": "潮州市",
  "adcode": "445102",
  "district": "湘桥区",
  "address": "环城东路(广济门城楼对面)",
  "poiId": "B030000E1K",
  "location": [
   116.652732,
   23.662858
  ],
  "title": "潮州人家",
  "year": 2019,
  "kind": "series",
  "scene": "桥中间由船连起来，是这座城最奇特的一处。",
  "shot": "在江边拍整座桥，等中间的浮桥合上。"
 },
 {
  "id": "am-b02f50768w",
  "name": "祖庙",
  "city": "佛山市",
  "adcode": "440604",
  "district": "禅城区",
  "address": "祖庙路21号",
  "poiId": "B02F50768W",
  "location": [
   113.11351,
   23.028945
  ],
  "title": "黄飞鸿",
  "year": 1991,
  "kind": "film",
  "scene": "陶塑屋脊和醒狮，是这部片子里的武馆。",
  "shot": "在庙前广场拍屋顶的人物陶塑，用长焦。"
 },
 {
  "id": "am-b02f507kks",
  "name": "佛山岭南天地",
  "city": "佛山市",
  "adcode": "440604",
  "district": "禅城区",
  "address": "祖庙大街2号",
  "poiId": "B02F507KKS",
  "location": [
   113.116275,
   23.029927
  ],
  "title": "叶问",
  "year": 2008,
  "kind": "film",
  "scene": "镬耳屋和青砖巷，是民国佛山的街市。",
  "shot": "在巷子里拍山墙的弧线，让人从画面一侧走过。"
 },
 {
  "id": "am-b0fflp5aqu",
  "name": "情侣路",
  "city": "珠海市",
  "adcode": "440402",
  "district": "香洲区",
  "address": "情侣中路",
  "poiId": "B0FFLP5AQU",
  "location": [
   113.581813,
   22.272443
  ],
  "title": "不二神探",
  "year": 2013,
  "kind": "film",
  "scene": "沿着海岸线的一条长路，是这座城最舒展的地方。",
  "shot": "在海边拍长路和对面的岛，等傍晚。"
 },
 {
  "id": "am-bv11578079",
  "name": "骑楼老街",
  "city": "海口市",
  "adcode": "460106",
  "district": "龙华区",
  "address": "(停运)机场巴士4号线",
  "poiId": "BV11578079",
  "location": [
   110.344128,
   20.044753
  ],
  "title": "海南鸡饭",
  "year": 2006,
  "kind": "film",
  "scene": "南洋风格的骑楼连成一片，是海口最老的一张脸。",
  "shot": "在骑楼下拍纵深，让柱廊一列列收进去。"
 },
 {
  "id": "am-b0ffhosuoj",
  "name": "亚龙湾",
  "city": "三亚市",
  "adcode": "460203",
  "district": "吉阳区",
  "address": "吉阳区",
  "poiId": "B0FFHOSUOJ",
  "location": [
   109.628539,
   18.245713
  ],
  "title": "非诚勿扰2",
  "year": 2010,
  "kind": "film",
  "scene": "热带的海和沙滩，是片子里试婚那段的外景。",
  "shot": "在沙滩上拍海平线，把椰子树放在画面一侧。"
 },
 {
  "id": "am-b0ffkffgd7",
  "name": "天涯海角",
  "city": "三亚市",
  "adcode": "460203",
  "district": "吉阳区",
  "address": "河东区街道街道月河社区川北巷迎宾路73号天鹿雅苑小区",
  "poiId": "B0FFKFFGD7",
  "location": [
   109.500832,
   18.267634
  ],
  "title": "非诚勿扰2",
  "year": 2010,
  "kind": "film",
  "scene": "海边那两块刻字的巨石，是这部戏里最南的一处。",
  "shot": "在沙滩上拍石头和海，用广角把天留多一点。"
 },
 {
  "id": "am-bv09399497",
  "name": "银滩",
  "city": "北海市",
  "adcode": "450503",
  "district": "银海区",
  "address": "四川路旅游集散中心至金海湾红树林旅游专线",
  "poiId": "BV09399497",
  "location": [
   109.156255,
   21.406338
  ],
  "title": "海上传奇",
  "year": 2010,
  "kind": "film",
  "scene": "白色的细沙一直铺到海里，是这部片子里南方的岸。",
  "shot": "低机位贴着沙面拍，让人只露脚和影子。"
 },
 {
  "id": "am-b030b0mm8f",
  "name": "涠洲岛",
  "city": "北海市",
  "adcode": "450502",
  "district": "海城区",
  "address": "涠洲镇",
  "poiId": "B030B0MM8F",
  "location": [
   109.116359,
   21.041932
  ],
  "title": "海上传奇",
  "year": 2010,
  "kind": "film",
  "scene": "火山岩的海岸和教堂，是片子里的离岛。",
  "shot": "在鳄鱼山的栈道上拍海蚀崖。"
 },
 {
  "id": "am-b0hdxz8wkg",
  "name": "庐山",
  "city": "九江市",
  "adcode": "360483",
  "district": "庐山市",
  "address": "庐山市",
  "poiId": "B0HDXZ8WKG",
  "location": [
   115.992044,
   29.549505
  ],
  "title": "庐山恋",
  "year": 1980,
  "kind": "film",
  "scene": "云雾里的山道和别墅，是这部片子里最浪漫的一段。",
  "shot": "在含鄱口等云散，拍山谷和远处的水面。"
 },
 {
  "id": "am-b0hr6a7a4w",
  "name": "牯岭镇人民政府",
  "city": "九江市",
  "adcode": "360483",
  "district": "庐山市",
  "address": "庐山风景区橄榄山路2号",
  "poiId": "B0HR6A7A4W",
  "location": [
   115.980646,
   29.570914
  ],
  "title": "庐山恋",
  "year": 1980,
  "kind": "film",
  "scene": "山上的小镇和一栋栋别墅，是片中人物的住处。",
  "shot": "在街心公园拍红顶别墅群，用长焦压。"
 },
 {
  "id": "am-b0fff66ty2",
  "name": "婺源",
  "city": "上饶市",
  "adcode": "361130",
  "district": "婺源县",
  "address": "文公北路8号",
  "poiId": "B0FFF66TY2",
  "location": [
   117.856782,
   29.271897
  ],
  "title": "我不是潘金莲",
  "year": 2016,
  "kind": "film",
  "scene": "白墙黑瓦的村子散在油菜花里，是片中最有名的一景。",
  "shot": "在半山腰的观景台拍整个村落，等晨雾。"
 },
 {
  "id": "am-b0fffapgr4",
  "name": "乌镇",
  "city": "嘉兴市",
  "adcode": "330483",
  "district": "桐乡市",
  "address": "石佛南路18号",
  "poiId": "B0FFFAPGR4",
  "location": [
   120.486216,
   30.749024
  ],
  "title": "似水年华",
  "year": 2003,
  "kind": "series",
  "scene": "水阁和石桥，是这部戏全部的故事发生地。",
  "shot": "在桥上拍河街并行，让乌篷船从桥洞出来。"
 },
 {
  "id": "am-b0fffdrxsn",
  "name": "西塘",
  "city": "嘉兴市",
  "adcode": "330421",
  "district": "嘉善县",
  "address": "嘉善县",
  "poiId": "B0FFFDRXSN",
  "location": [
   120.892624,
   30.944639
  ],
  "title": "碟中谍3",
  "year": 2006,
  "kind": "film",
  "scene": "廊棚沿河铺开，是这部片子在中国的那一段。",
  "shot": "在廊棚里顺着河拍，让柱子和水面各占一半。"
 },
 {
  "id": "am-b023f02pg3",
  "name": "鲁迅故里",
  "city": "绍兴市",
  "adcode": "330602",
  "district": "越城区",
  "address": "塔山街道鲁迅中路241号",
  "poiId": "B023F02PG3",
  "location": [
   120.584419,
   29.993263
  ],
  "title": "祝福",
  "year": 1956,
  "kind": "film",
  "scene": "三味书屋和百草园，是祥林嫂走过的那个绍兴。",
  "shot": "在石板路上拍白墙和台门，让人从门里出来。"
 },
 {
  "id": "am-bv11084433",
  "name": "沈园",
  "city": "绍兴市",
  "adcode": "330602",
  "district": "越城区",
  "address": "52路",
  "poiId": "BV11084433",
  "location": [
   120.590202,
   29.99168
  ],
  "title": "陆游与唐琬",
  "year": 1989,
  "kind": "series",
  "scene": "题着《钗头凤》的那面墙，是这座园子的全部。",
  "shot": "在断壁前拍题词，用竹影做前景。"
 },
 {
  "id": "am-bv10909000",
  "name": "东湖",
  "city": "绍兴市",
  "adcode": "330604",
  "district": "上虞区",
  "address": "969路",
  "poiId": "BV10909000",
  "location": [
   120.86751,
   30.086237
  ],
  "title": "阿Q正传",
  "year": 1981,
  "kind": "film",
  "scene": "石宕凿出的峭壁和洞，是水乡里最奇的一处。",
  "shot": "坐乌篷船进洞，朝洞口的光拍。"
 },
 {
  "id": "am-b0ffhosw3u",
  "name": "瘦西湖",
  "city": "扬州市",
  "adcode": "321003",
  "district": "邗江区",
  "address": "邗江区",
  "poiId": "B0FFHOSW3U",
  "location": [
   119.418211,
   32.416669
  ],
  "title": "扬州八怪",
  "year": 1999,
  "kind": "series",
  "scene": "五亭桥和白塔，是这座城最标准的一张照片。",
  "shot": "在钓鱼台拍五亭桥，用框景。"
 },
 {
  "id": "am-b0202007r2",
  "name": "个园",
  "city": "扬州市",
  "adcode": "321002",
  "district": "广陵区",
  "address": "盐阜东路10号",
  "poiId": "B0202007R2",
  "location": [
   119.443696,
   32.399141
  ],
  "title": "扬州八怪",
  "year": 1999,
  "kind": "series",
  "scene": "四季假山堆在院子里，是盐商的排场。",
  "shot": "在假山的洞口朝外拍，把竹子和墙一起收进来。"
 },
 {
  "id": "am-b0hd2zcb74",
  "name": "鼋头渚",
  "city": "无锡市",
  "adcode": "320211",
  "district": "滨湖区",
  "address": "滨湖区",
  "poiId": "B0HD2ZCB74",
  "location": [
   120.227995,
   31.517799
  ],
  "title": "水浒传",
  "year": 1998,
  "kind": "series",
  "scene": "伸进太湖的一块半岛，是这部戏里水泊的外景。",
  "shot": "在长春桥上拍湖面，让帆影留在远处。"
 },
 {
  "id": "am-b01fe00hct",
  "name": "水浒城",
  "city": "无锡市",
  "adcode": "320211",
  "district": "滨湖区",
  "address": "山水西路108号",
  "poiId": "B01FE00HCT",
  "location": [
   120.236414,
   31.484075
  ],
  "title": "水浒传",
  "year": 1998,
  "kind": "series",
  "scene": "为这部戏搭起来的城，紫石街和梁山码头都在。",
  "shot": "在紫石街上顺着屋檐拍，让幌子排成一线。"
 },
 {
  "id": "am-b023e05bne",
  "name": "天一阁博物院",
  "city": "宁波市",
  "adcode": "330203",
  "district": "海曙区",
  "address": "天一街10号(西门口地铁站D口步行430米)",
  "poiId": "B023E05BNE",
  "location": [
   121.539591,
   29.871055
  ],
  "title": "藏书楼",
  "year": 2015,
  "kind": "series",
  "scene": "中国最老的藏书楼，院子里有水池和假山。",
  "shot": "在池边拍楼阁和倒影，用竹子做前景。"
 },
 {
  "id": "am-b024f0veq4",
  "name": "三坊七巷",
  "city": "福州市",
  "adcode": "350102",
  "district": "鼓楼区",
  "address": "南后街139号",
  "poiId": "B024F0VEQ4",
  "location": [
   119.296623,
   26.081958
  ],
  "title": "失孤",
  "year": 2015,
  "kind": "film",
  "scene": "白墙黛瓦的坊巷，是福州老城的骨架。",
  "shot": "在巷子里拍马鞍墙的曲线，让人走在中轴。"
 },
 {
  "id": "am-b0253016ec",
  "name": "泉州大开元寺",
  "city": "泉州市",
  "adcode": "350502",
  "district": "鲤城区",
  "address": "西街176号",
  "poiId": "B0253016EC",
  "location": [
   118.585519,
   24.914168
  ],
  "title": "失孤",
  "year": 2015,
  "kind": "film",
  "scene": "东西塔立在城里，是泉州最好认的一对。",
  "shot": "在寺内的榕树下拍双塔，用树冠框住。"
 },
 {
  "id": "am-bz8cqd00m2",
  "name": "西街",
  "city": "泉州市",
  "adcode": "350502",
  "district": "鲤城区",
  "address": "鲤城区",
  "poiId": "BZ8CQD00M2",
  "location": [
   118.580172,
   24.917934
  ],
  "title": "失孤",
  "year": 2015,
  "kind": "film",
  "scene": "红砖骑楼和香火，是这座城最日常的一条街。",
  "shot": "在街口朝塔拍，让街景和塔同框。"
 },
 {
  "id": "am-b0254034of",
  "name": "云水谣古镇怀远楼",
  "city": "漳州市",
  "adcode": "350627",
  "district": "南靖县",
  "address": "坎下村上南43号怀远楼旁20米",
  "poiId": "B0254034OF",
  "location": [
   117.094473,
   24.67228
  ],
  "title": "云水谣",
  "year": 2006,
  "kind": "film",
  "scene": "溪边的老榕树和土楼，是这部片子名字的来历。",
  "shot": "在溪中的石墩上拍榕树和老屋，用广角。"
 },
 {
  "id": "am-b02550ouj8",
  "name": "永定土楼民俗文化村玉成楼",
  "city": "龙岩市",
  "adcode": "350803",
  "district": "永定区",
  "address": "福建土楼永定景区·福建土楼王子景区内(东侧)",
  "poiId": "B02550OUJ8",
  "location": [
   116.97999,
   24.658958
  ],
  "title": "大鱼海棠",
  "year": 2016,
  "kind": "film",
  "scene": "圆形的土楼一圈圈围起来，是这部动画的原型。",
  "shot": "在楼内天井抬头拍整圈屋檐。"
 },
 {
  "id": "am-b031e0035b",
  "name": "景德镇古窑民俗博览区",
  "city": "景德镇市",
  "adcode": "360202",
  "district": "昌江区",
  "address": "瓷都大道古窑路1号",
  "poiId": "B031E0035B",
  "location": [
   117.184813,
   29.28343
  ],
  "title": "景德镇",
  "year": 2019,
  "kind": "series",
  "scene": "老窑和作坊，是这座城几百年不变的样子。",
  "shot": "在窑房内拍柴窑的拱顶，用侧光。"
 },
 {
  "id": "am-b0ffh6p9l9",
  "name": "金山寺",
  "city": "镇江市",
  "adcode": "321111",
  "district": "润州区",
  "address": "金山路62号金山公园内",
  "poiId": "B0FFH6P9L9",
  "location": [
   119.415147,
   32.215473
  ],
  "title": "白蛇传",
  "year": 1980,
  "kind": "film",
  "scene": "水漫金山的那座寺，就立在江边的小山上。",
  "shot": "在慈寿塔下拍寺宇和江水，让塔压住画面。"
 },
 {
  "id": "am-bv10145333",
  "name": "天宁寺",
  "city": "常州市",
  "adcode": "320402",
  "district": "天宁区",
  "address": "11路;220路;23路;53路;62路;62路区间线;78路;8路;903路;B12路;B2路",
  "poiId": "BV10145333",
  "location": [
   119.968238,
   31.772807
  ],
  "title": "常州词派",
  "year": 2018,
  "kind": "series",
  "scene": "高塔立在城里，是这座城最显眼的一处。",
  "shot": "在广场上仰拍塔身，用广角把十三层收进来。"
 },
 {
  "id": "am-b0fffedf56",
  "name": "云龙湖",
  "city": "徐州市",
  "adcode": "320311",
  "district": "泉山区",
  "address": "泉山区",
  "poiId": "B0FFFEDF56",
  "location": [
   117.143363,
   34.241093
  ],
  "title": "淮海战役",
  "year": 1991,
  "kind": "film",
  "scene": "山和湖挨在一起，是这座城最开阔的一面。",
  "shot": "在湖东路拍湖面和远处的山。"
 },
 {
  "id": "am-b0fff4xx51",
  "name": "蓬莱阁",
  "city": "烟台市",
  "adcode": "370614",
  "district": "蓬莱区",
  "address": "北关路1号",
  "poiId": "B0FFF4XX51",
  "location": [
   120.752923,
   37.824795
  ],
  "title": "八仙过海",
  "year": 1985,
  "kind": "series",
  "scene": "海边的阁楼和城墙，是传说里过海的地方。",
  "shot": "在阁上朝海拍，等海雾起来。"
 },
 {
  "id": "am-b0fff6bko3",
  "name": "刘公岛",
  "city": "威海市",
  "adcode": "371002",
  "district": "环翠区",
  "address": "海滨北路101-2号",
  "poiId": "B0FFF6BKO3",
  "location": [
   122.190069,
   37.504524
  ],
  "title": "甲午风云",
  "year": 1962,
  "kind": "film",
  "scene": "海上的这座岛，是那场海战最后的地方。",
  "shot": "在渡船上朝岛拍，把炮台留在画面右侧。"
 },
 {
  "id": "am-b02c6025ot",
  "name": "古隆中",
  "city": "襄阳市",
  "adcode": "420602",
  "district": "襄城区",
  "address": "303省道隆中路461-1号",
  "poiId": "B02C6025OT",
  "location": [
   112.035372,
   32.012011
  ],
  "title": "三国演义",
  "year": 1994,
  "kind": "series",
  "scene": "山间的草庐，是诸葛亮出山前住的地方。",
  "shot": "在草庐前拍石阶和竹林。"
 },
 {
  "id": "am-b0ffg2wwcj",
  "name": "三峡大坝",
  "city": "宜昌市",
  "adcode": "420506",
  "district": "夷陵区",
  "address": "神女路10号",
  "poiId": "B0FFG2WWCJ",
  "location": [
   111.037958,
   30.828051
  ],
  "title": "三峡好人",
  "year": 2006,
  "kind": "film",
  "scene": "江水被坝拦住，是这部片子的时代背景。",
  "shot": "在坛子岭俯瞰大坝全景，用广角。"
 },
 {
  "id": "am-b02da01lqv",
  "name": "岳阳楼",
  "city": "岳阳市",
  "adcode": "430602",
  "district": "岳阳楼区",
  "address": "洞庭北路60号",
  "poiId": "B02DA01LQV",
  "location": [
   113.093623,
   29.377902
  ],
  "title": "岳阳楼记",
  "year": 2016,
  "kind": "series",
  "scene": "三层飞檐压在洞庭湖边，是这座城最高的地方。",
  "shot": "在楼下仰拍，或在对岸拍楼与湖。"
 },
 {
  "id": "am-bv10276777",
  "name": "郁孤台",
  "city": "赣州市",
  "adcode": "360702",
  "district": "章贡区",
  "address": "26路;26路(标准钟夜市街开街期间);520路;9路;9路(标准钟夜市街开街期间);K3路",
  "poiId": "BV10276777",
  "location": [
   114.93865,
   25.863924
  ],
  "title": "辛弃疾",
  "year": 2007,
  "kind": "series",
  "scene": "城北的这台子，是词里「郁孤台下清江水」的地方。",
  "shot": "在台上朝江拍，让人站在栏杆边。"
 },
 {
  "id": "am-b0ffgij2cz",
  "name": "丹霞山",
  "city": "韶关市",
  "adcode": "440224",
  "district": "仁化县",
  "address": "仁化县",
  "poiId": "B0FFGIJ2CZ",
  "location": [
   113.744514,
   25.024326
  ],
  "title": "碧血剑",
  "year": 2000,
  "kind": "series",
  "scene": "红色的石峰一根根立起来，是片中的山景。",
  "shot": "在观景台拍阳元石和长老峰，用长焦。"
 },
 {
  "id": "am-b02f60oa08",
  "name": "七星岩风景名胜区",
  "city": "肇庆市",
  "adcode": "441202",
  "district": "端州区",
  "address": "七星路1号",
  "poiId": "B02F60OA08",
  "location": [
   112.472091,
   23.074182
  ],
  "title": "包公",
  "year": 1999,
  "kind": "series",
  "scene": "湖里的七座岩峰，是包拯在端州时的地方。",
  "shot": "在湖堤上拍岩峰和倒影。"
 },
 {
  "id": "am-b0fffgmht1",
  "name": "巽寮湾",
  "city": "惠州市",
  "adcode": "441323",
  "district": "惠东县",
  "address": "金海湾大道73号",
  "poiId": "B0FFFGMHT1",
  "location": [
   114.750731,
   22.677064
  ],
  "title": "美人鱼",
  "year": 2016,
  "kind": "film",
  "scene": "细沙和浅海，是这部片子里的那片湾。",
  "shot": "在沙滩上拍海和远处的岛，等傍晚。"
 },
 {
  "id": "am-bv10258790",
  "name": "孙中山故居",
  "city": "中山市",
  "adcode": "442000",
  "district": "中山市",
  "address": "082路;K28路;Y01路红色旅游专线;中山218路",
  "poiId": "BV10258790",
  "location": [
   113.52794,
   22.440843
  ],
  "title": "孙中山",
  "year": 1986,
  "kind": "film",
  "scene": "翠亨村的这栋红楼，是他出生的地方。",
  "shot": "在门前拍楼身正面，让榕树占一侧。"
 },
 {
  "id": "am-b031701ygl",
  "name": "滕王阁",
  "city": "南昌市",
  "adcode": "360102",
  "district": "东湖区",
  "address": "滕王阁街道仿古街58号",
  "poiId": "B031701YGL",
  "location": [
   115.881197,
   28.681332
  ],
  "title": "滕王阁序",
  "year": 2015,
  "kind": "series",
  "scene": "赣江边的这座阁，是「落霞与孤鹜齐飞」的地方。",
  "shot": "在阁上朝江拍，等傍晚的霞。"
 },
 {
  "id": "am-b02270i1av",
  "name": "包公园",
  "city": "合肥市",
  "adcode": "340111",
  "district": "包河区",
  "address": "芜湖路72号",
  "poiId": "B02270I1AV",
  "location": [
   117.294805,
   31.856782
  ],
  "title": "包青天",
  "year": 1993,
  "kind": "series",
  "scene": "包公祠和清风阁，是这部戏的精神地标。",
  "shot": "在浮庄的桥上拍祠宇和湖面。"
 },
 {
  "id": "am-b0m1xz54za",
  "name": "郑州二七纪念塔",
  "city": "郑州市",
  "adcode": "410103",
  "district": "二七区",
  "address": "西大街21号",
  "poiId": "B0M1XZ54ZA",
  "location": [
   113.666521,
   34.752283
  ],
  "title": "二七大罢工",
  "year": 1985,
  "kind": "film",
  "scene": "双塔立在广场中央，是这座城最老的记号。",
  "shot": "在广场上仰拍双塔，用广角。"
 },
 {
  "id": "am-b001b0izy1",
  "name": "武汉大学",
  "city": "武汉市",
  "adcode": "420106",
  "district": "武昌区",
  "address": "珞珈山街道八一路299号",
  "poiId": "B001B0IZY1",
  "location": [
   114.364514,
   30.536243
  ],
  "title": "万箭穿心",
  "year": 2012,
  "kind": "film",
  "scene": "樱顶和老斋舍，是这座城最有书卷气的一处。",
  "shot": "在老斋舍的台阶上往上拍，让樱花的枝伸进画面上沿。"
 },
 {
  "id": "am-b0fffyf0gp",
  "name": "千岛湖",
  "city": "杭州市",
  "adcode": "330127",
  "district": "淳安县",
  "address": "千岛湖镇",
  "poiId": "B0FFFYF0GP",
  "location": [
   119.055172,
   29.545082
  ],
  "title": "非诚勿扰",
  "year": 2008,
  "kind": "film",
  "scene": "湖里散着一千多个岛，是片中杭州之外的一段。",
  "shot": "在观景台上拍群岛，用长焦压缩层次。"
 }
];

/* 城市归一化：高德给的是「重庆市」「香港特别行政区」，直辖市的市一级还叫「上海城区」
   「重庆郊县」，用户手填的可能只有「重庆」。后缀剥到不再变、或只剩两个字为止 ——
   只剥一层的话，「上海城区」会变成「上海城」，整座城一处取景地都匹配不上。

   自治州要单独处理：剥掉「自治州」还剩「大理白族」「凉山彝族」，只剥一个「族」字又会
   剩「大理白」。所以族名按真实清单整段剥，不能靠正则的 `.{1,4}族` —— 它贪婪，会把
   「大理白族」整个吃掉变成空串。 */
const ETHNIC = ['维吾尔', '柯尔克孜', '乌孜别克', '鄂温克', '鄂伦春', '达斡尔', '塔吉克', '塔塔尔', '哈萨克', '傈僳', '哈尼', '景颇', '纳西', '拉祜', '布朗', '布依', '朝鲜', '土家', '仫佬', '仡佬', '锡伯', '阿昌', '普米', '德昂', '保安', '裕固', '独龙', '赫哲', '门巴', '珞巴', '基诺', '毛南', '撒拉', '东乡', '蒙古', '俄罗斯', '苗', '彝', '壮', '侗', '瑶', '白', '傣', '黎', '佤', '畲', '高山', '水', '羌', '怒', '京', '回', '藏', '满', '土'];
const ETHNIC_SUFFIX = new RegExp('(?:' + ETHNIC.join('|') + ')族$');
const CITY_SUFFIX = /(特别行政区|自治区|自治州|自治县|市辖区|城区|郊县|地区|盟|市|区|县)$/;

export function filmCityKey(value) {
  let key = String(value || '').trim();
  for (let i = 0; i < 4 && key.length > 2; i += 1) {
    const next = key.replace(CITY_SUFFIX, '').replace(ETHNIC_SUFFIX, '');
    if (next === key) break;
    key = next;
  }
  return key;
}

/* 没收录的城市不画点 —— 宁可没有，也不要在别人的城市里乱指。
   这里只列「有取景地」的城，不是「允许去的城」。 */
export const FILM_CITIES = [...new Set(FILM_LOCATIONS.map(item => filmCityKey(item.city)))];
