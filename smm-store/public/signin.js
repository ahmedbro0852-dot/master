(() => {
 const field=document.getElementById('password');
 const toggle=document.getElementById('toggle-password');
 const {t}=window.SMMText;
 toggle.hidden=false;
 toggle.addEventListener('click',()=>{
  const show=field.type==='password';
  field.type=show?'text':'password';
  toggle.textContent=t(show?'إخفاء كلمة السر':'إظهار كلمة السر');
 });
})();
