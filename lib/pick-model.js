export function distanceKm(a,b){const r=Math.PI/180,x=(b[1]-a[1])*r,y=(b[0]-a[0])*r,z=Math.sin(x/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin(y/2)**2;return 6371*2*Math.atan2(Math.sqrt(z),Math.sqrt(Math.max(0,1-z)));}
export function mergePlaces(candidates,chosen){return [...new Map([...candidates,...chosen].map(p=>[p.id,p])).values()];}
export function movePlace(items,from,to){if(from<0||to<0||from>=items.length||to>=items.length)return items;const next=[...items];next.splice(to,0,next.splice(from,1)[0]);return next;}
export function outsideRange(place,origin,radius){return !!place.location&&distanceKm(origin,place.location)>radius;}
/* 只认 https 会把高德 store.is.autonavi.com 那一床（只给 http）的图全挡在外面，
   http 也收，顺手升级协议（见 lib/photo-url.js）。 */
export function safePhoto(url){const t=String(url||'').trim();if(/^https:\/\//i.test(t))return t;if(/^http:\/\//i.test(t))return `https://${t.slice(7)}`;return null;}
