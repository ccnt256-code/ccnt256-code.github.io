import { CONNECTORS } from './connectors/index.js';
import { LOGIN_URLS, keepLogin } from './connectors/base.js';
import * as S from './storage.js';
import { mountNaver } from './naver_ui.js';
import { filterDays, sumField, sumChannels, dayTotal, aggTotal, aggValue, accountsOf, normalizeResult, dupAccounts, foreignTotals, fmtForeign, isKrw } from './calc.js';
const $=id=>document.getElementById(id);
const isExt=typeof chrome!=='undefined'&&chrome.runtime&&chrome.runtime.id;
const MOCK=!isExt||new URLSearchParams(location.search).has('mock');
const curOf=(ch,a,M)=>aggValue(agg,ch,a,M,'currency');
const won=v=>v==null?'확인 불가':Math.round(v).toLocaleString()+'원';
const fx=o=>{const e=Object.entries(o);return e.length?e.map(([c,v])=>fmtForeign(v,c)).join(' + '):'-';};
const cnt=v=>v==null?'확인 불가':v.toLocaleString();
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const ymd=d=>d.toISOString().slice(0,10);
let tblN=3;const LV=[3,7,14,30];
const on={};CONNECTORS.forEach(c=>on[c.key]=true);
let db={},agg={},accs={},meta={},charts={},accSel='';
let dup={};
const accOf=ch=>{const d=dup[ch]||new Set();return a=>!d.has(a)&&(!accSel||accSel===ch+'|'+a);};
const visible=()=>CONNECTORS.filter(c=>on[c.key]&&(!accSel||accSel.startsWith(c.key+'|')));
const thisMonth=()=>'month:'+(($('t').value||ymd(new Date())).slice(0,7));
function mock(){const o={};const base=new Date('2026-11-25');for(let i=29;i>=0;i--){const d=new Date(base);d.setDate(d.getDate()-i);const r=n=>Math.round((Math.sin(i*1.3+n)+1.3)*n);
 o[ymd(d)]={adsense:{default:{clicks:r(9),orders:null,revenue:r(1800)}},adpost:{},shopconnect:{'space:971868340081376':{clicks:r(3),orders:null,revenue:null},'space:1021381540351232':{clicks:r(1),orders:null,revenue:null}}};}
 return {db:o,agg:{shopconnect:{'space:971868340081376':{'month:2026-11':{clicks:77,orders:4,revenue:21895,amount:437900,updated:'2026-11-25'}},'space:1021381540351232':{'month:2026-11':{clicks:0,orders:0,revenue:0,amount:0,updated:'2026-11-25'}}},
  coupang:{default:{'month:2026-11':{clicks:21,orders:1,revenue:357,amount:11890,updated:'2026-11-26'}}}},
  accs:{shopconnect:{'space:971868340081376':{label:'스페이스 971868340081376'},'space:1021381540351232':{label:'스페이스 1021381540351232'}},coupang:{default:{label:'쿠팡 계정(ID 확인 불가)'}},adsense:{default:{label:'기본 계정'}}}};}
