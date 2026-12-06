// 密碼欄右邊加 👀：按一下顯示密碼、再按一下藏起來。送出表單時一律藏回去，畫面不會留明文。
export function addPasswordToggles(root,label){
 const buttons=[];
 for(const input of root.querySelectorAll('input[type="password"]')){
  const wrap=document.createElement('span');wrap.className='pw-wrap';
  input.replaceWith(wrap);wrap.append(input);
  const b=document.createElement('button');b.type='button';b.className='pw-eye';b.textContent='👀';
  const set=shown=>{input.type=shown?'text':'password';b.setAttribute('aria-pressed',String(shown));b.setAttribute('aria-label',label(shown));b.classList.toggle('on',shown)};
  b.addEventListener('click',e=>{e.preventDefault();set(input.type==='password');input.focus()});
  input.form?.addEventListener('submit',()=>set(false),true);
  set(false);wrap.append(b);buttons.push({b,input,set});
 }
 return ()=>buttons.forEach(({input,set})=>set(input.type==='text'));
}
