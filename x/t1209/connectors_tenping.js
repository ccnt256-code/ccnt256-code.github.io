// 텐핑(tenping.kr) 12/09. 로그인된 tenping.kr 탭에서 캐시 관리 화면(/Mypage/PointManage '일자별')이 쓰는 조회 API 호출.
// 엔드포인트(서버 playwright 네트워크 로그로 확인):
//   POST /Mypage/PointLogDaily  (form: SelectDate=0&CurrentPage&PageSize&Start_Date&End_Date&Point_State=4501,4502,4503,0&Campaign_Name=)
//     → [{Daily, StringDaily, Member_Add_Point(적립 캐시), Member_Balance_Point(무효처리 캐시)}]
//   GET /Mypage/PointManage (HTML) → '현재 보유 캐시', '인출 가능 캐시'
// 클릭·참여(전환) 수는 일자별 응답에 없음 → null(확인 불가). 로그인 안 되면 /Member/Login 으로 리다이렉트.
import { ConnectorError, num, ensureHost, runInTab } from './base.js';
export const key='tenping', name='텐핑', color='#FF5A5F', needs='tenping.kr 로그인 탭';
export const source='텐핑 캐시 관리 일자별(tenping.kr/Mypage/PointLogDaily)', unit='원, 수익=적립 캐시(Member_Add_Point) 원값, 무효처리는 extra.invalid';
export function toDate(d){
  for(const v of [d&&d.Daily,d&&d.StringDaily]){
    const s=String(v==null?'':v);let m=s.match(/\/Date\((\d+)\)\//);
    if(m){const t=new Date(Number(m[1])+9*3600e3);return t.toISOString().slice(0,10);}
    m=s.match(/(\d{4})[-./]?(\d{2})[-./]?(\d{2})/); if(m) return m[1]+'-'+m[2]+'-'+m[3];
  }
  return null;
}
export function parseDaily(arr){
  if(!Array.isArray(arr)) return null;
  const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const out=[];
  for(const d of arr){const date=toDate(d);if(!date)continue;
    out.push({date,clicks:null,orders:null,revenue:has(d,'Member_Add_Point')?num(d.Member_Add_Point):null,
      extra:{invalid:has(d,'Member_Balance_Point')?num(d.Member_Balance_Point):null,currency:'KRW'}});}
  return out;
}
const pick=(html,label)=>{const i=html.indexOf(label);if(i<0)return null;const m=html.slice(i,i+600).replace(/<[^>]+>/g,' ').match(/(-?[\d,]+)\s*원/);return m?num(m[1]):null;};
export function parseBalance(html){
  if(typeof html!=='string') return {balance:null,withdrawable:null,email:null};
  const e=(html.match(/[\w.+-]+@[\w-]+\.[\w.]+/)||[])[0]||null;
  return {balance:pick(html,'현재 보유 캐시'),withdrawable:pick(html,'인출 가능 캐시'),email:e};
}
export async function fetchData({from,to,tabId}){
  await ensureHost(['https://tenping.kr/*']);
  const { result } = await runInTab('https://tenping.kr/*','https://tenping.kr/Mypage/PointManage',
    async (from,to)=>{
      const body=new URLSearchParams({SelectDate:'0',CurrentPage:'1',PageSize:'400',Start_Date:from,End_Date:to,Point_State:'4501,4502,4503,0',Campaign_Name:''});
      const a=await fetch('/Mypage/PointLogDaily',{method:'POST',credentials:'include',headers:{'content-type':'application/x-www-form-urlencoded; charset=UTF-8','x-requested-with':'XMLHttpRequest'},body});
      const aLogin=/\/Member\/Login/i.test(a.url);
      const b=await fetch('/Mypage/PointManage',{credentials:'include'});
      return {status:a.status,login:aLogin||/\/Member\/Login/i.test(b.url),body:await a.text(),pStatus:b.status,page:await b.text()};
    },[from,to],tabId);
  if(!result) throw new ConnectorError('API','탭에서 결과를 받지 못했어요.');
  if(result.login||result.status===401||result.status===403) throw new ConnectorError('LOGIN','텐핑 로그인이 필요해요.');
  if(result.status!==200) throw new ConnectorError('API','텐핑 HTTP '+result.status);
  let arr;try{arr=JSON.parse(result.body);}catch(_){throw new ConnectorError('API','텐핑 응답이 JSON이 아니에요(로그인 확인).');}
  const rows=parseDaily(arr);if(!rows) throw new ConnectorError('API','텐핑 일자별 응답 형식이 달라요.');
  const bal=result.pStatus===200?parseBalance(result.page):{balance:null,withdrawable:null,email:null};
  const ym=to.slice(0,7);const m=rows.filter(r=>r.date.startsWith(ym));
  const sum=k=>m.some(r=>r.revenue!=null)?m.reduce((s,r)=>s+(r.revenue||0),0):null;
  const aggregates={['month:'+ym]:{revenue:m.length?sum():0,clicks:null,orders:null,invalid:m.reduce((s,r)=>s+(r.extra.invalid||0),0),
    balance:bal.balance,withdrawable:bal.withdrawable,currency:'KRW',updated:to,source:'PointLogDaily'}};
  return {account:{id:bal.email?'tenping:'+bal.email:'default',label:bal.email?'텐핑 '+bal.email:'텐핑 계정'},rows,aggregates};
}
