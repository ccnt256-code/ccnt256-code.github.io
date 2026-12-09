import { CONNECTORS } from './connectors/index.js';
import * as S from './storage.js';
import { mountNaver } from './naver_ui.js';
const $=id=>document.getElementById(id);
// 채널별 필요한 공식 도메인만 (사용자가 켤 때만 요청)
const HOSTS={coupang:['https://partners.coupang.com/*'],shopconnect:['https://brandconnect.naver.com/*'],adpost:['https://adpost.naver.com/*'],adsense:['https://adsense.google.com/*'],tenping:['https://tenping.kr/*']};
const mask=v=>v?'저장됨: '+'•'.repeat(8)+v.slice(-4):'(미저장)';
const s=await S.getSettings();const en=s.enabled||{};
$('en').innerHTML=CONNECTORS.map(c=>'<label class="f"><input type="checkbox" data-k="'+c.key+'" '+(en[c.key]===false?'':'checked')+'> '+c.name+' <small style="color:#889">('+c.needs+')</small></label>').join('');
$('ak').value=s.coupangAccessKey||'';$('multiNaver').checked=!!s.multiNaver;$('feedUrl').value=s.feedUrl||'';$('fkMask').textContent=mask(s.feedKey);$('skMask').textContent=mask(s.coupangSecretKey);
const doSave=async()=>{try{const e={},want=[];document.querySelectorAll('[data-k]').forEach(i=>{e[i.dataset.k]=i.checked;if(i.checked)want.push(...(HOSTS[i.dataset.k]||[]));});
  if(want.length&&chrome.permissions){try{await chrome.permissions.request({origins:want});}catch(_){}}
  const sk=$('sk').value.trim()||s.coupangSecretKey||'';
  if($('ak').value.trim()&&sk&&chrome.permissions){try{await chrome.permissions.request({origins:['https://api-gateway.coupang.com/*']});}catch(_){}}
  const fk=$('feedKey').value.trim()||s.feedKey||'';const fu=$('feedUrl').value.trim();
  if(fu&&chrome.permissions){try{await chrome.permissions.request({origins:[new URL(fu).origin+'/*']});}catch(_){}}
  Object.assign(s,{enabled:e,coupangAccessKey:$('ak').value.trim(),coupangSecretKey:sk,multiNaver:$('multiNaver').checked,feedUrl:fu,feedKey:fu?fk:''});$('feedKey').value='';$('fkMask').textContent=mask(s.feedKey);await S.saveSettings(s);
  $('sk').value='';$('skMask').textContent=mask(sk);$('ok').textContent='저장됨 ✅';const t=document.getElementById('okTop');if(t)t.textContent='저장됨 ✅';}catch(err){const m='저장 실패: '+(err&&err.message||err);$('ok').textContent=m;const t=document.getElementById('okTop');if(t)t.textContent=m;}};
$('save').onclick=doSave;{const b=document.getElementById('saveTop');if(b)b.onclick=doSave;}
$('wipe').onclick=async()=>{if(confirm('저장된 일별 기록을 모두 지울까요?')){await chrome.storage.local.remove(['daily','meta','agg','accounts']);$('ok').textContent='지움';}};

const esc=x=>String(x??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function showAccs(){const A=await S.getAccounts();const L=[];for(const c of CONNECTORS)for(const [id,v] of Object.entries(A[c.key]||{}))L.push('<div class="f">'+esc(c.name)+' · '+esc(v.label)+' <small style="color:#889">('+esc(v.lastFetch||'')+')</small> <button data-del="'+esc(c.key+'|'+id)+'">이 계정 기록 삭제</button></div>');
  $('accList').innerHTML=L.join('')||'<div class="f" style="color:#889">아직 가져온 계정 없음</div>';
  $('accList').querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{const [ch,...r]=b.dataset.del.split('|');if(confirm('이 계정의 저장 기록을 지울까요?')){await S.removeAccount(ch,r.join('|'));showAccs();}});}
showAccs();

await S.migrate();
mountNaver($('naverBox'));
