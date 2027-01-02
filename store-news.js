(()=>{'use strict';
const bar=document.getElementById('store-news');if(!bar)return;
const viewport=bar.querySelector('.store-news-items'),track=bar.querySelector('.store-news-track'),group=bar.querySelector('.store-news-group'),button=bar.querySelector('.store-news-toggle');
if(!viewport||!track||!group)return;
const reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
let clone=null,paused=false,hover=false,pressed=false,inView=true,frame=0,last=0,position=0;
const shouldRun=()=>!paused&&!hover&&!pressed&&inView&&!reduce.matches&&!document.hidden&&!bar.contains(document.activeElement)&&group.offsetWidth>viewport.clientWidth;
function stop(){if(frame)cancelAnimationFrame(frame);frame=0;last=0;viewport.dataset.running='false';}
function tick(now){if(!shouldRun()){stop();return;}const width=group.getBoundingClientRect().width;if(!width){stop();return;}if(last)position=(position+Math.min(now-last,50)*0.034)%width;last=now;viewport.scrollLeft=position;frame=requestAnimationFrame(tick);}
function start(){stop();if(!shouldRun())return;const width=group.getBoundingClientRect().width;position=viewport.scrollLeft%width;viewport.dataset.running='true';frame=requestAnimationFrame(tick);}
function setup(){stop();if(clone){clone.remove();clone=null;}if(reduce.matches||group.offsetWidth<=viewport.clientWidth){if(button)button.hidden=true;viewport.scrollLeft=0;return;}clone=group.cloneNode(true);clone.setAttribute('aria-hidden','true');clone.querySelectorAll('a').forEach(a=>a.tabIndex=-1);track.append(clone);if(button)button.hidden=false;start();}
button?.addEventListener('click',()=>{paused=!paused;button.textContent=paused?'▶':'Ⅱ';button.setAttribute('aria-pressed',String(paused));button.setAttribute('aria-label',paused?'تشغيل حركة الأخبار / Resume news':'إيقاف حركة الأخبار / Pause news');if(!paused)button.blur();start();});
bar.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){hover=true;stop();}});bar.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'){hover=false;start();}});
viewport.addEventListener('pointerdown',()=>{pressed=true;stop();});window.addEventListener('pointerup',()=>{pressed=false;start();});window.addEventListener('pointercancel',()=>{pressed=false;start();});
bar.addEventListener('focusin',()=>{stop();if(clone&&document.activeElement!==button&&viewport.scrollLeft>=group.offsetWidth)viewport.scrollLeft%=group.offsetWidth;});bar.addEventListener('focusout',()=>setTimeout(start,0));
document.addEventListener('visibilitychange',start);reduce.addEventListener?.('change',setup);
if('IntersectionObserver' in window)new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;start();}).observe(bar);
let width=0,contentWidth=0;function measure(){const w=viewport.clientWidth,c=group.offsetWidth;if(w!==width||c!==contentWidth){width=w;contentWidth=c;setup();}}
if('ResizeObserver' in window){const observer=new ResizeObserver(measure);observer.observe(viewport);observer.observe(group);}else window.addEventListener('resize',measure);
measure();
})();