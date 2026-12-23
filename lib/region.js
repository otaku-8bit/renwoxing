export function placeMatchesRegion(place,region){
 const province=String(region?.province?.adcode||''),city=String(region?.city?.adcode||''),district=String(region?.district?.adcode||''),adcode=String(place?.adcode||'');
 return [province,city,district,adcode].every(code=>/^\d{6}$/.test(code))&&adcode===district&&district.slice(0,2)===province.slice(0,2)&&district.startsWith(city.endsWith('0000')?city.slice(0,2):city.slice(0,4))&&(!place.pcode||String(place.pcode).slice(0,2)===province.slice(0,2));
}
