/* WGS84 ↔ GCJ-02。
   手机/浏览器的 GPS 报的是 WGS84，高德（以及我们库里每个 location）是 GCJ-02。
   两者在国内差 400～600 米，这个数比「到达 50 米」的阈值大一个数量级 ——
   不转的话，站在取景地正上方也判不出「到了」。
   公式是公开的确定性变换（不是随机偏移），反解迭代几次到米级。 */

const A = 6378245.0;
const EE = 0.00669342162296594323;

function tfLat(x, y) {
  let r = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  r += (20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0 / 3.0;
  r += (20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin(y / 3.0 * Math.PI)) * 2.0 / 3.0;
  r += (160.0 * Math.sin(y / 12.0 * Math.PI) + 320 * Math.sin(y * Math.PI / 30.0)) * 2.0 / 3.0;
  return r;
}

function tfLng(x, y) {
  let r = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  r += (20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0 / 3.0;
  r += (20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin(x / 3.0 * Math.PI)) * 2.0 / 3.0;
  r += (150.0 * Math.sin(x / 12.0 * Math.PI) + 300.0 * Math.sin(x / 30.0 * Math.PI)) * 2.0 / 3.0;
  return r;
}

/* 港澳台不加密。国标那套「境外判断」用的是一个大矩形，会把这几个地方一起圈进
   中国大陆 —— 照着转就是把香港的点往北推 500 多米。所以这里显式排掉。
   框按「有人去的地方」画，不是按行政边界：香港市区到上水/元朗在内，深圳河对岸的
   罗湖、福田在外。边界那三公里宽的乡野会当大陆处理 —— 那里没有取景地，
   不值得为了它把框放大到把深圳一起吞进来。
   每条是 [纬度下限, 纬度上限, 经度下限, 经度上限]。 */
const NO_SHIFT = [
  [22.13, 22.52, 113.80, 114.45], // 香港：市区到上水/元朗在内，深圳河对岸的罗湖福田在外
  [22.10, 22.21, 113.53, 113.60], // 澳门：关闸以南；珠海拱北 22.22 在外
  [21.70, 25.40, 119.20, 122.20], // 台湾
];

export function needsShift(lng, lat) {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return false;
  if (lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271) return false;
  return !NO_SHIFT.some(([a, b, c, d]) => lat >= a && lat <= b && lng >= c && lng <= d);
}

/* 入参出参都是 [lng, lat]（和库里 place.location 同序）。 */
export function wgsToGcj(point) {
  const lng = Number(point?.[0]), lat = Number(point?.[1]);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  if (!needsShift(lng, lat)) return [lng, lat];
  let dLat = tfLat(lng - 105.0, lat - 35.0);
  let dLng = tfLng(lng - 105.0, lat - 35.0);
  const radLat = lat / 180.0 * Math.PI;
  let magic = Math.sin(radLat);
  magic = 1 - EE * magic * magic;
  const sq = Math.sqrt(magic);
  dLat = (dLat * 180.0) / ((A * (1 - EE)) / (magic * sq) * Math.PI);
  dLng = (dLng * 180.0) / (A / sq * Math.cos(radLat) * Math.PI);
  return [lng + dLng, lat + dLat];
}

/* 反解：给一个 GCJ-02，问「手机在这里会报什么 WGS84」。
   正变换不是线性的，逐步逼近，八轮足够收敛到厘米级。 */
export function gcjToWgs(point) {
  const lng = Number(point?.[0]), lat = Number(point?.[1]);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  if (!needsShift(lng, lat)) return [lng, lat];
  let wlng = lng, wlat = lat;
  for (let i = 0; i < 8; i += 1) {
    const back = wgsToGcj([wlng, wlat]);
    wlng -= back[0] - lng;
    wlat -= back[1] - lat;
  }
  return [wlng, wlat];
}
