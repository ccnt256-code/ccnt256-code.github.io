// 쿠팡파트너스 Open API (공식). 조건: 파트너스 '최종 승인' 회원만 Access/Secret Key 발급 가능 → 미승인이면 사용 불가.
// 도메인 https://api-gateway.coupang.com, 인증 CEA HmacSHA256, signed-date = UTC yyMMdd'T'HHmmss'Z' (5분 유효)
// 서명 메시지 = signedDate + METHOD + path + query  ('?' 없이 이어붙임)
// 리포트: /v2/providers/affiliate_open_api/apis/openapi/v1/reports/{clicks|orders|cancels|commission}?startDate=yyyyMMdd&endDate=yyyyMMdd
//   - 기간 최대 30일(초과 시 나눠 호출), 호출 횟수 제한 있음 → 하루 몇 번만 사용
import { ConnectorError, compact, num, ensureHost, runInTab } from './base.js';
export const key='coupang', name='쿠팡파트너스', color='#F37021', needs='partners.coupang.com 로그인 탭 (API 키는 선택)';
export const source='쿠팡파트너스 홈 실적 조회(최근 30일 일별·이번 달 집계) / 키 입력 시 Open API', unit='원, 수익=화면/리포트 원값';
const HOST='https://api-gateway.coupang.com';
export const BASE='/v2/providers/affiliate_open_api/apis/openapi/v1/reports/';

