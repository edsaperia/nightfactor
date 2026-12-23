/* Flashes by WCAG 2.2 success criterion 2.3.1, as near as it can be computed from the drawn picture.
 general: a pixel changes when its relative luminance goes 0.10 or more the other way from its last turn, the darker state under 0.80.
 red: to or from a saturated red (R/(R+G+B) >= 0.8, linear), the two states more than 0.2 apart in CIE 1976 u'v'.
 area: a ten degree field is 341x256 at 1024x768 (WCAG's own estimate), either way up; what changes the same way AT ONCE (within `win` frames) must fill a quarter of it.
 a flash is a pair of opposing changes of one such field; more than three in any second fails. */
const { start } = require('./scene.cjs');
const path=require('path');
const arg=(k,d)=>{const i=process.argv.indexOf('--'+k);return i>0?process.argv[i+1]:d;};
const size=arg('size','220x476'),css=+arg('css',size==='220x476'?390:1280),level=+arg('level',2),secs=+arg('secs',10),score=+arg('score',2100000006300063),label=arg('label',''),hide=arg('hide',''),cross=arg('cross','');
function meter([css]){
 const v=window.battlebike.view,gl=v.renderer.getContext(),PW=gl.drawingBufferWidth,PH=gl.drawingBufferHeight,C=CELL,W=Math.floor(PW/C),H=Math.floor(PH/C),n=W*H,px=new Uint8Array(PW*PH*4);
 const lin=Float32Array.from({length:256},(_,i)=>i/255<=0.04045?i/255/12.92:((i/255+0.055)/1.055)**2.4);
 const phone=H>W, k=phone?W/css:W/1024; // CSS px on a phone; WCAG's 1024 wide screen otherwise
 const boxes=[[341*k,256*k],[256*k,341*k]].map(([a,b])=>[Math.min(W,Math.round(a)),Math.min(H,Math.round(b))]);
 const dir=new Int8Array(n),ext=new Float32Array(n).fill(-1),upAt=new Int32Array(n).fill(-999),dnAt=new Int32Array(n).fill(-999);
 const rU=new Float32Array(n),rV=new Float32Array(n),rRed=new Uint8Array(n),toRed=new Int32Array(n).fill(-999),frRed=new Int32Array(n).fill(-999);
 const rises=new Int32Array(n*8).fill(-999); // the old way: each pixel's own flashes, whenever they came
 const M={f:0,W,H,boxes,res:{}}; const WINS=[1,3,6];
 const track={};for(const w of [3,6])track['net'+w]=new Map(); for(const w of WINS)for(const t of ['gen','red'])track[t+w]=new Map();
 const sum=new Float64Array((W+1)*(H+1));
 const integral=(at,since)=>{for(let y=0;y<H;y++){let r=0;for(let x=0;x<W;x++){if(at[y*W+x]>since)r++;sum[(y+1)*(W+1)+x+1]=sum[y*(W+1)+x+1]+r;}}};
 const box=(x,y,w,h)=>sum[(y+h)*(W+1)+x+w]-sum[y*(W+1)+x+w]-sum[(y+h)*(W+1)+x]+sum[y*(W+1)+x];
 const areaMax={};
 M.frame=()=>{
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.readPixels(0,0,PW,PH,gl.RGBA,gl.UNSIGNED_BYTE,px);v.renderer.resetState();
  const f=M.f++; let mean=0;
  for(let i=0;i<n;i++){
   let R=0,G=0,B=0;{const cx=(i%W)*C,cy=Math.floor(i/W)*C;for(let b=0;b<C;b++)for(let a=0;a<C;a++){const j=((cy+b)*PW+cx+a)*4;R+=lin[px[j]];G+=lin[px[j+1]];B+=lin[px[j+2]];}R/=C*C;G/=C*C;B/=C*C;}const L=0.2126*R+0.7152*G+0.0722*B; mean+=L;
   if(ext[i]<0)ext[i]=L;
   if(dir[i]>=0){ if(L>ext[i])ext[i]=L; else if(ext[i]-L>=0.1&&L<0.8){dir[i]=-1;ext[i]=L;dnAt[i]=f;} }
   if(dir[i]<=0){ if(L<ext[i])ext[i]=L; else if(L-ext[i]>=0.1&&ext[i]<0.8){dir[i]=1;ext[i]=L;upAt[i]=f;for(let q=7;q>0;q--)rises[i*8+q]=rises[i*8+q-1];rises[i*8]=f;} }
   const s=R+G+B,red=s>0.02&&R/s>=0.8?1:0; const X=0.4124*R+0.3576*G+0.1805*B,Z=0.0193*R+0.1192*G+0.9505*B,D=X+15*L+3*Z; const u=D>1e-3?4*X/D:0.1978,w=D>1e-3?9*L/D:0.4683;
   if(red||rRed[i]){ if(Math.hypot(u-rU[i],w-rV[i])>0.2&&red!==rRed[i]){ if(red)toRed[i]=f;else frRed[i]=f; rU[i]=u;rV[i]=w;rRed[i]=red; } else if(red&&rRed[i]){rU[i]=u;rV[i]=w;} else if(red&&!rRed[i]){} }
   else {rU[i]=u;rV[i]=w;}
  }
  if(f<2){upAt.fill(-999);dnAt.fill(-999);toRed.fill(-999);frRed.fill(-999);rises.fill(-999);return;}
  for(const w of WINS)for(const [t,A,Bb] of [['gen',upAt,dnAt],['red',toRed,frRed]]){
   for(const [d,at] of [[1,A],[-1,Bb]]){
    integral(at,f-w);
    boxes.forEach(([bw,bh],bi)=>{ const sx=Math.max(1,bw>>2),sy=Math.max(1,bh>>2);
     for(let y=0;;y+=sy){const yy=Math.min(y,H-bh);for(let x=0;;x+=sx){const xx=Math.min(x,W-bw);
       const a=box(xx,yy,bw,bh)/(bw*bh),key=t+w; if(a>(areaMax[key]||0))areaMax[key]=a;
       if(a>=0.25){const id=bi*1e8+yy*1e4+xx,T=track[key];let e=T.get(id);if(!e)T.set(id,e={d:0,at:[]});
         if(e.d!==d){e.d=d;e.at.push(f);const c=e.at.filter(q=>q>f-60).length,pairs=c>>1;const r=(M.res[key]??={most:0,when:0,where:null,over:new Set()});if(pairs>r.most){r.most=pairs;r.when=f;r.where=[xx,yy,bw,bh];}if(pairs>3)r.over.add(f);}}
       if(xx===W-bw)break;} if(yy===H-bh)break;}});
   }}
  for(const w of [3,6]){ for(let y=0;y<H;y++){let r=0;for(let x=0;x<W;x++){const i=y*W+x,a=upAt[i]>f-w,b=dnAt[i]>f-w;if(a!==b)r+=a?1:-1;sum[(y+1)*(W+1)+x+1]=sum[y*(W+1)+x+1]+r;}}
   boxes.forEach(([bw,bh],bi)=>{const sx=Math.max(1,bw>>2),sy=Math.max(1,bh>>2);for(let y=0;;y+=sy){const yy=Math.min(y,H-bh);for(let x=0;;x+=sx){const xx=Math.min(x,W-bw),a=box(xx,yy,bw,bh)/(bw*bh),key='net'+w;if(Math.abs(a)>(areaMax[key]||0))areaMax[key]=Math.abs(a);
     if(Math.abs(a)>=0.25){const d=Math.sign(a),id=bi*1e8+yy*1e4+xx,T=track[key];let e=T.get(id);if(!e)T.set(id,e={d:0,at:[]});if(e.d!==d){e.d=d;e.at.push(f);const c=e.at.filter(q=>q>f-60).length>>1;const r=(M.res[key]??={most:0,when:0,where:null,over:new Set()});if(c>r.most){r.most=c;r.when=f;r.where=[xx,yy,bw,bh];}if(c>3)r.over.add(f);}}
     if(xx===W-bw)break;}if(yy===H-bh)break;}});}
  // the branch's own way, for comparison
  if(f%6===0){const q=Math.round(10/v.camera.fov*H);let most=0;const c=new Uint8Array(n);for(let i=0;i<n;i++){let z=0;while(z<8&&rises[i*8+z]>f-60)z++;c[i]=z;}
   for(let y=0;y+q<=H;y+=q>>1)for(let x=0;x+q<=W;x+=q>>1){const by=new Int32Array(9);for(let j=y;j<y+q;j++)for(let i=x;i<x+q;i++)by[c[j*W+i]]++;let z=0;for(let m=8;m>most;m--)if((z+=by[m])>=0.25*q*q){most=m;break;}}
   M.old??={most:0,over:0,n:0};M.old.n++;if(most>M.old.most)M.old.most=most;if(most>3)M.old.over++;}
  return mean/n;
 };
 M.report=()=>({frames:M.f,boxes,area:areaMax,old:M.old,res:Object.fromEntries(Object.entries(M.res).map(([k,r])=>[k,{most:r.most,when:r.when,where:r.where,over:r.over.size}]))});
 window.__meter=M;
}
(async()=>{
 const h=await start({dist:path.resolve(arg('dist','dist'))}),s=await h.open(size);
 const q=`seed=${arg('seed',6)}&score=${score}&quality=${arg('q',3)}&palette=${arg('palette','ink')}${process.argv.includes('--hits')?'':'&noHits'}${arg('near','1')==='1'?'&hyperspace=near':''}&level=${level}&night=${arg('night','layers')}${arg('query','')}`;
 await s.load({scene:'custom',query:q});
 for(let k=0;k<+arg('skip',18);k++){ await s.step(20,{draw:'none'}); await s.page.evaluate(()=>window.__bench.waitForGrove()); }
 await s.page.evaluate(`(${meter.toString().replace('CELL',arg('cell','2'))})([${css}])`);
 const T=Date.now(); let worst=null;
 for(let k=0;k<secs*4;k++){
  await s.page.evaluate(({score,level,hide,cross,k,LOOK})=>{ const b=window.battlebike,v=b.view; const K=window.__kk??={first:b.state.factors.map(f=>({...f})),objs:null};
   const target=cross&&k>=4?+cross:score;
   for(let i=0;i<15;i++){ const st=b.state,f=st.fork,H=v.levelRoads?.on?.halves;
    if(st.alive&&target===score&&st.score!==score){st.score=score;st.factors=K.first.map(x=>({...x}));}
    if(cross&&k===4&&i===0){st.score=target;st.peak=Math.max(st.peak,target);}
    if(f?.free&&H&&f.d-st.dist<500&&f.d-st.dist>60&&i%12===0){const off=x=>Math.abs(H[x].levels[1]-level),best=off('left')<off('right')?'left':'right';if((st.lead+st.factors.length/2>f.boundary+1?'right':'left')!==best)window.nfScene.act(best);}
    if(hide)v.scene.traverse(o=>{if(hide.split('|').some(h=>o.name&&o.name.startsWith(h.replace(/_/g,' '))))o.layers.mask=0;});
    if(LOOK)Object.assign(b.look,LOOK); window.__bench.step(1); window.__meter.frame(); }
  },{score,level,hide,cross,k,LOOK:JSON.parse(arg('look','null'))});
  await s.page.evaluate(()=>window.__bench.waitForGrove());
 }
 const r=await s.page.evaluate(()=>({...window.__meter.report(),here:window.battlebike.view.hyperspace.here,lv:window.battlebike.view.levelRoads?.on?.level(window.battlebike.state.dist),score:window.battlebike.state.score,night:window.battlebike.view.levelSky?.night.id}));
 const show=k=>{const x=r.res[k];return `${k} ${x?x.most:0}${x&&x.over?`(FAILS)`:''} area ${(100*(r.area[k]||0)).toFixed(0)}%`;};
 console.log(`${label||q}${hide?' without '+hide:''}: ${['gen1','net3','net6','red1','red3'].map(show).join(' | ')} || old way ${r.old?.most} over3 ${Math.round(100*(r.old?.over||0)/(r.old?.n||1))}% || ${r.frames}f lv${r.lv} here${r.here} n${r.score} ${r.night} ${((Date.now()-T)/1000).toFixed(0)}s`,s.errors.slice(0,1).join(''), r.res.gen1?.most>1?JSON.stringify(r.res.gen1):'');
 await h.close();
})().catch(e=>{console.error(e);process.exit(1)});
