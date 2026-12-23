import * as uiKit from '../public/navigation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {tripDate} from '../lib/trip.js';
import {calendarState,chooseDate,changeDateMode,calendarRequest} from '../lib/calendar-model.js';

test('single-date calendar starts empty and each selection replaces the previous date',()=>{
 const handlers={};const host={innerHTML:'',addEventListener:(type,fn)=>{handlers[type]=fn;},querySelector:()=>({focus(){}})};
 const src=fs.readFileSync(new URL('../public/date-calendar.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace('export function createDateCalendar','function createDateCalendar');
 const ctx=vm.createContext({...uiKit,tripDate,calendarState,chooseDate,changeDateMode,calendarRequest,structuredClone,Date,String,Number});
 vm.runInContext(src+'\nthis.create=createDateCalendar;',ctx);
 const calendar=ctx.create(host,{today:'2026-11-29',empty:true,single:true,onChange(){}});
 assert.deepEqual([...calendar.state().dates],[]);
 const click=date=>handlers.click({target:{closest:()=>({dataset:{date},disabled:false,hasAttribute:()=>false})}});
 click('2026-11-30');assert.deepEqual([...calendar.state().dates],['2026-11-30']);
 click('2026-12-03');assert.deepEqual([...calendar.state().dates],['2026-12-03']);
 calendar.clear();assert.deepEqual([...calendar.state().dates],[]);
});

test('multi-day mode keeps dates independent, limits seven, and never silently discards dates',()=>{
 const handlers={};const host={innerHTML:'',addEventListener:(type,fn)=>{handlers[type]=fn;},querySelector:()=>({focus(){}})};
 const src=fs.readFileSync(new URL('../public/date-calendar.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace('export function createDateCalendar','function createDateCalendar');
 const ctx=vm.createContext({...uiKit,tripDate,calendarState,chooseDate,changeDateMode,calendarRequest,structuredClone,Date,String,Number});
 vm.runInContext(src+'\nthis.create=createDateCalendar;',ctx);
 const calendar=ctx.create(host,{today:'2026-11-29',empty:true,single:true,onChange(){}});
 const click=date=>handlers.click({target:{closest:()=>({dataset:{date},disabled:false,hasAttribute:()=>false})}});
 click('2026-11-30');assert.equal(calendar.setMulti(true),true);click('2026-12-03');
 assert.deepEqual([...calendar.state().dates],['2026-11-30','2026-12-03']);
 assert.equal(calendar.setMulti(false),false);assert.deepEqual([...calendar.state().dates],['2026-11-30','2026-12-03']);
 for(const d of ['04','05','06','07','08','09'])click(`2026-12-${d}`);
 assert.equal(calendar.state().dates.length,7);assert.match(host.innerHTML,/最多|7/);
});
