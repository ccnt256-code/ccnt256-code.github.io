// 공통 인터페이스: 각 커넥터는 { key, name, color, needs, fetch({from,to,settings}) } 를 export.
// fetch() → Promise<Array<{date:'YYYY-MM-DD', clicks, orders, revenue, extra}>>  (값을 모르면 null, 추정 금지)
export class ConnectorError extends Error { constructor(code,msg){ super(msg); this.code=code; } }
export const ymd = d => d.toISOString().slice(0,10);
export const compact = s => s.replaceAll('-','');
export const num = v => (v===undefined||v===null||v==='') ? null : Number(String(v).replace(/,/g,''));
export async function ensureHost(origins){
  if (typeof chrome==='undefined' || !chrome.permissions) return true;
  if (await chrome.permissions.contains({origins})) return true;
  const ok = await chrome.permissions.request({origins}); // 사용자 클릭(가져오기) 안에서 호출해야 함
  if(!ok) throw new ConnectorError('NO_PERMISSION','사이트 접근 권한을 허용해야 가져올 수 있어요.');
  return true;
}
// 12/06: 채널별 로그인 페이지. 네이버=nid 로그인(web_fetch 200 확인), 쿠팡=기존 scripts 에서 쓰던 login.pang, 애드센스=구글 로그인 주소 미확인 → 사이트 메인
export const LOGIN_URLS={
  adpost:'https://nid.naver.com/nidlogin.login?mode=form&url=https%3A%2F%2Fadpost.naver.com%2F',
  shopconnect:'https://nid.naver.com/nidlogin.login?mode=form&url=https%3A%2F%2Fbrandconnect.naver.com%2F',
  coupang:'https://login.coupang.com/login/login.pang?rtnUrl=https%3A%2F%2Fpartners.coupang.com%2F',
  adsense:'https://adsense.google.com/',
  tenping:'https://tenping.kr/Member/Login?ReturnUrl=/Mypage/PointManage'
};
const ORIGIN_KEY={'adpost.naver.com':'adpost','brandconnect.naver.com':'shopconnect','partners.coupang.com':'coupang','adsense.google.com':'adsense','tenping.kr':'tenping'};
export const keyOfPattern=p=>{const h=(String(p).match(/^https?:\/\/([^/]+)/)||[])[1];return ORIGIN_KEY[h]||null;};
// 탭 주소가 로그인 화면(로그인 안 돼서 튕긴 경우)인지
export const isLoginUrl=u=>/^https:\/\/(nid\.naver\.com|accounts\.google\.com|login\.coupang\.com)\//.test(u||'')||/[/#]login\b/i.test(u||'');
// 대시보드(사용자가 '가져오기'를 누른 경우)만 true. 자동(21시) 수집 땐 로그인 탭을 남기지 않음
export const keepLogin={on:false,tabs:{}};
async function keepAsLogin(tab,urlPattern){
  const k=keyOfPattern(urlPattern);const url=(k&&LOGIN_URLS[k])||null;
  try{ if(url) await chrome.tabs.update(tab.id,{url}); }catch(_){}
  if(k) keepLogin.tabs[k]=tab.id;
}
// 사용자가 열어 둔(로그인된) 탭 안에서 fetch 실행 → 사용자 세션 쿠키 그대로 사용, 서버 경유 없음
export async function runInTab(urlPattern, openUrl, func, args, tabId){
  let tab = tabId ? await chrome.tabs.get(tabId) : (await chrome.tabs.query({ url: urlPattern }))[0];
  let opened=false;
  if(!tab){ // 열린 탭이 없으면 뒤쪽에 잠깐 열고(active:false) 끝나면 닫음
    tab=await chrome.tabs.create({url:openUrl,active:false});opened=true;
    for(let i=0;i<40;i++){const t=await chrome.tabs.get(tab.id);if(t.status==='complete'&&t.url&&!t.url.startsWith('about:'))break;await new Promise(r=>setTimeout(r,500));}
  }
  let keep=false;
  const curUrl=async()=>{try{return (await chrome.tabs.get(tab.id)).url||'';}catch(_){return '';}};
  try{
    // 로그인 안 돼서 로그인 화면으로 튕긴 경우: 실행하지 않고 LOGIN (대시보드에서 누른 경우 그 탭을 로그인 페이지로 남겨 둠)
    if(isLoginUrl(await curUrl())){ if(keepLogin.on){keep=true;await keepAsLogin(tab,urlPattern);} throw new ConnectorError('LOGIN','로그인이 필요해요.'); }
    const [res] = await chrome.scripting.executeScript({ target:{tabId:tab.id}, world:'MAIN', func, args });
    const r=res && res.result;
    // 화면 응답이 '로그인 필요'(401/403·login 표시)면 같은 탭을 로그인 페이지로
    if(keepLogin.on&&opened&&r&&(r.login||r.notMember||r.status===401||r.status===403)){keep=true;await keepAsLogin(tab,urlPattern);}
    return { tab, result: r };
  }catch(e){
    if(e instanceof ConnectorError) throw e;
    if(isLoginUrl(await curUrl())){ if(keepLogin.on){keep=true;await keepAsLogin(tab,urlPattern);} throw new ConnectorError('LOGIN','로그인이 필요해요.'); }
    throw new ConnectorError('NO_TAB', openUrl+' 탭에서 실행하지 못했어요: '+String(e&&e.message||e).slice(0,80));
  }
  finally{ if(opened&&!keep){ try{await chrome.tabs.remove(tab.id);}catch(_){} } }
}
