// studio/assetRebuild/score.mjs — PROTOTYPE (stage reachability audit, 2026-11-30). Rebuilds library assets from
// the simple-shape kit (decompose.mjs) and scores each rebuild by alpha IoU at 128 px against the original.
// Usage: npm i --no-save @resvg/resvg-js && node studio/assetRebuild/score.mjs complex|simple|construct|all
// Not wired into the app or the selfcheck manifest.
import { decompose, rebuild } from './decompose.mjs';
import { createRequire } from 'node:module'; const require=createRequire(import.meta.url);
const { Resvg } = require('@resvg/resvg-js');
const fs = await import('node:fs');
const R=new URL('../../app/src/', import.meta.url).href;
const { ASSETS } = await import(R+'data/assets/index.js');
// band = drawn shapes (elements, or path subpaths), the library-cut measure: 1 | 2-3 | 4+
const SH=/<(path|circle|rect|ellipse|polygon|polyline|line)\b/g;
const bandOf=(svg)=>{const n=Math.max((svg.match(SH)||[]).length,(svg.match(/\sd="([^"]*)"/g)||[]).reduce((s,d)=>s+((d.match(/[Mm]/g)||[]).length),0));return n<=1?'1':n<=3?'2-3':n<=8?'4-8':n<=20?'9-20':'21+'};
const band=new Map(ASSETS.map(a=>[a.id,bandOf(a.svg||'')]));
const S=128;
const mask=(frag)=>{const s=frag.replace(/var\(--[a-z]+\)/g,'#000').replace(/url\(#[^)]*\)/g,'#000');
 const p=new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${S}" height="${S}">${s}</svg>`).render().pixels;
 const m=new Uint8Array(S*S); for(let i=0;i<S*S;i++) m[i]=p[i*4+3]>96?1:0; return m;};
const iou=(a,b)=>{let i=0,u=0;for(let k=0;k<a.length;k++){if(a[k]&b[k])i++;if(a[k]|b[k])u++;}return u?i/u:1;};
const which=process.argv[2]||'complex';
const pick=ASSETS.filter(a=>!a.id.startsWith('typ')&&a.category!=='creature'&&(which==='all'||(which==='construct'?a.category==='construct':a.category!=='construct'&&(which==='complex'?!['1','2-3'].includes(band.get(a.id)):['1','2-3'].includes(band.get(a.id))))));
const out=[];
for(const a of pick){ let pieces=[],score=0,err=null; try{ pieces=decompose(a.svg); score=iou(mask(a.svg),mask(rebuild(pieces))); }catch(e){err=e.message}
 const kinds={}; pieces.forEach(p=>kinds[p.k]=(kinds[p.k]||0)+1);
 out.push({id:a.id,cat:a.category,band:band.get(a.id),n:pieces.length,iou:+score.toFixed(3),kinds,err}); }
const buck={'>=0.97':0,'0.90-0.97':0,'0.75-0.90':0,'<0.75':0};
for(const o of out){const s=o.iou;buck[s>=0.97?'>=0.97':s>=0.9?'0.90-0.97':s>=0.75?'0.75-0.90':'<0.75']++;}
const nb={'1':0,'2-11':0,'12-16':0,'17-40':0,'41+':0}; for(const o of out){const n=o.n;nb[n<=1?'1':n<=11?'2-11':n<=16?'12-16':n<=40?'17-40':'41+']++;}
const allk={}; out.forEach(o=>Object.entries(o.kinds).forEach(([k,v])=>allk[k]=(allk[k]||0)+v));
console.log(which,'assets',out.length,'fidelity',JSON.stringify(buck),'pieces',JSON.stringify(nb),'median pieces',out.map(o=>o.n).sort((a,b)=>a-b)[out.length>>1]);
console.log('kit use',JSON.stringify(allk));
console.log('worst',out.sort((a,b)=>a.iou-b.iou).slice(0,12).map(o=>`${o.id}:${o.iou}/${o.n}${o.err?'!'+o.err:''}`).join(' '));
fs.writeFileSync(new URL(`../../docs/design/assets-rebuild/score-${which}.json`, import.meta.url),JSON.stringify(out,null,1));
