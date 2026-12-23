/* 地点实景与本地图片读取共用同一份图源。旧版地址先升级到 HTTPS。 */
const amapImages=new Set(['store.is.autonavi.com','aos-comment.amap.com','store.vs.amap.com','aos-cdn-image.amap.com']);
export function isAmapPhoto(value) {
  try {
    const url=new URL(value);
    return url.protocol==='https:'&&amapImages.has(url.hostname)&&!url.port&&!url.username&&!url.password;
  } catch {return false;}
}
// 某些高德图片以 application/octet-stream 返回。仅按实测的位图签名判断，拒绝网页等内容。
export function photoContentType(bytes){
 if(!bytes||bytes.length<12)return '';
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if([137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n))return 'image/png';
 if([82,73,70,70].every((n,i)=>bytes[i]===n)&&[87,69,66,80].every((n,i)=>bytes[8+i]===n))return 'image/webp';
 return '';
}
export function httpsPhoto(url) {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  if (/^http:\/\//i.test(trimmed)) return `https://${trimmed.replace(/^http:\/\//i, '')}`;
  return '';
}

// 只接收这一处 POI 已返回的候选，旧版的单张 photo 仍排在首位。
export function poiPhotoUrls({photo, photoUrls, photos} = {}) {
  const values = [photo, ...(Array.isArray(photoUrls) ? photoUrls : []), ...(Array.isArray(photos) ? photos : [])];
  const result = new Set();
  for (const item of values) {
    const url = httpsPhoto(typeof item === 'string' ? item : item?.url);
    if (!url || url.length > 500) continue;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) continue;
      result.add(parsed.href);
      if (result.size === 4) break;
    } catch { /* 跳过坏地址，保留后续的实景图。 */ }
  }
  return [...result];
}
