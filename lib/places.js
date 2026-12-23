// Fictional sample venues. These are never represented as live POIs.
export const samplePlaces = [
  {id:'sample-origin',name:'示例·天河出发点',category:'origin',location:[113.3313,23.1370],address:'广州天河示例区域',hours:'00:00-23:59',costPerPerson:0},
  {id:'sample-coffee-1',name:'示例·花影咖啡',category:'coffee',location:[113.3345,23.1349],address:'广州天河示例区域',hours:'09:00-21:00',costPerPerson:45,tags:['安静','拍照']},
  {id:'sample-coffee-2',name:'示例·树下咖啡',category:'coffee',location:[113.3184,23.1432],address:'广州天河示例区域',hours:'10:00-20:00',costPerPerson:40,tags:['甜品','宠物']},
  {id:'sample-exhibition-1',name:'示例·城市小展馆',category:'exhibition',location:[113.3405,23.1265],address:'广州天河示例区域',hours:'10:00-18:00',costPerPerson:55},
  {id:'sample-exhibition-2',name:'示例·午后展厅',category:'exhibition',location:[113.3118,23.1322],address:'广州天河示例区域',hours:'11:00-19:00',costPerPerson:60},
  {id:'sample-dinner-1',name:'示例·街角小馆',category:'dinner',location:[113.3441,23.1218],address:'广州天河示例区域',hours:'17:00-22:00',costPerPerson:85},
  {id:'sample-dinner-2',name:'示例·巷里餐厅',category:'dinner',location:[113.3199,23.1289],address:'广州天河示例区域',hours:'17:30-21:30',costPerPerson:95},
  {id:'sample-walk-1',name:'示例·江畔步道',category:'walk',location:[113.3482,23.1161],address:'广州天河示例区域',hours:'00:00-23:59',costPerPerson:0,tags:['江边','拍照']},
  {id:'sample-walk-2',name:'示例·绿荫公园',category:'walk',location:[113.3143,23.1184],address:'广州天河示例区域',hours:'06:00-22:00',costPerPerson:0,tags:['公园','安静']}
];

export const categoryLabels = {coffee:'咖啡',exhibition:'展览',dinner:'晚餐',walk:'散步'};

export function haversine(a,b) {
  const r=Math.PI/180, dLat=(b[1]-a[1])*r, dLon=(b[0]-a[0])*r;
  const z=Math.sin(dLat/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin(dLon/2)**2;
  return 6371*2*Math.atan2(Math.sqrt(z),Math.sqrt(1-z));
}
