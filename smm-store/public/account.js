(async()=>{
 const {t,pair}=window.SMMText;
 const status=document.getElementById('account-session-status');
 const guest=document.getElementById('account-guest');
 const ordersSignin=document.querySelector('.orders-signin');
 const signout=document.getElementById('account-signout');
 try{
  const response=await fetch('/api/session');
  const account=await response.json();
  if(!response.ok)throw Error(account.error);
  if(ordersSignin)ordersSignin.hidden=account.signedIn;
  if(!status)return;
  status.textContent=account.signedIn?pair('مسجّل الدخول بحساب ','Signed in as ')+account.email:t('بتتصفح كضيف. تسجيل الدخول اختياري.');
  guest.hidden=account.signedIn;
  signout.hidden=!account.signedIn;
 }catch(error){
  if(!status)return;
  status.textContent=pair("تعذّر التحقق من الحساب دلوقتي.","Could not check your account right now.");
  guest.hidden=false;
 }
})();
