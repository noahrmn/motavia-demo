const { chromium } = require('playwright');
const S='/tmp/claude-0/-home-user/c46368a2-9b45-5d6d-896d-f8e8be2a7f14/scratchpad/';
const pages=['index.html','garage/index.html?embed=1','motard/index.html?embed=1','garage/index.html','calculateur/index.html'];
const widths=[[1440,900],[1024,768],[768,1024],[390,844]];
(async()=>{const b=await chromium.launch();let ko=0;const lines=[];
for(const pg of pages)for(const [w,h] of widths){
  const ctx=await b.newContext({viewport:{width:w,height:h},deviceScaleFactor:1});
  const p=await ctx.newPage();const ext=[];const errs=[];
  p.on('request',r=>{const u=r.url();if(!u.startsWith('file://')&&!u.startsWith('data:'))ext.push(u);});
  p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
  await p.route('**/*',r=>r.request().url().startsWith('file://')?r.continue():r.abort());
  await p.goto('file:///home/user/motavia-demo/'+pg);await p.waitForTimeout(700);
  if(pg==='index.html'){const H=await p.evaluate(()=>document.body.scrollHeight);for(let y=0;y<H;y+=400){await p.evaluate(v=>window.scrollTo(0,v),y);await p.waitForTimeout(60);}await p.waitForTimeout(900);}
  const over=await p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  const fonts=await p.evaluate(async()=>{await document.fonts.load('800 16px Sora');await document.fonts.load('500 16px Manrope');return document.fonts.check('800 16px Sora')&&document.fonts.check('500 16px Manrope');});
  const embed=pg.includes('embed=1');
  const barHidden=await p.evaluate(()=>{const t=document.querySelector('.mv-top');return t?getComputedStyle(t).display==='none':null;});
  let rule = true;
  if(embed) rule = barHidden===true; else if(pg.startsWith('garage')||pg.startsWith('motard')||pg.startsWith('calc')) rule = barHidden===false;
  const ok=over<=0&&ext.length===0&&errs.length===0&&fonts&&rule;
  if(!ok)ko++;
  lines.push(`${ok?'OK':'KO'} ${pg} [${w}px] débordement=${over} externes=${ext.length} erreurs=${errs.length} polices=${fonts} barre_masquée=${barHidden}`);
  if(errs.length)lines.push('   '+errs.slice(0,2).join(' | '));
  if(pg==='index.html'&&w===390){await p.evaluate(()=>window.scrollTo(0,0));await p.waitForTimeout(900);await p.screenshot({path:S+'home3_390.png',fullPage:true});}
  if(pg==='index.html'&&w===1440){await p.evaluate(()=>window.scrollTo(0,0));await p.waitForTimeout(900);await p.screenshot({path:S+'home3_1440.png'});}
  await ctx.close();}
console.log(lines.join('\n'));console.log('pages en échec :',ko);await b.close();})();
