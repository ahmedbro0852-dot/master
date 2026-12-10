(async()=>{
 const {t,pair}=window.SMMText;
 const status=document.getElementById('account-session-status');
 const guest=document.getElementById('account-guest');
 const signout=document.getElementById('account-signout');
 try{
  const response=await fetch('/api/session');
  const account=await response.json();
  if(!response.ok)throw Error(account.error);
  status.textContent=account.signedIn?pair('مسجّل الدخول بحساب ','Signed in as ')+account.email:t('بتتصفح كضيف. تسجيل الدخول اختياري.');
  guest.hidden=account.signedIn;
  signout.hidden=!account.signedIn;
 }catch(error){
  status.textContent=error.message;
  guest.hidden=false;
 }
})();
