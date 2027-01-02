// 欄位錯誤提示（註冊、登入、改密碼、下單、付款回報共用）：欄位不符合規則時，在該欄位下方顯示紅字並把框變紅，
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
 captcha:['請先完成驗證。','Please complete the verification first.'],
 // 付款回報（時間與截圖的句子與 checkout-service 的 CHECKOUT_ERRORS 相同）
 amount:['請填實際付款金額（正整數）。','Enter the amount you paid (a whole number).'],
 last_five:['請填付款帳號末五碼（5 位數字）。','Enter the last 5 digits of the paying account (5 digits).'],
 paid_date:['請選擇付款日期。','Choose the payment date.'],
 report_time_future:['付款時間不能晚於現在，請填實際完成付款的時間（台灣時間）。','The payment time cannot be in the future. Enter when you actually paid (Taiwan time).'],
 report_time_before_order:['付款時間不能早於下單時間，請核對轉帳明細上的時間。','The payment time cannot be before the order. Check the time on your receipt.'],
 proof_required:['請附上 1–3 張付款截圖。上傳失敗時，也可以直接把截圖傳到官方 LINE @WuJacky，並附上訂單編號。','Attach 1–3 payment screenshots. If upload fails, you can also send the screenshot directly to official LINE @WuJacky with your order number.']
};
// 付款回報檢查（純函式）。回傳 {errors:[{name,code}], mismatch}；mismatch＝填的金額和訂單應付金額不同（提醒，不擋，
// 再按一次送出才送）。method 為 'bank' 時末五碼必填。
export function checkReport(values={},{method='',total=null,createdAt=null,proofs=0,now=Date.now()}={}){
 const errors=[],add=(name,code)=>{if(!errors.some(e=>e.name===name))errors.push({name,code})};
 const amount=String(values.amount??'').trim();if(!/^[1-9][0-9]*$/.test(amount))add('amount','amount');
 if(method==='bank'&&!/^[0-9]{5}$/.test(String(values.last_five??'').trim()))add('last_five','last_five');
 if(!values.paid_date)add('paid_date','paid_date');
 else{const at=Date.parse(`${values.paid_date}T${String(values.paid_hour??'00').padStart(2,'0')}:${String(values.paid_minute??'00').padStart(2,'0')}:00+08:00`);
  if(at>now+5*60000)add('paid_date','report_time_future');else if(createdAt&&at<Date.parse(createdAt)-5*60000)add('paid_date','report_time_before_order')}
 if(!proofs)add('proof','proof_required');
 return {errors,mismatch:!errors.some(e=>e.name==='amount')&&total!=null&&Number(amount)!==Number(total)};
}
// values：表單內容；kind：'signup'｜'signin'｜'change'｜'order'｜'profile'。回傳 [{name, code}]，依畫面由上到下的順序。
export function checkFields(kind,values={},{method='',captcha=true,p8591Pattern=/^\d{1,12}$/}={}){
 const t=k=>String(values[k]??'').trim(),out=[],add=(name,code)=>{if(!out.some(e=>e.name===name))out.push({name,code})};
 const email=()=>{if(!t('email'))add('email','required');else if(t('email').length>254||!EMAIL.test(t('email')))add('email','email')};
 const required=(...names)=>{for(const n of names)if(!t(n))add(n,'required');else if(t(n).length>100)add(n,'too_long')};
 if(kind==='signup'){email();
  const pw=String(values.password??'');if(!pw)add('password','required');else if(pw.length<MIN_PASSWORD)add('password','password_short');
  if(pw&&String(values.password_confirm??'')!==pw)add('password_confirm','password_mismatch');
  required('line_name');if(t('line_id').length>100)add('line_id','too_long');if(t('fb_name').length>100)add('fb_name','too_long')}
 else if(kind==='profile'){required('line_name');if(t('line_id').length>100)add('line_id','too_long');if(t('fb_name').length>100)add('fb_name','too_long')}
 else if(kind==='signin'){email();if(!String(values.password??''))add('password','required')}
 else if(kind==='change'){const pw=String(values.password??'');if(!pw)add('password','required');else if(pw.length<MIN_PASSWORD)add('password','password_short');
  if(pw&&String(values.password_confirm??'')!==pw)add('password_confirm','password_mismatch')}
 else if(kind==='order'){required('line_name');if(t('line_id').length>100)add('line_id','too_long');email();if(t('fb_name').length>100)add('fb_name','too_long');if(t('note').length>2000)add('note','too_long');
  if((method==='p8591'||method==='p8591_hk')&&!p8591Pattern.test(t('p8591_member')))add('p8591_member','p8591_member');
  if(!values.accepted_terms)add('accepted_terms','terms')}
 if(!captcha)add('captcha','captcha');
 return out;
}
// 錯誤訊息放在欄位所在的 <label> 最後面（勾選框則放在它的 label 後面），用 aria-describedby 連起來。
function anchorOf(form,name){
 if(name==='captcha')return form.ownerDocument.getElementById('captcha');
 if(name==='proof')return form.ownerDocument.getElementById('proofInput');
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
