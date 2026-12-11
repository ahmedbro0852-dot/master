(() => {
  const opener = document.getElementById('open-store-menu');
  const drawer = document.getElementById('store-menu');
  const closer = document.getElementById('close-store-menu');
  let destination = null;
  const legacy={platforms:'/platforms',services:'/services','my-orders':'/orders','customer-tools':'/account',topup:'/add-funds',refill:'/refill',support:'/support','request-history':'/requests',instructions:'/instructions',policies:'/policies',help:'/faq'};
  if(location.pathname==='/'){
    const target=legacy[location.hash.slice(1)];
    if(new URLSearchParams(location.search).has('offer'))location.replace('/services'+location.search+'#order');
    else if(target)location.replace(target);
  }
  drawer.querySelectorAll('nav a').forEach(link=>{
    if(new URL(link.href).pathname===location.pathname)link.setAttribute('aria-current','page');
  });
  const orderParam=new URLSearchParams(location.search).get('order');
  const reference=document.getElementById('refill-order')||document.getElementById('support-order');
  if(reference&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(orderParam??''))reference.value=orderParam;

  opener.addEventListener('click', () => {
    if (drawer.open) return;
    if (typeof drawer.showModal === 'function') drawer.showModal();
    else drawer.setAttribute('open', '');
    opener.setAttribute('aria-expanded', 'true');
    closer.focus();
  });

  function closeDrawer() {
    if (!drawer.open) return;
    if (typeof drawer.close === 'function') drawer.close();
    else {
      drawer.removeAttribute('open');
      restoreFocus();
    }
  }

  function restoreFocus() {
    opener.setAttribute('aria-expanded', 'false');
    if (!destination) {
      opener.focus({ preventScroll: true });
      return;
    }
    const section = destination;
    destination = null;
    const heading = section.querySelector('h1, h2, h3') || section;
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }

  closer.addEventListener('click', closeDrawer);
  drawer.addEventListener('close', restoreFocus);
  drawer.addEventListener('click', event => {
    if (event.target === drawer) closeDrawer();
  });
  drawer.querySelectorAll('nav a[href^="#"]').forEach(link => {
    link.addEventListener('click', () => {
      destination = document.getElementById(link.hash.slice(1));
      closeDrawer();
    });
  });

const topupAmount=document.getElementById('topup-amount');
if(topupAmount){
 const choices=[...document.querySelectorAll('[data-topup-value]')];
 const markAmount=()=>choices.forEach(button=>button.setAttribute('aria-pressed',String(topupAmount.valueAsNumber===Number(button.dataset.topupValue))));
 for(const button of choices)button.addEventListener('click',()=>{
  topupAmount.value=button.dataset.topupValue;
  topupAmount.dispatchEvent(new Event('input',{bubbles:true}));
 });
 topupAmount.addEventListener('input',markAmount);
 markAmount();
}
const themeToggle=document.getElementById('theme-toggle');
function applyTheme(dark){
 document.documentElement.dataset.theme=dark?'dark':'light';
 themeToggle.setAttribute('aria-pressed',String(dark));
 themeToggle.textContent=window.SMMText.t(dark?'فاتح':'داكن');
 themeToggle.setAttribute('aria-label',window.SMMText.t(dark?'تشغيل الوضع الفاتح':'تشغيل الوضع الداكن'));
}
try{applyTheme(localStorage.getItem('master-smm-theme')==='dark');}catch{applyTheme(false);}
themeToggle.onclick=()=>{
 const dark=document.documentElement.dataset.theme!=='dark';
 applyTheme(dark);
 try{localStorage.setItem('master-smm-theme',dark?'dark':'light');}catch{}
};
})();
