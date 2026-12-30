import { clamp,formatNum,dateLabel,money,percent,duration } from './core.js';
export const esc = v => String(v??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const paths={
  logo:'<path d="M3 20h18M6 16v-5m4 5V6m4 10V9m4 7V3"/><path d="m3 8 7-5 4 2 5-3"/>',
  dashboard:'<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
  health:'<path d="M20.8 8.6c0 4.8-8.8 10-8.8 10s-8.8-5.2-8.8-10a4.7 4.7 0 0 1 8.8-2.1 4.7 4.7 0 0 1 8.8 2.1Z"/><path d="M3.5 11h4l1.6-3.2 2.8 6.2 2-3h6.6"/>',
  finance:'<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 9h18m-13 6h4"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M7 3v4m10-4v4M3 10h18m-13 4h2m4 0h2m-6 4h2"/>',
  goals:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  reports:'<path d="M3 20h18M6 17v-5h3v5m3 0V4h3v13m3 0V8h3v9"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="m10 2 4 0 .6 3 2 .9 2.7-1.5 2.8 2.8-1.5 2.7.9 2 .5.1v4l-3 .6-.9 2 1.5 2.7-2.8 2.8-2.7-1.5-2 .9-.6 3" transform="translate(0 -2) scale(1 .95)"/><circle cx="12" cy="12" r="9"/>',
  steps:'<path d="M7 14c-1.8-2.1-1-5.2 1-6.2 2-1 3.1.3 4 2.3l2.1 4.7c.5 1-.4 2-1.4 1.8l-3.5-.7zM7.3 18.1l4 1.3c1.1.4.6 2.5-.5 2.4-2.7 0-4.8-1.8-3.5-3.7ZM16.5 3.2c2.3-.9 4.5 1.9 4.1 4.3-.4 2.1-2.3 3.3-3.7 2.4-1.7-1-2.1-5.9-.4-6.7Zm.4 8.5 3.7-.8c.8 2.3-.8 4.2-2.4 3.9-1.6-.2-2.1-2.9-1.3-3.1Z"/>',
  weight:'<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M7 7h10l-1 6H8zm5 1v3"/>',
  sleep:'<path d="M20.5 14a8.5 8.5 0 0 1-10.4-10.4A8.8 8.8 0 1 0 20.5 14Z"/>',
  water:'<path d="M12 2C10 6 5 11 5 15a7 7 0 1 0 14 0c0-4-5-9-7-13Z"/><path d="M8 15c0 2.1 1 3.2 2.5 3.7"/>',
  workout:'<path d="M6 7v10m12-10v10M3 9v6m18-6v6M6 12h12M2 12h1m18 0h1"/>',
  expense:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18m-15 5h4"/>',
  salary:'<path d="M4 7h16v14H4zM7 3h10v4m-5 4v6m2-5.5c-.5-.6-3.5-.8-3.5.5s3.5 1 3.5 2.5-3 1.8-4 .7"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  left:'<path d="m15 18-6-6 6-6"/>',
  right:'<path d="m9 18 6-6-6-6"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  check:'<path d="m5 12 5 5L20 7"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  edit:'<path d="m14 5 5 5M4 20l4.5-1 12-12-4.5-4.5-12 12z"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3m3 0-1 14H7L6 7m4 4v6m4-6v6"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
  upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 17v4h16v-4"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  note:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',
  trend:'<path d="m3 17 6-6 4 4 8-9m-6 0h6v6"/>',
  spark:'<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Zm7 12v6m-3-3h6"/>',
  palette:'<path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 2-2c0-1.2-1-1.4-1-2.5 0-.9.9-1.5 1.8-1.5H18a3 3 0 0 0 3-3 9 9 0 0 0-9-9Z"/><circle cx="7.5" cy="10" r=".8"/><circle cx="12" cy="7" r=".8"/><circle cx="16.5" cy="10" r=".8"/>',
  shield:'<path d="m12 3 8 3v6c0 5-4.4 8-8 10-3.6-2-8-5-8-10V6z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  logout:'<path d="M10 17l5-5-5-5m5 5H3m13-9h5v18h-5"/>',
  reset:'<path d="M3 11a9 9 0 1 1 3 8m-3-8V4m0 7h7"/>',
  list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'
};
export function icon(name,size=20){return '<svg class="icon" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]??paths.info)+'</svg>';}
export const metricColor = {steps:'#36bd72',weight:'#a276ef',sleep:'#7963df',water:'#329fe9',workout:'#f2a251',expense:'#f16b80',salary:'#32b89e'};
export const pieColors=['#7869e9','#45c496','#4aa4ef','#f0aa4c','#e977a2','#8092a7','#ae83e4','#44b6c6','#ed7f61','#95a84e','#6894d4','#bd9544','#cd597c','#58a76b','#a07dca'];
export function progress(value,color='var(--accent)'){return '<div class="progress" role="progressbar" aria-valuenow="'+Math.round(clamp(value??0))+'" aria-valuemin="0" aria-valuemax="100"><span style="width:'+clamp(value??0)+'%;--fill:'+color+'"></span></div>';}
export function ring(value, label='', color='var(--accent)', top=null){
  return '<div class="ring" style="--p:'+clamp(value??0)+'%;--ring:'+color+'"><div class="ring-inner"><strong>'+esc(top??(value==null?'—':Math.round(value)+'%'))+'</strong>'+(label?'<small>'+esc(label)+'</small>':'')+'</div></div>';
}
export function empty(text,action=''){return '<div class="empty"><span class="empty-icon">'+icon('list',24)+'</span><p>'+esc(text)+'</p>'+action+'</div>';}
export function panel(title,body,options={}){return '<section class="panel '+(options.className??'')+'"'+(options.id?' id="'+options.id+'"':'')+'><div class="panel-heading"><h2>'+(options.icon?'<span class="panel-icon">'+icon(options.icon,20)+'</span>':'')+esc(title)+'</h2>'+(options.action??'')+'</div>'+body+'</section>';}
export function textMetric(k,v){if(v==null)return '—';if(k==='sleep')return duration(v);if(k==='weight')return formatNum(v,1)+' kg';if(k==='water')return formatNum(v,2)+' L';return formatNum(v);}
export function trendChart(data,key,color=metricColor[key],target=null){
  const values=data.filter(p=>p.value!=null);
  if(!values.length)return empty('No '+key+' records in this period.');
  const w=600,h=210,l=48,r=16,t=14,b=35,W=w-l-r,H=h-t-b;
  let min=Math.min(...values.map(x=>x.value)),max=Math.max(...values.map(x=>x.value));
  if(target!=null){min=Math.min(min,target);max=Math.max(max,target);}
  if(key==='steps'||key==='water'||key==='sleep')min=0;
  if(min===max){min=Math.max(0,min-1);max+=1;}
  const pad=(max-min)*.08;max+=pad;if(key==='weight')min=Math.max(0,min-pad);
  const x=i=>l+(data.length===1?W/2:i/(data.length-1)*W), y=v=>t+H-(v-min)/(max-min)*H;
  const f=n=>Number(n.toFixed(1));
  const grid=Array.from({length:5},(_,i)=>{let val=min+(max-min)*(4-i)/4,yy=y(val);return '<line x1="'+l+'" y1="'+f(yy)+'" x2="'+(w-r)+'" y2="'+f(yy)+'" class="gridline"/><text x="'+(l-8)+'" y="'+f(yy+4)+'" text-anchor="end">'+(key==='steps'&&val>=1000?formatNum(val/1000,1)+'k':formatNum(val,1))+'</text>';}).join('');
  const labels=Array.from(new Set(Array.from({length:Math.min(data.length,6)},(_,i)=>Math.round(i*(data.length-1)/Math.max(1,Math.min(data.length,6)-1))))).map(i=>'<text x="'+f(x(i))+'" y="'+(h-9)+'" text-anchor="'+(i===0?'start':i===data.length-1?'end':'middle')+'">'+esc(dateLabel(data[i].date,{month:'short',day:'numeric'}))+'</text>').join('');
  let segments=[],current=[];
  data.forEach((p,i)=>{if(p.value==null){if(current.length)segments.push(current);current=[];}else current.push([f(x(i)),f(y(p.value)),p]);});if(current.length)segments.push(current);
  const area=segments.filter(s=>s.length>1).map(s=>'<path d="M '+s[0][0]+' '+(t+H)+' L '+s.map(p=>p[0]+' '+p[1]).join(' L ')+' L '+s.at(-1)[0]+' '+(t+H)+' Z" fill="'+color+'" opacity=".095"/>').join('');
  const lines=segments.map(s=>'<polyline points="'+s.map(p=>p[0]+','+p[1]).join(' ')+'" fill="none" stroke="'+color+'" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>').join('');
  const dots=segments.flat().map(p=>'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="'+(data.length>100?1.5:3)+'" fill="'+color+'"><title>'+esc(dateLabel(p[2].date)+': '+textMetric(key,p[2].value))+'</title></circle>').join('');
  const goal=target==null?'':'<line x1="'+l+'" y1="'+f(y(target))+'" x2="'+(w-r)+'" y2="'+f(y(target))+'" stroke="currentColor" stroke-opacity=".5" stroke-dasharray="5 5"/>';
  return '<div class="chart"><svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(key+' trend, '+values.length+' logged days')+'">'+grid+labels+goal+area+lines+dots+'</svg></div><div class="chart-caption"><span><i style="background:'+color+'"></i>'+esc(key[0].toUpperCase()+key.slice(1))+'</span>'+(target==null?'':'<span><i class="dashed"></i>Goal</span>')+'<span>'+values.length+' logged day'+(values.length===1?'':'s')+'</span></div>';
}
export function barChart(data,color=metricColor.steps,unit='',target=null){
  const vals=data.map(x=>x.value).filter(x=>x!=null);if(!vals.length)return empty('No records in this period.');
  const max=Math.max(1,...vals,target??0);
  return '<div class="bar-chart" role="img" aria-label="Bar chart, '+vals.length+' recorded values">'+data.map(d=>'<div class="bar-col"><div class="bar-track" title="'+esc(d.label+': '+(d.value==null?'Not logged':formatNum(d.value,2)+' '+unit))+'">'+(d.value==null?'<span class="bar-missing">—</span>':d.value<0?'<span class="bar-missing">'+esc(formatNum(d.value,2))+'</span>':'<div class="bar-value" style="height:'+Math.max(d.value?3:0,d.value/max*100)+'%;--bar:'+color+'"></div>')+'</div><small>'+esc(d.label)+'</small></div>').join('')+'</div>';
}
export function donut(categories,amount,currency){
  const positiveTotal=categories.reduce((total,c)=>total+Math.max(0,c.amount),0);
  if(!positiveTotal)return empty(amount<0?'Net refunds: '+money(-amount,currency):'No expenses with a positive net amount for this period.');
  let p=0;
  const stops=categories.map((c,i)=>{let start=p;p+=c.amount/positiveTotal*100;return pieColors[i%pieColors.length]+' '+start+'% '+p+'%';}).join(',');
  return '<div class="donut-layout"><div class="donut" style="background:conic-gradient('+stops+')"><div><strong>'+esc(money(amount,currency))+'</strong><small>Net expenses</small></div></div><div class="legend">'+categories.map((c,i)=>'<div class="legend-row"><i style="background:'+pieColors[i%pieColors.length]+'"></i><span>'+esc(c.category)+'</span><strong>'+esc(money(c.amount,currency))+'</strong><small>'+percent(c.amount,positiveTotal)+'%</small></div>').join('')+'</div></div>';
}
