import test from 'node:test';
import assert from 'node:assert/strict';
import {foodBudgetEvidence,readFoodBudget} from '../lib/agent/food-budget.js';

test('区别单人餐费硬上限和参考价，其他币种和多种预算不硬换算',()=>{
 assert.deepEqual(readFoodBudget('附近吃饭，人均别超过80元'),{amount:80,kind:'limit'});
 assert.deepEqual(readFoodBudget('找一家粤菜馆，人均100元'),{amount:100,kind:'reference'});
 for(const text of ['吃饭，两人总预算100元','午饭人均100至200元','吃饭人均80美元','去景点门票人均100，顺便吃饭','午饭人均80、晚饭人均150']){
  assert.equal(readFoodBudget(text),null,text);
 }
});

test('只标记已知餐饮人均，保留未知候选与原始顺序',()=>{
 const rows=[['贵',130],['未知',null],['符合',99],['高于',200],['空',0]].map(([id,costPerPerson])=>({typeLabel:'餐饮服务',id,costPerPerson}));
 rows.push({source:'sample',id:'演示',category:'dinner',costPerPerson:10},{id:'公园',typeLabel:'风景名胜',costPerPerson:20});
 const budget=readFoodBudget('吃饭每人100元以内');
 const {foodBudget}=foodBudgetEvidence(rows,budget);
 assert.deepEqual(foodBudget.atOrBelow,['符合']);assert.deepEqual(foodBudget.above,['贵','高于']);assert.deepEqual(foodBudget.unpriced,['未知','空']);
 assert.deepEqual(foodBudgetEvidence(rows,null),{});
});

test('口语里的人民币单人餐费同样进入高德候选对照，区间和双人合计不作人均',()=>{
 assert.deepEqual(readFoodBudget('吃饭人均别超过一百五十元'),{amount:150,kind:'limit'});
 assert.equal(readFoodBudget('两个人吃饭总共两百'),null);
 assert.equal(readFoodBudget('晚饭人均一百到两百'),null);
});