function days(){return filterDays(db,$('f').value,$('t').value);}
function mk(id,cfg){charts[id]&&charts[id].destroy();charts[id]=new Chart($(id),cfg);}
const label=(ch,a)=>((accs[ch]||{})[a]||{}).label||a;
function draw(){
  const ds=days(),C=visible(),K=C.map(c=>c.key),M=thisMonth();
  const tot=k=>sumChannels(db,K,k,ds,accOf);
  $('kBig').textContent=won(aggTotal(agg,K,M,'revenue',accOf));$('kRev').textContent=won(tot('revenue'));$('kClk').textContent=cnt(tot('clicks'));$('kOrd').textContent=cnt(tot('orders'));
  {const kr=K.includes('adsense')?aggTotal(agg,['adsense'],M,'revenue',accOf):null;$('kUsd').textContent=(kr!=null&&kr!=='확인 불가'&&!isNaN(kr))?won(kr):fx(foreignTotals(agg,K,M,accOf));}
  $('kMon').textContent=won(aggTotal(agg,K,M,'revenue',accOf));
  $('kDays').textContent=ds.length?ds[0].slice(5)+' ~ '+ds[ds.length-1].slice(5):'기록 없음';
  mk('c1',{type:'bar',data:{labels:C.map(c=>c.name),datasets:[{label:'이번 달(월 집계)',data:C.map(c=>aggTotal(agg,[c.key],M,'revenue',accOf)),backgroundColor:C.map(c=>c.color),borderRadius:8}]},options:{plugins:{legend:{display:false}},scales:{y:{ticks:{callback:v=>v.toLocaleString()}}}}});
  mk('c2',{type:'line',data:{labels:ds.map(d=>d.slice(5)),datasets:C.map(c=>({label:c.name,data:ds.map(d=>sumField(db,c.key,'clicks',[d],accOf(c.key))),borderColor:c.color,backgroundColor:c.color,tension:.3,pointRadius:1}))},options:{plugins:{legend:{labels:{boxWidth:10,font:{size:11}}}}}});
  mk('c4',{type:'bar',data:{labels:ds.map(d=>d.slice(5)),datasets:C.map(c=>({label:c.name,data:ds.map(d=>sumField(db,c.key,'revenue',[d],accOf(c.key))),backgroundColor:c.color}))},options:{plugins:{legend:{labels:{boxWidth:10,font:{size:11}}}},scales:{x:{stacked:true},y:{stacked:true}}}});
  const shown=ds.slice().reverse().slice(0,tblN); // 11/30: 합계는 표에 보이는 날짜만 (더보기 누를 때 위 행 합과 맞게)
  const rows=shown.map(d=>{const cells=C.map(c=>{const r=sumField(db,c.key,'revenue',[d],accOf(c.key)),k=sumField(db,c.key,'clicks',[d],accOf(c.key));return '<td>'+(r==null?'-':won(r))+' <small>('+(k??'-')+')</small></td>';}).join('');return '<tr><td>'+d.slice(5)+'</td>'+cells+'<td><b>'+won(dayTotal(db,K,'revenue',d,accOf))+'</b></td></tr>';}).join('');
  $('tbl').innerHTML='<table><tr><th>날짜</th>'+C.map(c=>'<th>'+c.name.replace('네이버 ','')+'</th>').join('')+'<th>합계</th></tr>'+rows+'<tr><th>'+shown.length+'일 합계</th>'+C.map(c=>{const v=sumField(db,c.key,'revenue',shown,accOf(c.key));return '<th>'+(v==null?'-':won(v))+'</th>';}).join('')+'<th>'+won(sumChannels(db,K,'revenue',shown,accOf))+'</th></tr></table>';
  $('tblMore').innerHTML=(tblN<30&&ds.length>tblN?'<button data-more="1">더보기 ('+LV[LV.indexOf(tblN)+1]+'일)</button>':'')+(tblN>3?'<button data-more="0">접기</button>':'');
  let mr='';for(const c of C)for(const a of accountsOf(agg,db,c.key)){if((dup[c.key]||new Set()).has(a))continue;if(accSel&&accSel!==c.key+'|'+a)continue;const g=k=>aggValue(agg,c.key,a,M,k);
    mr+='<tr><td>'+esc(c.name.replace('네이버 ',''))+'</td><td>'+esc(label(c.key,a))+'</td><td>'+(g('revenue')!=null&&!isKrw(g('currency'))?esc(fmtForeign(g('revenue'),g('currency'))):won(g('revenue')))+'</td><td>'+cnt(g('clicks'))+'</td><td>'+cnt(g('orders'))+'</td><td><small>'+esc(g('updated')??'-')+'</small></td></tr>';}
  $('mtbl').innerHTML='<table><tr><th>채널</th><th>계정</th><th>수익</th><th>클릭</th><th>주문</th><th>기준일</th></tr>'+mr+'<tr><th colspan="2">합계</th><th>'+won(aggTotal(agg,K,M,'revenue',accOf))+'</th><th>'+cnt(aggTotal(agg,K,M,'clicks',accOf))+'</th><th>'+cnt(aggTotal(agg,K,M,'orders',accOf))+'</th><th></th></tr>'+(Object.keys(foreignTotals(agg,K,M,accOf)).length?'<tr><td colspan="6">외화 합계: '+esc(fx(foreignTotals(agg,K,M,accOf)))+'</td></tr>':'')+'</table>';
  const revP=k=>{const v=sumField(db,k,'revenue',ds,accOf(k));if(v!=null)return won(v);let s=0,cur=null;for(const d of ds)for(const x of Object.values((db[d]||{})[k]||{})){if(x&&x.revenue!=null&&!isKrw(x.extra&&x.extra.currency)){s+=x.revenue;cur=x.extra.currency;}}return cur?fmtForeign(s,cur):'확인 불가';};
  const revM=k=>{const v=aggTotal(agg,[k],M,'revenue',accOf);if(v!=null)return won(v);const f=foreignTotals(agg,[k],M,accOf);return Object.keys(f).length?fx(f):'확인 불가';};
  $('detail').innerHTML=CONNECTORS.map(c=>{const m=meta[c.key]||{};const n=accountsOf(agg,db,c.key).filter(a=>!(dup[c.key]||new Set()).has(a)).length;return '<div class="card sec row '+(on[c.key]?'':'off')+'" style="border-color:'+c.color+'"><b style="font-size:15px">'+c.name+' <small style="color:#667">계정 '+n+'개</small></b><span>기간 수익(일별) '+revP(c.key)+' · 이번 달(월 집계) '+revM(c.key)+' · 클릭 '+cnt(sumField(db,c.key,'clicks',ds,accOf(c.key)))+'</span><div class="st" style="color:#667">출처: '+c.source+' · 단위: '+c.unit+'</div><div class="st '+(m.lastError?'err':'okc')+'">'+(m.lastError?'⚠️ '+esc(m.lastError):(m.lastFetch?'마지막 가져오기 '+m.lastFetch:'필요: '+c.needs))+'</div></div>';}).join('');
}
{const d=document.getElementById('detailBox');if(d){d.open=localStorage.getItem('detailOpen')==='1';d.addEventListener('toggle',()=>localStorage.setItem('detailOpen',d.open?'1':'0'));}}
function fillAcc(){const o=['<option value="">전체 계정 합계</option>'];for(const c of CONNECTORS)for(const a of accountsOf(agg,db,c.key).filter(a=>!(dup[c.key]||new Set()).has(a)))o.push('<option value="'+esc(c.key+'|'+a)+'">'+esc(c.name+' · '+label(c.key,a))+'</option>');$('acc').innerHTML=o.join('');$('acc').value=accSel;}
function rng(n){const ds=Object.keys(db).sort();$('t').value=ds[ds.length-1]||ymd(new Date());const d=new Date($('t').value);d.setDate(d.getDate()-n+1);$('f').value=n>999?(ds[0]||''):ymd(d);draw();}
let cfg={};
async function load(){await S.migrate();db=await S.getDaily();agg=await S.getAgg();accs=await S.getAccounts();meta=await S.getMeta();cfg=await S.getSettings();calcDup();}
function calcDup(){dup={};for(const c of CONNECTORS)dup[c.key]=dupAccounts(accs,c.key,agg[c.key]);}
const HOSTS={coupang:['https://partners.coupang.com/*'],shopconnect:['https://brandconnect.naver.com/*'],adpost:['https://adpost.naver.com/*'],adsense:['https://adsense.google.com/*'],tenping:['https://tenping.kr/*']};
// 클릭 핸들러에서 await 전에 동기 호출해야 사용자 제스처가 유지됨
function askPerms(){const en=cfg.enabled||{};const o=new Set();for(const c of CONNECTORS){if(en[c.key]===false)continue;(HOSTS[c.key]||[]).forEach(h=>o.add(h));}
  if(cfg.coupangAccessKey&&cfg.coupangSecretKey&&en.coupang!==false)o.add('https://api-gateway.coupang.com/*');
  if(!o.size||!chrome.permissions)return Promise.resolve(true);
  try{return chrome.permissions.request({origins:[...o]});}catch(e){return Promise.resolve(false);}}
