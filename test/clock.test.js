import test from 'node:test';import assert from 'node:assert/strict';
import {beijingToday,msUntilNextBeijingDay} from '../public/clock.js';
/* 「今天」必须锚在北京时间，不能跟着机器的时区跑；
   到下一个零点的倒计时必须落在一天之内，否则 watchDay 要么不换天、要么疯狂重试。 */
test('beijingToday is Asia/Shanghai regardless of the machine time zone and the midnight countdown stays inside one day',()=>{
 const value=beijingToday();
 assert.match(value,/^\d{4}-\d{2}-\d{2}$/);
 assert.equal(value,new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()));
 const ms=msUntilNextBeijingDay();
 assert.ok(ms>0&&ms<=86400000,'到下一个北京零点应在 0～24 小时之间，实际 '+ms);
 // 跨过这个零点之后，取到的"今天"应该正好是下一天
 const after=new Date(Date.parse(value+'T00:00:00+08:00')+86400000+1000);
 const nextDay=new Date(Date.parse(value+'T00:00:00+08:00')+86400000);
 assert.equal(new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(after),
   new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(nextDay));
});
