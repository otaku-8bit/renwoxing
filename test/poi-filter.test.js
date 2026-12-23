import test from 'node:test';
import assert from 'node:assert/strict';
import { LEISURE_TYPE, FOOD_TYPE, typeAllowed, nameBlocked, isSubSpot, dropReason } from '../lib/poi-filter.js';

/* 这一组钉的是「什么能进灵感页」。里面每一条名字都是从线上真实回包里抄下来的 ——
   光看规则写得对不对没用，得看它拿真数据跑出来的结果。 */

test('品类白名单：11 整枝 + 博物馆/展览馆/美术馆，培训机构与公司不进', () => {
  for (const code of ['110101', '110202', '110300', '110500', '110601', '140000', '140100', '140200', '140400']) {
    assert.equal(typeAllowed(code), true, `${code} 该放行`);
  }
  /* 1414 培训机构（VNG艺术中心店、常沙娜艺术中心）、170200 公司（银佧艺术空间）、
     061201 古玩字画店 —— 这三类都是真数据里混进「美术馆」那一屏的。 */
  for (const code of ['060100', '061201', '170000', '170200', '090100', '120000', '130100', '141400', '100103', '']) {
    assert.equal(typeAllowed(code), false, `${code} 该拦下`);
  }
  assert.match('110202', LEISURE_TYPE);
});

test('多段类型码：任一段命中就算这一类', () => {
  assert.equal(typeAllowed('140200|140400'), true);
  assert.equal(typeAllowed('170200|140400'), true);
  assert.equal(typeAllowed('170200|141400'), false);
});

test('吃的只认 05 的二级码，050000 那个兜底码不要', () => {
  for (const code of ['050100', '050200', '050300', '050500', '050600', '050900']) {
    assert.equal(typeAllowed(code, { food: true }), true, `${code} 该放行`);
  }
  assert.equal(typeAllowed('050000', { food: true }), false);
  assert.equal(typeAllowed('110202', { food: true }), false);
  assert.equal(typeAllowed('050500'), false, '咖啡厅不该混进「逛的去处」');
  assert.match('050100', FOOD_TYPE);
});

/* 剧场、特色商业街这两族不在 11/14 里，只在搜那个词时才放行。
   杭州真数据：080603 杭州大剧院 4.9、061000 莲荷里 4.8。
   放开全局的话，「名胜古迹」那屏会混进 KTV 和步行街。 */
test('两族额外品类只对各自的词开口子', () => {
  const poi = code => ({ name: '测试场所', typecode: code, photos: [{ url: 'x' }] });
  for (const [code, theme] of [['080603', '剧场'], ['061001', '特色商业街']]) {
    assert.equal(dropReason(poi(code), { theme }), '', `${code} 在「${theme}」这个词里该放行`);
    assert.equal(dropReason(poi(code), { theme: '名胜古迹' }), '品类不在白名单', `${code} 换个词就该拦下`);
    assert.equal(dropReason(poi(code)), '品类不在白名单', '不传词时按通用白名单');
  }
  assert.equal(typeAllowed('080603', { extra: /^0806/ }), true);
  assert.equal(typeAllowed('080603'), false);
});

test('名字：挂对品类却不是给人逛的，一律拦下', () => {
  const blocked = [
    ['咕咚艺术儿童美术馆', '儿童或培训'],
    ['森林童画美术馆(滨江校区)', '儿童或培训'],
    ['坡上艺术空间(南征艺术工作室)', '儿童或培训'],
    ['新华社美术馆有限公司', '商业机构'],
    ['中国京杭大运河博物院二期(暂停开放)', '暂停开放'],
    ['西湖茶器美术馆(筹)', '暂停开放'],
    ['灵隐寺停车场', '服务设施'],
    ['雷峰塔景区售票处', '服务设施'],
    ['艺溶绘美术馆(运河校区)', '学校或校区']
  ];
  for (const [name, why] of blocked) assert.equal(nameBlocked(name), why, name);
});

test('名字：文物和校园里的美术馆不误伤', () => {
  for (const name of [
    '中国美术学院南山校区美术馆',
    '北京市蒙藏学校旧址',
    '大韩民国临时政府杭州旧址纪念馆',
    '浙江大学西溪校区美术馆',
    '灵隐寺',
    '杭州酒家(延安路店)'
  ]) {
    assert.equal(nameBlocked(name), '', name);
  }
});

test('吃的这一栏不查学校：「大学路店」是路名，不是学校', () => {
  assert.equal(nameBlocked('文利小吃店(大学路店)', { food: true }), '');
  assert.equal(nameBlocked('天诚小吃(大学路)', { food: true }), '');
  /* 同一家店当景点看就该拦（没有这种品类，但规则本身得说清楚）。 */
  assert.equal(nameBlocked('文利小吃店(大学路店)'), '学校或校区');
});

test('子点位：前缀更长的、横线前面够长的、景区里的一块碑', () => {
  assert.equal(isSubSpot('灵隐寺-道济禅师殿', ['灵隐寺', '灵隐寺-道济禅师殿']), true);
  assert.equal(isSubSpot('杭州西湖风景名胜区-钱王祠', ['杭州西湖风景名胜区-钱王祠']), true);
  /* 三个字的景区名挂横线也算 —— 「岳王庙-岳墓栖霞」原来漏了。 */
  assert.equal(isSubSpot('岳王庙-岳墓栖霞', ['岳王庙-岳墓栖霞']), true);
  assert.equal(isSubSpot('雷峰塔景区雷峰塔', ['雷峰塔景区', '雷峰塔景区雷峰塔']), true);
  for (const plaque of ['柳浪闻莺御碑亭', '断桥残雪碑亭', '杭州西湖石碑', '南北大塘纪念碑', '楼塔镇古镇牌坊', '深澳古村牌楼']) {
    assert.equal(isSubSpot(plaque, [plaque]), true, plaque);
  }
  assert.equal(isSubSpot('灵隐寺', ['灵隐寺', '灵隐寺-道济禅师殿']), false);
  assert.equal(isSubSpot('六和塔', ['六和塔', '雷峰塔']), false);
  /* 亭 / 阁 / 楼 本身经常就是一处去处，不能按字拦。 */
  for (const place of ['望宸阁', '鼓楼', '南屏晚钟钟楼']) assert.equal(isSubSpot(place, [place]), false, place);
});

test('一处点位能不能进：品类、名字、子点位、实景图四关都得过', () => {
  const base = { id: 'a', name: '浙江美术馆', typecode: '140300', photos: [{ url: 'https://x/1.jpg' }] };
  assert.equal(dropReason(base), '');
  assert.equal(dropReason({ ...base, typecode: '060100' }), '品类不在白名单');
  assert.equal(dropReason({ ...base, name: '少儿美术馆' }), '儿童或培训');
  assert.equal(dropReason({ ...base, name: '浙江美术馆-一号厅' }), '子点位');
  assert.equal(dropReason({ ...base, photos: [] }), '没有实景图');
  assert.equal(dropReason({ ...base, name: '杭州酒家', typecode: '050100' }, { food: true }), '');
  assert.equal(dropReason(null), '空');
});