async function fetchAll(granted){
  $('msg').textContent='';if(!(await granted)){$('msg').textContent='권한 허용 필요: 팝업에서 [허용]을 눌러야 가져올 수 있어요.';return;}
  const settings=await S.getSettings();const en=settings.enabled||{};
  const to=new Date();to.setDate(to.getDate()-1);const from=new Date(to);from.setDate(from.getDate()-29);
  let feed=null;try{const F=await import('./feed.js');feed=await F.feedConfig();if(feed){let blob=null;try{$('msg').textContent='서버에서 최신 수익 조회 중… (1~2분)';const t=await F.triggerRefresh();if(t&&t.blob)blob=t.blob;$('msg').textContent='';}catch(e){$('msg').textContent='서버 즉시 갱신 실패 → 마지막 자동 갱신 값 사용 ('+e.message+')';}await F.runFeed(feed,blob);}}catch(e){await S.setMeta('shopconnect',{lastError:'서버 피드: '+e.message});}
  keepLogin.on=true;const need=[];
  try{for(const c of CONNECTORS){ if(en[c.key]===false||c.serverOnly) continue;
    if(feed&&(c.key==='shopconnect'||c.key==='adpost'))continue;
    if(await fetchOne(c,settings,from,to)==='login')need.push(c.key);
  }}finally{keepLogin.on=false;}
  await load();fillAcc();rng(30);drawConn();
  if(need.length){$('msg').textContent='로그인이 필요한 채널: '+need.map(k=>CONNECTORS.find(c=>c.key===k).name).join(', ')+' → 열린 로그인 탭에서 로그인한 뒤 연결 상태의 [다시 확인]을 눌러 주세요.';focusLogin(need[0]);}
}
// 12/06: 채널 1개 가져오기. 결과 상태를 meta.state(ok|login|error)에 저장 → 연결 상태 카드
async function fetchOne(c,settings,from,to){
  if(c.key==='shopconnect'&&settings.multiNaver){ // 11/30: 열린 탭 대신 저장된 네이버 아이디들로 가져오기(결과는 아래 네이버 계정 칸·카드에 표시)
    const {naverAccounts=[]}=await chrome.storage.local.get('naverAccounts');const ids=naverAccounts.map(a=>a.id);
    if(ids.length){await chrome.runtime.sendMessage({type:'naverFetch',ids});return 'bg';}}
  try{const r=normalizeResult(await c.fetchData({from:ymd(from),to:ymd(to),settings}));await S.saveResult(c.key,r);await S.setMeta(c.key,{lastFetch:new Date().toLocaleString('ko-KR')+' ('+r.account.label+')',lastError:null,state:'ok'});
    const t=keepLogin.tabs[c.key];if(t){delete keepLogin.tabs[c.key];try{await chrome.tabs.remove(t);}catch(_){}} return 'ok';}
  catch(e){const login=e&&e.code==='LOGIN';await S.setMeta(c.key,{lastError:e.message,state:login?'login':'error'});
    if(login&&!keepLogin.tabs[c.key]&&LOGIN_URLS[c.key]){try{keepLogin.tabs[c.key]=(await chrome.tabs.create({url:LOGIN_URLS[c.key],active:false})).id;}catch(_){}}
    return login?'login':'error';}
}
// 로그인 탭을 앞으로(팝업은 닫히지만 가져온 값은 이미 저장됨)
async function focusLogin(k){const id=keepLogin.tabs[k];try{if(id){const t=await chrome.tabs.update(id,{active:true});await chrome.windows.update(t.windowId,{focused:true});}else await chrome.tabs.create({url:LOGIN_URLS[k],active:true});}catch(_){try{await chrome.tabs.create({url:LOGIN_URLS[k],active:true});}catch(__){}}}
const LOCAL=()=>CONNECTORS.filter(c=>!c.serverOnly);
function stateOf(k){const m=meta[k]||{};if(m.state==='login'||(!m.state&&m.lastError&&/로그인/.test(m.lastError)))return 'login';if(m.state==='error'||(!m.state&&m.lastError))return 'error';if(m.state==='ok'||m.lastFetch)return 'ok';return 'none';}
function drawConn(){
  const box=$('connBox');if(!box)return;const en=cfg.enabled||{};
  const rows=LOCAL().filter(c=>en[c.key]!==false).map(c=>{const s=stateOf(c.key),m=meta[c.key]||{};
    const st=s==='ok'?'<span class="okc">✅ 연결됨</span>':s==='login'?'<span class="err">🔑 로그인 필요</span>':s==='error'?'<span class="err" title="'+esc(m.lastError||'')+'">⚠️ 오류</span>':'<span style="color:#889">아직 확인 안 함</span>';
    const why=s==='error'?'<div class="st err">'+esc(m.lastError||'')+'</div>':'';
    const btn=(s!=='ok'?'<button data-login="'+c.key+'">로그인하기</button> ':'')+'<button data-recheck="'+c.key+'">다시 확인</button>';
    return '<div class="conn"><b>'+esc(c.name)+'</b> '+st+' <span class="cb">'+btn+'</span>'+why+'</div>';}).join('');
  box.innerHTML='<b style="font-size:15px">연결 상태</b> <small style="color:#889">로그인한 뒤 [다시 확인]을 누르면 그 채널만 다시 가져와요</small>'+(rows||'<div class="st">켜진 채널이 없어요(설정에서 켜기)</div>');
}
async function recheck(k){const c=CONNECTORS.find(x=>x.key===k);if(!c)return;
  const settings=await S.getSettings();const to=new Date();to.setDate(to.getDate()-1);const from=new Date(to);from.setDate(from.getDate()-29);
  $('msg').textContent=c.name+' 확인 중…';keepLogin.on=true;let r;try{r=await fetchOne(c,settings,from,to);}finally{keepLogin.on=false;}
  await load();fillAcc();rng(30);drawConn();
  $('msg').textContent=r==='ok'?c.name+' 연결됨 ✅':r==='login'?c.name+': 아직 로그인이 안 돼 있어요. 로그인 탭에서 로그인 후 다시 확인을 눌러 주세요.':r==='bg'?c.name+': 네이버 계정별로 가져오는 중(아래 네이버 계정 칸 확인)':c.name+' 오류: '+((meta[k]||{}).lastError||'');
  if(r==='login')focusLogin(k);}
