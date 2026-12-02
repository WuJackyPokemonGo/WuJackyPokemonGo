// 欄位錯誤提示（註冊、登入、改密碼、下單共用）：欄位不符合規則時，在該欄位下方顯示紅字並把框變紅，
// 按送出時捲到第一個錯誤欄位並讓它取得焦點；改了該欄位就清掉它的錯誤。中英文訊息成對，跟著語言切換。
// 規則（checkFields）是純函式，方便測試；畫面處理只在 showFieldErrors／clearFieldErrors。
export const MIN_PASSWORD=8;
const EMAIL=/^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const MESSAGES={
 required:['這一欄必填。','This field is required.'],
 email:['Email 格式不正確。','The email address is not valid.'],
 password_short:[`密碼至少 ${MIN_PASSWORD} 個字元。`,`Passwords need at least ${MIN_PASSWORD} characters.`],
 password_mismatch:['兩次輸入的密碼不一樣。','The two passwords do not match.'],
 too_long:['內容太長。','This is too long.'],
 terms:['請先閱讀並勾選同意條款。','Please read and accept the terms.'],
 // 與 checkout-service 的 CHECKOUT_ERRORS.p8591_member 同一句
 p8591_member:['8591 會員編號只能填數字（No. 後面的數字）。','The 8591 member number must be digits only (the number after "No.").'],
 captcha:['請先完成驗證。','Please complete the verification first.']
};
// values：表單內容；kind：'signup'｜'signin'｜'change'｜'order'。回傳 [{name, code}]，依畫面由上到下的順序。
export function checkFields(kind,values={},{method='',captcha=true,p8591Pattern=/^\d{1,12}$/}={}){
 const t=k=>String(values[k]??'').trim(),out=[],add=(name,code)=>{if(!out.some(e=>e.name===name))out.push({name,code})};
 const email=()=>{if(!t('email'))add('email','required');else if(t('email').length>254||!EMAIL.test(t('email')))add('email','email')};
 const required=(...names)=>{for(const n of names)if(!t(n))add(n,'required');else if(t(n).length>100)add(n,'too_long')};
 if(kind==='signup'){email();
  const pw=String(values.password??'');if(!pw)add('password','required');else if(pw.length<MIN_PASSWORD)add('password','password_short');
  if(pw&&String(values.password_confirm??'')!==pw)add('password_confirm','password_mismatch');
  required('line_id','line_name');if(t('fb_name').length>100)add('fb_name','too_long')}
 else if(kind==='signin'){email();if(!String(values.password??''))add('password','required')}
 else if(kind==='change'){const pw=String(values.password??'');if(!pw)add('password','required');else if(pw.length<MIN_PASSWORD)add('password','password_short');
  if(pw&&String(values.password_confirm??'')!==pw)add('password_confirm','password_mismatch')}
 else if(kind==='order'){required('line_id','line_name');email();if(t('fb_name').length>100)add('fb_name','too_long');if(t('note').length>2000)add('note','too_long');
  if(method==='p8591'&&!p8591Pattern.test(t('p8591_member')))add('p8591_member','p8591_member');
  if(!values.accepted_terms)add('accepted_terms','terms')}
 if(!captcha)add('captcha','captcha');
 return out;
}
// 錯誤訊息放在欄位所在的 <label> 最後面（勾選框則放在它的 label 後面），用 aria-describedby 連起來。
function anchorOf(form,name){
 if(name==='captcha')return form.ownerDocument.getElementById('captcha');
 const input=form.elements[name];if(!input||input instanceof RadioNodeList)return null;return input;
}
export function clearFieldErrors(form,name=null){
 for(const n of form.querySelectorAll(`.field-error-text${name?`[data-for="${name}"]`:''}`))n.remove();
 for(const n of form.ownerDocument.querySelectorAll(`.field-error-text[data-form="${form.id}"]${name?`[data-for="${name}"]`:''}`))n.remove();
 for(const n of form.querySelectorAll(name?`[name="${name}"].field-invalid`:'.field-invalid')){n.classList.remove('field-invalid');n.removeAttribute('aria-invalid');n.removeAttribute('aria-describedby')}
 if(!name||name==='captcha')form.ownerDocument.getElementById('captcha')?.classList.remove('field-invalid');
}
// tr(zh,en)：目前語言的文字。回傳 true＝有錯誤（已捲到第一個）。
export function showFieldErrors(form,errors,tr){
 clearFieldErrors(form);if(!errors.length)return false;let first=null;
 for(const e of errors){const el=anchorOf(form,e.name);if(!el)continue;
  const id=`${form.id}-${e.name}-error`;const msg=form.ownerDocument.createElement('small');msg.className='field-error-text';msg.id=id;msg.dataset.for=e.name;msg.dataset.form=form.id;msg.setAttribute('role','alert');
  msg.textContent=tr(...MESSAGES[e.code]);msg.dataset.zh=MESSAGES[e.code][0];msg.dataset.en=MESSAGES[e.code][1];
  el.classList.add('field-invalid');if(el.tagName!=='DIV'){el.setAttribute('aria-invalid','true');el.setAttribute('aria-describedby',id)}
  const label=el.tagName==='DIV'?null:el.closest('label');(label?label:el).insertAdjacentElement(label?'beforeend':'afterend',msg);
  first??=el}
 if(first){first.scrollIntoView({block:'center',behavior:'smooth'});if(first.tagName!=='DIV')first.focus({preventScroll:true})}
 return true;
}
// 使用者改了欄位就清掉那一欄的錯誤
export function watchFieldErrors(form){form.addEventListener('input',e=>{if(e.target.name)clearFieldErrors(form,e.target.name)});form.addEventListener('change',e=>{if(e.target.name)clearFieldErrors(form,e.target.name)})}