export function signedDate(d=new Date()){
  const p=n=>String(n).padStart(2,'0');
  return p(d.getUTCFullYear()%100)+p(d.getUTCMonth()+1)+p(d.getUTCDate())+'T'+p(d.getUTCHours())+p(d.getUTCMinutes())+p(d.getUTCSeconds())+'Z';
}
export async function hmacHex(secret, msg){
  const enc=new TextEncoder();
  const k=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const sig=await crypto.subtle.sign('HMAC',k,enc.encode(msg));
  return [...new Uint8Array(sig)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export async function authHeader(method, path, query, accessKey, secretKey, date=new Date()){
  const dt=signedDate(date);
  const sig=await hmacHex(secretKey, dt+method+path+query);
  return 'CEA algorithm=HmacSHA256, access-key='+accessKey+', signed-date='+dt+', signature='+sig;
}
async function call(report, from, to, s){
  const path=BASE+report, query='startDate='+compact(from)+'&endDate='+compact(to);
  const r=await fetch(HOST+path+'?'+query,{headers:{Authorization:await authHeader('GET',path,query,s.coupangAccessKey,s.coupangSecretKey),'Content-Type':'application/json;charset=UTF-8'}});
  const j=await r.json().catch(()=>({}));
  if(r.status===401||r.status===403) throw new ConnectorError('AUTH','쿠팡 키 인증 실패(HTTP '+r.status+'): '/* 응답 본문·키 값은 메시지에 넣지 않음 */);
  if(!r.ok||(j.rCode&&j.rCode!=='0')) throw new ConnectorError('API','쿠팡 '+report+' 실패: HTTP '+r.status+' '+(j.rMessage||j.message||''));
  return j.data||[];
}
const toDate=v=>{const s=String(v||'');return s.length===8?s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6):s.slice(0,10);};
async function fetchApi({from,to,settings}){
  await ensureHost([HOST+'/*']);
  const [clicks,comm,orders]=await Promise.all([call('clicks',from,to,settings),call('commission',from,to,settings),call('orders',from,to,settings).catch(()=>[])]);
  const m={}; const row=d=>(m[d]=m[d]||{date:d,clicks:null,orders:null,revenue:null,extra:{amount:null,via:'api'}});
  const add=(r,k,v)=>{if(v!=null&&!Number.isNaN(v)) r[k]=(r[k]??0)+v;};
  // TODO(키 받으면 실응답으로 필드명 확인): clicks→click, commission→commission, orders→gmv/quantity 로 가정
  for(const c of clicks){const r=row(toDate(c.date));add(r,'clicks',num(c.click??c.clicks));}
  for(const c of comm){const r=row(toDate(c.date));add(r,'revenue',num(c.commission));add(r,'orders',num(c.order));} // 12/09: 주문=commission 리포트 order(건수, 실측). orders 리포트 quantity는 상품 수량이라 주문 칸에 안 씀
  for(const o of orders){const r=row(toDate(o.date));const g=num(o.gmv);if(g!=null)r.extra.amount=(r.extra.amount??0)+g;}
  return Object.values(m);
}

// ── 기본 방식: 로그인된 partners.coupang.com 탭의 홈 화면 읽기 (scripts/earnings_coupang.js 와 같은 파싱) ──
// 페이지 안에서도 실행되므로 이 함수는 외부 변수를 쓰지 않는 자기완결형이어야 함.
export function parseHome(t){
  const L=t.split('\n').map(x=>x.trim()).filter(Boolean);
  const num=s=>{const m=(s||'').replace(/[,₩원%\s]/g,'').match(/-?\d+(\.\d+)?/);return m?+m[0]:null;};
  const KEYS={'클릭':'click','구매 건수':'order','합산 금액':'amount','수익':'commission','전환율':'conversion'};
  const sec=h=>{const i=L.indexOf(h);if(i<0)return null;const o={};for(let j=i+1;j<i+14&&j<L.length-1;j++){const k=KEYS[L[j]];if(k&&!(k in o)){o[k]={raw:L[j+1],v:num(L[j+1])};j++;}}return o;};
  const u=(t.match(/최근 업데이트:\s*(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})/)||[]);
  const updated=u[1]?u[1]+'-'+u[2].padStart(2,'0')+'-'+u[3].padStart(2,'0'):null;
  return {updated,daily:sec('일별 실적'),month:sec('이번 달 집계')};
}
// 애니메이션(숫자 롤링) 대비: 5개 값이 다 있고 2회 연속 같을 때만 채택
export function stableRead(reads){
  for(let i=1;i<reads.length;i++){const a=reads[i-1],b=reads[i];
    if(b.month&&Object.keys(b.month).length===5&&JSON.stringify([a.daily,a.month])===JSON.stringify([b.daily,b.month])) return b;}
  return null;
}
// '일별 실적' 카드 근처 기간 표기 파싱(예: 2026.11.01 ~ 2026.11.25). 실측 화면엔 기간 표기가 없었음 → 그 경우 일별 카드는 저장 안 함.
export function parsePeriod(t){
  const L=t.split('\n').map(x=>x.trim()).filter(Boolean);const i=L.indexOf('일별 실적');if(i<0)return null;
  const zone=L.slice(Math.max(0,i-2),i+12).join(' ');
  const D='(\\d{4})[.\\-/]\\s*(\\d{1,2})[.\\-/]\\s*(\\d{1,2})\\.?';
  const m=zone.match(new RegExp(D+'\\s*[~\\-–]\\s*'+D));
  if(!m)return null;const f=(y,mo,d)=>y+'-'+mo.padStart(2,'0')+'-'+d.padStart(2,'0');
  return {from:f(m[1],m[2],m[3]),to:f(m[4],m[5],m[6])};
}
// 계정 식별: 화면의 파트너스 ID(AF+숫자) — 실측 텍스트엔 없었음 → 못 읽으면 'default'
export function parseAccount(t){const m=(t||'').match(/\b(AF\d{5,})\b/);return m?{id:'af:'+m[1],label:m[1]}:{id:'default',label:'쿠팡 계정(ID 확인 불가)'};}
export function toResult(p,text){
  const v=(o,k)=>o&&o[k]?o[k].v:null;
  const pack=(o,extra)=>({clicks:v(o,'click'),orders:v(o,'order'),revenue:v(o,'commission'),amount:v(o,'amount'),conversion:v(o,'conversion'),updated:p.updated,source:'page',...extra});
  const rows=[],aggregates={};
  if(p.month&&p.updated) aggregates['month:'+p.updated.slice(0,7)]=pack(p.month,{});
  const per=parsePeriod(text||'');
  if(per&&p.daily){
    if(per.from===per.to) rows.push({date:per.from,clicks:v(p.daily,'click'),orders:v(p.daily,'order'),revenue:v(p.daily,'commission'),extra:{amount:v(p.daily,'amount'),conversion:v(p.daily,'conversion'),via:'page'}});
    else aggregates['period:'+per.from+'~'+per.to]=pack(p.daily,per);
  }
  return {account:parseAccount(text),rows,aggregates};
}
// 쿠팡파트너스 홈 화면이 쓰는 내부 조회(/api/v1/dashboard)를 로그인된 탭 안에서 그대로 호출(11/26 실측).
// dailyTrend.units = 최근 30일 일별(어제까지), monthlyAggregation = 이번 달 1일~어제 합계. 값은 응답 원값 그대로.
export function fromDashboard(d){
  const rows=[],aggregates={};const n=x=>(typeof x==='number'?x:null);
  for(const u of (d.dailyTrend&&d.dailyTrend.units)||[]) rows.push({date:u.key,clicks:n(u.clickCount),orders:n(u.orderCount),revenue:n(u.commission),extra:{amount:n(u.gmv),conversion:n(u.conversion),via:'dashboard'}});
  const m=d.monthlyAggregation;
  if(m&&m.key) aggregates['month:'+m.key]={clicks:n(m.clickCount),orders:n(m.orderCount),revenue:n(m.commission),amount:n(m.gmv),conversion:n(m.conversion),updated:m.lastUpdatedDate||null,source:'dashboard'};
  return {rows,aggregates};
}
async function fetchPage(){
  await ensureHost(['https://partners.coupang.com/*']);
  const call=async()=>{if(/login/.test(location.href))return {login:true};
    try{const r=await fetch('/api/v1/dashboard',{credentials:'include'});if(r.status===401||r.status===403)return {login:true};
      if(!r.ok)return {status:r.status};const j=await r.json();let af='';try{const c=await (await fetch('/api/v1/config',{credentials:'include'})).text();af=(c.match(/\bAF\d{5,}\b/)||[''])[0];}catch(_){}return {data:j&&j.data||null,text:af+' '+document.body.innerText.slice(0,3000)};}catch(e){return {err:String(e&&e.message||e).slice(0,100)};}};
  const { result } = await runInTab('https://partners.coupang.com/*','https://partners.coupang.com',call,[]);
  if(!result) throw new ConnectorError('API','쿠팡 탭에서 결과를 받지 못했어요.');
  if(result.login) throw new ConnectorError('LOGIN','쿠팡파트너스에 로그인해 주세요.');
  if(!result.data||!result.data.monthlyAggregation) throw new ConnectorError('API','쿠팡 실적 조회 실패'+(result.status?' ('+result.status+')':''));
  return {account:parseAccount(result.text),...fromDashboard(result.data)};
}
export async function fetchData(ctx){
  const s=ctx.settings||{};
  // 12/05: API 키와 로그인 탭은 같은 쿠팡 계정 → 한 줄로 합침(계정·이번 달 집계는 탭, 일별은 API 우선)
  if(!(s.coupangAccessKey&&s.coupangSecretKey)) return fetchPage();
  let page=null,pageErr=null; try{page=await fetchPage();}catch(e){pageErr=e;}
  let api=null,apiErr=null; try{api=await fetchApi(ctx);}catch(e){apiErr=e;}
  if(!page&&!api) throw (apiErr||pageErr);
  const m={}; for(const r of (page&&page.rows)||[]) m[r.date]=r; for(const r of api||[]) m[r.date]={...(m[r.date]||{}),...Object.fromEntries(Object.entries(r).filter(([,v])=>v!=null))};
  return {account:(page&&page.account)||{id:'default',label:'쿠팡 계정(ID 확인 불가)'},rows:Object.values(m),aggregates:(page&&page.aggregates)||{}};
}