// 12/06: 처음 설치(저장된 데이터 없음)면 맨 위 시작 안내
function drawOnboard(){
  const box=$('onboard');if(!box)return;
  if(MOCK||Object.keys(db).length||Object.keys(agg).length||localStorage.getItem('onboardDone')==='1'){box.innerHTML='';return;}
  const en=cfg.enabled||{};
  box.innerHTML='<div class="card sec onboard"><b style="font-size:16px">👋 처음 오셨네요! 3단계만 하면 돼요</b>'
   +'<div class="step"><b>① 쓰는 채널 체크</b><div class="obl">'+LOCAL().map(c=>'<label><input type="checkbox" data-en="'+c.key+'" '+(en[c.key]===false?'':'checked')+'> '+esc(c.name)+'</label>').join('')+'</div></div>'
   +'<div class="step"><b>② 채널별 로그인</b> <small>이 브라우저에서 각 사이트에 로그인돼 있어야 가져올 수 있어요</small><div class="obl">'+LOCAL().filter(c=>en[c.key]!==false).map(c=>'<button data-login="'+c.key+'">'+esc(c.name)+' 로그인</button>').join(' ')+'</div>'
   +'<div class="st">쿠팡파트너스 API 키는 <b>선택</b>이에요(없어도 로그인만으로 가져와요). <a href="options.html" target="_blank">설정에서 입력</a></div></div>'
   +'<div class="step"><b>③ 가져오기</b> <button id="obFetch">가져오기</button> <button id="obClose" style="background:none;border:0;color:#889;cursor:pointer">안내 닫기</button></div></div>';
}
async function init(){
  if(MOCK){$('naverBox').innerHTML='<b style="font-size:15px">네이버 계정 (쇼핑커넥트)</b><div class="f">tjgnltjq <small style="color:#889">스페이스 971868340081376 · 완료</small> <button>가져오기</button></div><div class="f"><input type="text" placeholder="네이버 아이디" style="width:60%;padding:6px"> <button>추가 후 가져오기</button> <button>전체 가져오기</button></div>';const m=mock();db=m.db;agg=m.agg;accs=m.accs;calcDup();meta={adpost:{lastError:'애드포스트 연동은 준비 중이에요(조회 API 확인 필요).'}};$('at').textContent='미리보기(목업 데이터)';}
  else{await load();$('at').textContent='내 브라우저에 저장된 기록';mountNaver($('naverBox'));
    import('./feed.js').then(async F=>{const {lastFeed=0}=await chrome.storage.local.get('lastFeed');if(Date.now()-lastFeed>6*3600e3&&await F.feedConfig()){await F.runFeed();await load();fillAcc();draw();}}).catch(()=>{});chrome.storage.onChanged.addListener(async ch=>{if(ch.daily||ch.agg){await load();fillAcc();draw();}});}
  $('tog').innerHTML=CONNECTORS.map(c=>'<label style="border:2px solid '+c.color+'"><input type="checkbox" checked data-k="'+c.key+'">'+c.name+'</label>').join('');
  $('tog').querySelectorAll('input').forEach(i=>i.onchange=()=>{on[i.dataset.k]=i.checked;draw();});
  $('tblMore').onclick=e=>{const b=e.target.closest('button[data-more]');if(!b)return;tblN=b.dataset.more==='1'?LV[Math.min(LV.indexOf(tblN)+1,3)]:3;draw();};
  $('acc').onchange=()=>{accSel=$('acc').value;draw();};
  document.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>rng(+b.dataset.r));
  $('f').onchange=()=>{if($('t').value&&$('f').value>$('t').value)$('t').value=$('f').value;draw();try{$('t').showPicker();}catch(_){} };$('t').onchange=()=>{if($('f').value&&$('t').value<$('f').value)$('f').value=$('t').value;draw();};$('custom').onclick=()=>{$('f').focus();try{$('f').showPicker();}catch(_){}};
  $('fetchBtn').onclick=()=>MOCK?($('msg').textContent='미리보기 모드에선 가져오기를 하지 않아요.'):fetchAll(askPerms()).catch(e=>$('msg').textContent=/permission|host/i.test(e.message)?'권한 허용 필요: 설정에서 채널 권한을 허용해 주세요. ('+e.message+')':e.message);
  fillAcc();rng(30);drawConn();drawOnboard();
  // 연결 상태·시작 안내 버튼(위임). 로그인 탭은 새 탭으로(팝업 닫힘)
  document.body.addEventListener('click',async e=>{
    const L=e.target.closest('[data-login]');if(L){chrome.tabs.create({url:LOGIN_URLS[L.dataset.login]});return;}
    const R=e.target.closest('[data-recheck]');if(R){if(MOCK){$('msg').textContent='미리보기 모드에선 가져오기를 하지 않아요.';return;}
      const k=R.dataset.recheck;const H={coupang:['https://partners.coupang.com/*'],shopconnect:['https://brandconnect.naver.com/*'],adpost:['https://adpost.naver.com/*'],adsense:['https://adsense.google.com/*'],tenping:['https://tenping.kr/*']}[k];
      const g=H&&chrome.permissions?chrome.permissions.request({origins:H}).catch(()=>false):Promise.resolve(true); // 제스처 유지 위해 await 전에 호출
      if(!(await g)){$('msg').textContent='권한 허용 필요: 팝업에서 [허용]을 눌러야 가져올 수 있어요.';return;}
      recheck(k).catch(x=>$('msg').textContent=x.message);return;}
    if(e.target.id==='obFetch'){$('fetchBtn').click();return;}
    if(e.target.id==='obClose'){localStorage.setItem('onboardDone','1');drawOnboard();return;}
  });
  document.body.addEventListener('change',async e=>{const i=e.target.closest('[data-en]');if(!i)return;
    const s=await S.getSettings();s.enabled={...(s.enabled||{}),[i.dataset.en]:i.checked};await S.saveSettings(s);cfg=s;drawOnboard();drawConn();});
}
init();
