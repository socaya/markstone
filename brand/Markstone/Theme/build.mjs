// Local, deterministic. Node 18+. Writes only designated outputs beside this script.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const read=name=>JSON.parse(fs.readFileSync(path.join(root,name),'utf8'));
const json=a=>JSON.stringify(a,null,2)+'\n';
const write=(name,s)=>{
 const f=path.join(root,name);
 if(process.argv.includes('--check')){
  if(!fs.existsSync(f)||fs.readFileSync(f,'utf8')!==s)throw Error('Missing or outdated: '+name);
 }else{fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,s)}
}
const p=read('colours.json'), t=read('roles.json');
let css='',sw='import SwiftUI\n\nenum MSBrand {\n',kt='package com.vitalworks.vitalgeo.ui.theme\n\nimport androidx.compose.material3.*\nimport androidx.compose.runtime.Composable\nimport androidx.compose.ui.res.colorResource\nimport com.vitalworks.vitalgeo.R\n\nobject MSBrand {\n';
const keys=Object.keys(t),modes=['light','dark'];
const hex=(key,i)=>{let a=t[key][i],v=p[a]||a;if(!/^#[0-9A-F]{6}$/.test(v))throw Error(key);return v};
const snake=k=>k.replace(/[A-Z]/g,x=>'_'+x.toLowerCase());
let csv='mode,foreground,background,ratio,minimum\n',checks=0;
function lum(v){return 0.05+v.slice(1).match(/../g).reduce((s,z,i)=>{const n=parseInt(z,16)/255;return s+[.2126,.7152,.0722][i]*(n<=.04045?n/12.92:((n+.055)/1.055)**2.4)},0)}
for(const [i,mode] of modes.entries()){
 let vars=keys.map(k=>'  --msb-'+snake(k).replaceAll('_','-')+': '+hex(k,i)+';').join('\n');
 let block='  color-scheme: '+mode+';\n'+vars+'\n';
 css+=(i?'[data-theme="dark"]':':root, [data-theme="light"]')+' {\n'+block+'}\n';
 if(i)css+='@media (prefers-color-scheme: dark) { :root:not([data-theme]), :root[data-theme="system"] {\n'+block+'} }\n';
 write('Android/res/values'+(i?'-night':'')+'/ms_brand.xml','<resources>\n'+keys.map(k=>'    <color name="msb_'+snake(k)+'">'+hex(k,i)+'</color>').join('\n')+'\n</resources>\n');
 const test=(a,b,min)=>{let v=lum(hex(a,i))/lum(hex(b,i));v=Math.max(v,1/v);if(v<min)throw Error(mode+' '+a+' '+b+' '+v);csv+=[mode,a,b,v.toFixed(2),min].join(',')+'\n';checks++}
 for(let bg of ['canvas','surface','subtle','selected'])for(let k of ['text','secondary','link','error','success','warning','info'])test(k,bg,4.5);
 for(let bg of ['canvas','surface','subtle','selected'])for(let k of ['outline','focus','actionEdge'])test(k,bg,3);
 for(let bg of ['action','hover','pressed'])test('onAction',bg,4.5);
 for(let a of ['navigation','danger','disabled','mapPlate'])test('on'+a[0].toUpperCase()+a.slice(1),a,4.5)
}
write('contrast.csv',csv);
write('Web/markstone.css',css);
let info={author:'xcode',version:1};
write('iOS/MSBrand.xcassets/Contents.json',json({info}));
for(const k of keys){
 let name='MSB'+k[0].toUpperCase()+k.slice(1);
 sw+='    static let '+k+' = Color("'+name+'")\n';
 kt+='    @Composable fun '+k+'() = colorResource(R.color.msb_'+snake(k)+')\n';
 let colors=modes.map((_,i)=>{let [red,green,blue]=hex(k,i).slice(1).match(/../g).map(x=>'0x'+x);return {idiom:'universal',...(i?{appearances:[{appearance:'luminosity',value:'dark'}]}:{}),color:{'color-space':'srgb',components:{red,green,blue,alpha:'1.000'}}}});
 write('iOS/MSBrand.xcassets/'+name+'.colorset/Contents.json',json({colors,info}));
}
write('iOS/MSBrand.swift',sw+'}\n');
write('Android/MSBrand.kt',kt+'}\n');
console.log(keys.length+' roles, '+checks+' contrast pairs passed');
