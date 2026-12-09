// chrome.storage.local 저장 구조 (외부 전송 없음) — 형식은 calc.js 주석 참고
// accounts: { <channel>: { <accountId>: {label, lastFetch} } }, meta: { <channel>: {lastFetch,lastError} }
const hasChrome = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
const mem = {};
async function get(k){ if(hasChrome) return (await chrome.storage.local.get(k))[k]; return mem[k]; }
async function set(k,v){ if(hasChrome) return chrome.storage.local.set({[k]:v}); mem[k]=v; }
import { pruneEmptyDefault, removeDupSpaces } from './calc.js';
const isRow=v=>v&&typeof v==='object'&&('clicks' in v||'revenue' in v||'orders' in v);
export function migrateDaily(db){ for(const d of Object.keys(db)) for(const ch of Object.keys(db[d])) if(isRow(db[d][ch])) db[d][ch]={default:db[d][ch]}; return db; }
export async function migrate(){ const db=migrateDaily((await get('daily'))||{}),agg=(await get('agg'))||{},accs=(await get('accounts'))||{};
  const c1=pruneEmptyDefault(db,agg,accs),c2=removeDupSpaces(db,agg,accs),c3=dropShopDefault(db,agg,accs),c4=dropCoupangPageRows(db,agg),c5=dropCoupangApiAcc(db,agg,accs);
  if(c1||c2||c3||c4||c5){ await set('daily',db); await set('agg',agg); await set('accounts',accs); } }
export async function getDaily(){ return migrateDaily((await get('daily')) || {}); }
export async function getAgg(){ return (await get('agg')) || {}; }
export async function getAccounts(){ return (await get('accounts')) || {}; }
// 쇼핑커넥트는 항상 스페이스/아이디별 계정 → 'default' 줄은 생기면 안 됨(빈 줄 버그). 값 상관없이 제거
export function dropShopDefault(db,agg,accs){let ch=false;const k='shopconnect';
  for(const d of Object.values(db||{}))if(d&&d[k]&&'default' in d[k]){delete d[k].default;ch=true;}
  if(agg&&agg[k]&&'default' in agg[k]){delete agg[k].default;ch=true;}if(accs&&accs[k]&&'default' in accs[k]){delete accs[k].default;ch=true;}return ch;}
// 예전 쿠팡 화면 읽기 방식이 '최근 30일 합계'(일별 실적 카드)를 하루치로 저장한 줄 제거(11/26). 지금은 일별 원값(via:'dashboard')만 저장.
export function dropCoupangPageRows(db,agg){let ch=false;const k='coupang';
  for(const d of Object.values(db||{}))if(d&&d[k])for(const [a,r] of Object.entries(d[k]))if(r&&!(r.extra&&(r.extra.via==='dashboard'||r.extra.via==='api'))){delete d[k][a];ch=true;}
  for(const o of Object.values((agg&&agg[k])||{}))for(const l of Object.keys(o||{}))if(l.startsWith('period:')){delete o[l];ch=true;}return ch;}
// 12/05: 예전 'API 키 …' 별도 계정 줄 제거(같은 쿠팡 계정이 2줄로 뜨던 문제)
export function dropCoupangApiAcc(db,agg,accs){let ch=false;const k='coupang',isA=a=>a.startsWith('api:');
  for(const d of Object.values(db||{}))if(d&&d[k])for(const a of Object.keys(d[k]))if(isA(a)){delete d[k][a];ch=true;}
  for(const o of [agg,accs])if(o&&o[k])for(const a of Object.keys(o[k]))if(isA(a)){delete o[k][a];ch=true;}return ch;}
export async function saveResult(channel, res){
  if(channel==='shopconnect'&&(!res.account||res.account.id==='default'))throw new Error('쇼핑커넥트 스페이스를 확인 못 해 저장 안 함');
  await migrate(); const db=await getDaily(), agg=await getAgg(), accs=await getAccounts();
  // 12/09: 이미 AF ID를 아는데 화면에서 ID를 못 읽은 경우(default) → 그 AF 계정으로 저장(쿠팡 2줄 재발 방지)
  let acc=res.account.id;
  if(channel==='coupang'&&acc==='default'){const af=Object.keys(accs.coupang||{}).find(a=>a.startsWith('af:'))||Object.keys(agg.coupang||{}).find(a=>a.startsWith('af:'));if(af){acc=af;res={...res,account:{id:af,label:(accs.coupang&&accs.coupang[af]&&accs.coupang[af].label)||af.slice(3)}};}}
  // 12/05: 쿠팡 파트너스 ID(AF…)를 알게 되면 예전 'ID 확인 불가'(default) 줄 기록을 그 ID로 옮김(중복 줄 방지)
  if(channel==='coupang'&&acc.startsWith('af:')){for(const dd of Object.values(db))if(dd.coupang&&dd.coupang.default){dd.coupang[acc]=dd.coupang[acc]||dd.coupang.default;delete dd.coupang.default;}
    if(agg.coupang&&agg.coupang.default){agg.coupang[acc]={...agg.coupang.default,...(agg.coupang[acc]||{})};delete agg.coupang.default;} if(accs.coupang)delete accs.coupang.default;}
  for (const r of res.rows){ if(!r || !r.date) continue;
    ((db[r.date]=db[r.date]||{})[channel]=db[r.date][channel]||{})[acc]={ clicks:r.clicks??null, orders:r.orders??null, revenue:r.revenue??null, extra:r.extra||{} };
  }
  for (const [label,v] of Object.entries(res.aggregates||{})) ((agg[channel]=agg[channel]||{})[acc]=agg[channel][acc]||{})[label]=v;
  (accs[channel]=accs[channel]||{})[acc]={label:res.account.label, lastFetch:new Date().toLocaleString('ko-KR')};
  removeDupSpaces(db,agg,accs);
  await set('daily', db); await set('agg', agg); await set('accounts', accs);
}
export async function removeAccount(channel, acc){
  const db=await getDaily(), agg=await getAgg(), accs=await getAccounts();
  for(const d of Object.values(db)) if(d[channel]) delete d[channel][acc];
  if(agg[channel]) delete agg[channel][acc]; if(accs[channel]) delete accs[channel][acc];
  await set('daily',db); await set('agg',agg); await set('accounts',accs);
}
export async function setMeta(channel, patch){ const m=(await get('meta'))||{}; m[channel]={...(m[channel]||{}),...patch}; await set('meta',m); }
export async function getMeta(){ return (await get('meta'))||{}; }
export async function getSettings(){ return (await get('settings'))||{}; }
export async function saveSettings(s){ await set('settings', s); }
