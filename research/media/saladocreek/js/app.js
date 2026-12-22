(function(){
'use strict';
var D=window.DATA,$=function(s,r){return (r||document).querySelector(s)},$$=function(s,r){return [].slice.call((r||document).querySelectorAll(s))};
var calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
var W=D.b[0][1],S=D.b[0][0];

/* ---------- frames ---------- */
var F=[
 [1953,'t1953','USGS map','No Loop 1604 yet. A ranch road leaves Blanco, passes the Voelcker farm and runs on southwest. Another follows the west bank of the creek, close to today’s greenway.'],
 [1967,'t1967','USGS map','Loop 1604 arrives as a two-lane road. The ranch road past the farm is now labelled PRIVATE. The fine red dashes are fence lines.'],
 [1973,'t1973','USGS map, updated','The 1967 map brought up to date from air photos. Purple marks what was new.'],
 [1973,'a1973','air photo','The archive has no photo for the black corner.'],
 [1977,'a1977','air photo','Several frames stitched together. The lane crosses open pasture west of the farm.',1],
 [1981,'a1981','infrared photo','Infrared film shows living plants as red. Streets are filling in west of the farm, but the lane still crosses the pasture.'],
 [1992,'t1992','USGS map','Pink is built-up land. Loop 1604 is a divided highway and the ranch lane is still marked PRIVATE.'],
 [1996,'a1996','infrared photo','Voelcker Ranch Drive has replaced the pasture, and the western half of the lane is gone.',1],
 [2004,'a2004','infrared photo','North of 1604 there is still no road along the creek toward Medicine Wall.',1],
 [2008,'a2008','air photo','A fresh, bright cut now runs along the creek from 1604 to Medicine Wall.',1],
 [2010,'a2010','air photo','The first part of Hardberger Park opened this year. Cars and a work yard sit on the lane at the old farm.'],
 [2012,'a2012','air photo','The lane between Blanco and the farm is being turned into a trailhead.'],
 [2015,'a2015','air photo','The paved trail still stops at Huebner. North of there it is all dirt. The sharpest picture in the set.',1],
 [2018,'a2018','air photo','Apartments have gone up on the north side of 1604. South of it, a fresh cut along the creek looks like the paved trail being built.'],
 [2022,'a2022','air photo','The trail north of 1604 is open, and the highway itself is under construction.',1]
];
var P=[
 ['lane','Voelcker Lane',[29.56335,-98.5236],17,'The ranch road from Blanco to the farm. The city still lists this part as a street, 2,871 feet long.','lane',5],
 ['farm','Voelcker farm',[29.5637,-98.5283],17,'Max and Minnie Voelcker’s bungalow and dairy barn, from the 1920s. On the National Register of Historic Places since 2014.','land',12],
 ['stub','Where the lane was cut',[29.5627,-98.5297],17,'West of here the lane ran on across a pasture. By 1996 houses covered it.','lane',5],
 ['rock','Creek boundary',[29.5835,-98.5425],15.5,'Salado Creek is Shavano Park’s eastern edge. The land on that side came from the Stowers and then the Rogers ranch.','fences',1],
 ['planks','Plank bridges, 2016',[29.59758,-98.54136],16.5,'A rider photographed a cluster of low plank bridges here in December 2016. The pin is where the photo was placed online, so treat it as rough.','bikes',12],
 ['shack','Shack, approximate',[29.6041,-98.5458],16,'Archaeologists recorded a wood-frame shack somewhere in this stretch in 1990. By 2017 it had burned. The circle is deliberately loose.','shack',8],
 ['wall','Medicine Wall',[29.60345,-98.5538],17,'A limestone cliff, roughly 80 to 100 feet by climbers’ accounts. Now owned by the Texas Climbers Coalition.','wall',12],
 ['road','Medicine Wall Road',[29.6033,-98.5427],16.5,'The dirt road under 1604 and up the creek. It is missing in 2004 and freshly cut in 2008.','wall',9]
];

/* ---------- map ---------- */
var map=L.map('map',{zoomSnap:.25,zoomDelta:.5,minZoom:12.5,maxZoom:19,maxBounds:L.latLngBounds(D.b).pad(.25),scrollWheelZoom:false,zoomControl:false,fadeAnimation:!calm,zoomAnimation:!calm});
L.control.zoom({position:'topright'}).addTo(map);
map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>').addAttribution('Photos: TxGIO, USDA, TxDOT. Maps: USGS. Creek, trails © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>');
map.on('click focus',function(){map.scrollWheelZoom.enable()}); map.getContainer().addEventListener('mouseleave',function(){map.scrollWheelZoom.disable()});
map.createPane('hq').style.zIndex=210; map.createPane('dots').style.zIndex=420; map.getPane('dots').style.pointerEvents='none';
var moved=false;function fit(){map.options.zoomSnap=0;map.fitBounds(D.b,{animate:false});map.options.zoomSnap=.25}fit();
map.getContainer().addEventListener('pointerdown',function(){moved=true});

var cur=-1,base=null,hq=[],m=D.mid,B=D.b,Q=[[[m[0],B[0][1]],[B[1][0],m[1]]],[[m[0],m[1]],[B[1][0],B[1][1]]],[[B[0][0],B[0][1]],[m[0],m[1]]],[[B[0][0],m[1]],[m[0],B[1][1]]]];
function dropHQ(){hq.forEach(function(h){if(h)map.removeLayer(h)});hq=[]}
function sharp(){
  if(cur<0)return; if(!F[cur][4]||map.getZoom()<15.4){dropHQ();return}
  Q.forEach(function(q,i){ if(!hq[i]&&map.getBounds().intersects(q)) hq[i]=L.imageOverlay('media/saladocreek/img/map/'+F[cur][1]+'_q'+i+'.webp',q,{pane:'hq',alt:''}).addTo(map) });
}
map.on('moveend',sharp);

/* houses drawn on one canvas */
var H=D.h,Dots=L.Layer.extend({
 onAdd:function(){this.c=L.DomUtil.create('canvas','leaflet-zoom-hide',map.getPane('dots'));map.on('moveend resize',this.draw,this);this.draw()},
 onRemove:function(){this.c.remove();map.off('moveend resize',this.draw,this)},
 draw:function(){
  if(cur<0)return; var s=map.getSize(),r=Math.min(2,window.devicePixelRatio||1),c=this.c,g=c.getContext('2d'),o=map.containerPointToLayerPoint([0,0]);
  c.width=s.x*r;c.height=s.y*r;c.style.width=s.x+'px';c.style.height=s.y+'px';L.DomUtil.setPosition(c,o);g.scale(r,r);
  var y=F[cur][0],p=prev(cur),z=map.getZoom(),R=z<14.5?1.9:z<16?3:z<17.3?4.6:6.5;
  g.lineWidth=z<14.5?.6:1.2;
  [0,1].forEach(function(pass){ g.fillStyle=pass?'#d6127e':'#fff'; g.strokeStyle=pass?'#fff':'#13242e';
   for(var i=0;i<H.length;i+=4){ if(H[i]>y)break; if((H[i]>p)!==!!pass)continue;
    var q=map.latLngToContainerPoint([S+H[i+2]/1e5,W+H[i+1]/1e5]); if(q.x<-9||q.y<-9||q.x>s.x+9||q.y>s.y+9)continue;
    g.beginPath();g.arc(q.x,q.y,R,0,6.283);g.fill();g.stroke(); } });
 }});
function prev(i){var y=F[i][0];while(i>=0&&F[i][0]===y)i--;return i<0?0:F[i][0]}
function count(y){var n=0;for(var i=0;i<H.length;i+=4)if(H[i]<=y)n++;return n}
var dots=new Dots();

var ln=function(a,o){return L.featureGroup(a.map(function(l){return L.featureGroup([L.polyline(l,{color:o.halo||'#fff',weight:o.w+3,opacity:.75,interactive:false}),L.polyline(l,{color:o.c,weight:o.w,dashArray:o.d,interactive:false})])}))};
var over={houses:dots,
 fence:ln(D.fence,{c:'#c22a12',w:2.5,d:'9 6'}),
 lane67:ln([D.lane67],{c:'#8a3ffc',w:4}),
 trail:L.featureGroup([ln(D.trailS,{c:'#13242e',w:3}),ln(D.trailN,{c:'#13242e',w:3})]),
 creek:ln(D.creek,{c:'#1597c4',w:3}),
 dirt:ln(D.dirt,{c:'#e08600',w:3,d:'7 5'}),
 ride:ln(D.ride,{c:'#1c8a3c',w:2.5}),
 lots:ln(D.lots,{c:'#ffd400',w:1.5,halo:'#13242e'}),
 surv:ln(D.surv,{c:'#8f4514',w:4}),
 pins:L.featureGroup()};
P.forEach(function(p){
  if(p[0]==='shack')L.circle(p[2],{radius:300,color:'#d6127e',weight:2.5,dashArray:'6 6',fillOpacity:.08,interactive:false}).addTo(over.pins);
  p.m=L.marker(p[2],{title:p[1],alt:p[1],keyboard:true,icon:L.divIcon({className:'',iconSize:[0,0],html:'<span class="pin"><b>'+p[1]+'</b></span>'})})
   .bindPopup('<h3>'+p[1]+'</h3><p>'+p[4]+'</p><a href="#'+p[5]+'">Read what the records say</a>',{maxWidth:270,offset:[0,-4]}).addTo(over.pins);
});
L.polyline(D.wall[0],{color:'#d6127e',weight:6,interactive:false}).addTo(over.pins);
/* labels that would collide shrink to a dot */
var rank=['wall','lane','rock','shack','planks','stub','farm','road'];
function tidy(){var kept=[];rank.forEach(function(id){var p=P.filter(function(x){return x[0]===id})[0],e=p.m.getElement();if(!e)return;var a=$('.pin',e),b=$('b',a);a.classList.remove('dot');var q=map.latLngToContainerPoint(p[2]),w=b.offsetWidth/2+4,r=[q.x-w,q.y-46,q.x+w,q.y+4];
  var hit=kept.some(function(k){return r[0]<k[2]&&r[2]>k[0]&&r[1]<k[3]&&r[3]>k[1]});if(hit)a.classList.add('dot');else kept.push(r)})}
map.on('zoomend moveend',tidy);
$$('[data-layer]').forEach(function(c){var k=c.dataset.layer,f=function(){c.checked?over[k].addTo(map):map.removeLayer(over[k]);note();tidy()};c.addEventListener('change',f)});
function layer(k,on){var c=$('[data-layer='+k+']');if(c.checked!==on){c.checked=on;c.dispatchEvent(new Event('change'))}}

var sl=$('#yr');sl.max=F.length-1;
function note(){ if(cur<0)return; var y=F[cur][0],p=prev(cur),n=count(y),e=$('#hn');
  e.textContent=n.toLocaleString('en-US')+' built by '+y+(p?', '+(n-count(p)).toLocaleString('en-US')+' since '+p+' in pink':'') }
function show(i){
  i=Math.max(0,Math.min(F.length-1,i)); if(i===cur)return; cur=i; var f=F[i],old=base; dropHQ();
  sl.value=i; sl.setAttribute('aria-valuetext',f[0]+', '+f[2]); $('#yv').textContent=f[0]; $('#yk').textContent=f[2]; $('#yc').textContent=f[3];
  var n=L.imageOverlay('media/saladocreek/img/map/'+f[1]+'.webp',D.b,{alt:f[0]+' '+f[2]+' of the creek corridor'}); base=n;
  n.once('load',function(){ if(old)map.removeLayer(old); if(base===n)sharp(); }); n.once('error',function(){if(old)map.removeLayer(old)}); n.addTo(map);
  if(map.hasLayer(dots))dots.draw(); note();
  [i+1,i-1].forEach(function(k){if(F[k]){var im=new Image();im.src='media/saladocreek/img/map/'+F[k][1]+'.webp'}});
}
sl.addEventListener('input',function(){stop();show(+sl.value)});
$('#back').onclick=function(){stop();show(cur-1)}; $('#fwd').onclick=function(){stop();show(cur+1)};
var t=null,pb=$('#play');
function stop(){clearInterval(t);t=null;pb.textContent='Play through the years';pb.setAttribute('aria-pressed','false')}
pb.onclick=function(){ if(t){stop();return} if(cur===F.length-1)show(0); pb.textContent='Pause';pb.setAttribute('aria-pressed','true'); t=setInterval(function(){cur>=F.length-1?stop():show(cur+1)},1900) };
function go(id,open,frame,zoom){moved=true;var p=P.filter(function(x){return x[0]===id})[0];stop();map.closePopup();show(frame==null?p[6]:frame);layer('pins',true);
  var z=zoom||p[3],pop=function(){if(open)p.m.openPopup()};
  if(calm||(map.getZoom()===z&&map.getCenter().distanceTo(p[2])<3)){map.setView(p[2],z,{animate:false});pop()}
  else{map.once('moveend',function(){setTimeout(pop,60)});map.flyTo(p[2],z,{duration:1.1})}}
$('.places').innerHTML=P.map(function(p){return '<li><button type="button" data-go="'+p[0]+'">'+p[1]+'</button></li>'}).join('');
document.addEventListener('click',function(e){var b=e.target.closest('[data-go]');if(!b)return;
  if(!b.closest('.places')){var want=(b.dataset.layers||'').split(' ');['houses','fence','lane67','dirt','ride','lots','surv'].forEach(function(k){layer(k,want.indexOf(k)>=0)})}
  go(b.dataset.go,!b.dataset.quiet,b.dataset.frame?+b.dataset.frame:null,+b.dataset.zoom||0);
  if(!b.closest('.places')||innerWidth<900)$('#map').scrollIntoView({behavior:calm?'auto':'smooth',block:'center'})});
$$('[data-layer]').forEach(function(c){if(c.checked)over[c.dataset.layer].addTo(map)});
show(1);tidy();if(document.fonts&&document.fonts.ready)document.fonts.ready.then(tidy);
new ResizeObserver(function(){map.invalidateSize({animate:false});if(!moved)fit()}).observe($('#map'));

/* ---------- before and after ---------- */
var BB={lane:[-98.5345,29.5610,-98.5170,29.5723],wall:[-98.5575,29.5975,-98.5365,29.6111],mw:[-98.55,29.6015,-98.5395,29.606],bend:[-98.5560,29.5841,-98.5420,29.5930]};
$$('.cmp').forEach(function(el){
  var k=el.dataset.k,ys=el.dataset.years.split(' '),bb=BB[k],st=document.createElement('div');st.className='stage';st.style.aspectRatio=el.dataset.ar;
  st.innerHTML='<img class="l" alt=""><img class="r" alt=""><span class="bar"></span><span class="yl a"></span><span class="yl b"></span>'+(JSON.parse(el.dataset.labels||'[]')).map(function(l){return '<span class="lab" style="left:'+((l[2]-bb[0])/(bb[2]-bb[0])*100)+'%;top:'+((bb[3]-l[1])/(bb[3]-bb[1])*100)+'%">'+l[0]+'</span>'}).join('');
  var opt=function(v){return ys.map(function(y){return '<option'+(y===v?' selected':'')+'>'+y+'</option>'}).join('')},pk=document.createElement('div');pk.className='pick';
  pk.innerHTML='<label>Left <select>'+opt(el.dataset.a)+'</select></label><label>Right <select>'+opt(el.dataset.b)+'</select></label>';
  var rg=document.createElement('input');rg.type='range';rg.min=0;rg.max=100;rg.value=50;rg.setAttribute('aria-label','Move the dividing line between the two years');
  el.insertBefore(pk,el.firstChild);el.insertBefore(rg,pk);el.insertBefore(st,rg);
  var s=$$('select',pk),set=function(x){x=Math.max(0,Math.min(100,x));st.style.setProperty('--x',x+'%');rg.value=x};
  var up=function(){['l','r'].forEach(function(c,i){var im=$('img.'+c,st);im.src='media/saladocreek/img/cmp/'+k+s[i].value+'.webp';im.alt=el.dataset.what+' in '+s[i].value;$('.yl.'+(i?'b':'a'),st).textContent=s[i].value})};
  s.forEach(function(x){x.onchange=up});rg.oninput=function(){set(+rg.value)};
  var mv=function(e){var b=st.getBoundingClientRect();set((e.clientX-b.left)/b.width*100)},dn=false;
  st.addEventListener('pointerdown',function(e){dn=true;st.setPointerCapture(e.pointerId);mv(e)});st.addEventListener('pointermove',function(e){if(dn)mv(e)});['pointerup','pointercancel'].forEach(function(n){st.addEventListener(n,function(){dn=false})});
  up();set(+el.dataset.x||50);
});
$$('.flip').forEach(function(el){var bs=$$('.tabs button',el),im=$('img',el),cp=$('figcaption',el);bs.forEach(function(b){b.onclick=function(){bs.forEach(function(x){x.setAttribute('aria-pressed',x===b)});im.src=b.dataset.src;im.alt=b.dataset.alt;cp.textContent=b.dataset.cap}})});

/* ---------- column charts ---------- */
function cols(el,rows,o){ // rows: [label,value,tip]
  var w=Math.max(320,Math.round(el.clientWidth)),h=o.h||280,L0=o.left||46,Bt=28,T=26,n=rows.length,iw=w-L0-4,step=iw/n,bw=Math.max(2,Math.min(24,step-2)),mx=Math.max.apply(0,rows.map(function(r){return r[1]||0})),tick=o.tick(mx),top=Math.ceil(mx/tick)*tick,Y=function(v){return T+(h-T-Bt)*(1-v/top)},s='';
  for(var v=0;v<=top;v+=tick)s+='<line class="gr" x1="'+L0+'" x2="'+w+'" y1="'+Y(v)+'" y2="'+Y(v)+'"/><text x="'+(L0-8)+'" y="'+(Y(v)+5)+'" text-anchor="end">'+v.toLocaleString('en-US')+'</text>';
  var every=o.every,lastx=-99;
  rows.forEach(function(r,i){var x=L0+i*step+(step-bw)/2,y=Y(r[1]||0),b=Y(0),rad=Math.min(4,bw/2,b-y);
    s+='<g class="b" data-i="'+i+'"><rect class="hit" x="'+(L0+i*step)+'" y="'+T+'" width="'+step+'" height="'+(h-T-Bt)+'"/>'+(r[1]?'<path class="bx" d="M'+x+' '+b+'V'+(y+rad)+'Q'+x+' '+y+' '+(x+rad)+' '+y+'H'+(x+bw-rad)+'Q'+(x+bw)+' '+y+' '+(x+bw)+' '+(y+rad)+'V'+b+'Z"/>':'')+'</g>';
    if(r[0]%every===0&&x-lastx>40){s+='<text x="'+(x+bw/2)+'" y="'+(h-6)+'" text-anchor="middle">'+r[0]+'</text>';lastx=x}
    if(o.label&&o.label(r))s+='<text class="dl" x="'+Math.min(w-4,x+bw/2)+'" y="'+(y-7)+'" text-anchor="'+(x>w-60?'end':'middle')+'">'+o.label(r)+'</text>'});
  el.innerHTML='<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+o.alt+'">'+s+'</svg><div class="tip"></div>';
  var tp=$('.tip',el),off=function(){tp.classList.remove('on');$$('g.on',el).forEach(function(g){g.classList.remove('on')})};
  var at=function(e){var g=e.target.closest('g.b');off();if(!g)return;var i=+g.dataset.i,r=rows[i];g.classList.add('on');tp.textContent=r[2];tp.style.left=Math.max(tp.offsetWidth/2,Math.min(w-tp.offsetWidth/2,L0+(i+.5)*step))+'px';tp.style.top=(Y(r[1]||0)-10)+'px';tp.classList.add('on')};
  el.onpointermove=at;el.onpointerdown=at;el.onpointerleave=off;
}
var nice=function(m){var p=Math.pow(10,Math.floor(Math.log10(m||1)));return Math.max(1,m/p<2?p/2:m/p<5?p:p*2)};
var by={};D.q410.forEach(function(r){var y=+r[0].slice(0,4),q=r[1];if(!by[y]||by[y][1]<q)by[y]=r});
var MO='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' '),dt=function(s){var a=s.split('-');return (+a[2]?MO[a[1]-1]+' '+(+a[2])+', ':MO[a[1]-1]+' ')+a[0]};
var fl=[];for(var y=1960;y<=2025;y++)fl.push([y,by[y]?by[y][1]:0,by[y]?dt(by[y][0])+': '+by[y][1].toLocaleString('en-US')+' cubic feet per second':y+': no annual peak recorded that year']);
var row=function(a){return '<tr>'+a.map(function(c,i){return '<td'+(i?' class="num"':'')+'>'+c+'</td>'}).join('')+'</tr>'};
$('#ft').innerHTML=D.q410.slice().sort(function(a,b){return b[1]-a[1]}).slice(0,12).map(function(r){return row([dt(r[0]),r[1].toLocaleString('en-US')])}).join('');
$('#fb').innerHTML=D.qbl.slice().sort(function(a,b){return b[1]-a[1]}).slice(0,6).map(function(r){return row([dt(r[0]),r[1].toLocaleString('en-US')])}).join('');
var hs=$('#hood');hs.innerHTML='<option value="-1">Whole corridor</option>'+D.nb.map(function(n,i){return [n.n,i]}).sort().map(function(n){return '<option value="'+n[1]+'">'+n[0]+'</option>'}).join('');
function houses(){var g=+hs.value,c={},tot=0;for(var i=0;i<H.length;i+=4)if(g<0||H[i+3]===g){c[H[i]]=(c[H[i]]||0)+1;tot++}var r=[];for(var y=1950;y<=2025;y++)r.push([y,c[y]||0,y+': '+(c[y]||0).toLocaleString('en-US')+(c[y]===1?' building':' buildings')]);
  cols($('#hc'),r,{every:10,tick:nice,alt:'Buildings standing today by the year they were built',h:300});$('#ht').textContent=tot.toLocaleString('en-US')+' buildings with a recorded year.'}
hs.onchange=houses;
$('#nt').innerHTML=D.nb.slice().sort(function(a,b){return a.m-b.m}).map(function(n){return '<tr><td>'+n.n+'</td><td class="num">'+n.f+'</td><td class="num">'+n.m+'</td><td class="num">'+n.p90+'</td><td class="num">'+n.c.toLocaleString('en-US')+'</td></tr>'}).join('');
function charts(){cols($('#fc'),fl,{every:10,tick:function(){return 20000},left:58,alt:'Highest flow each year on Salado Creek at Loop 410',h:300,label:function(r){return r[1]>40000?String(r[0]):''}});houses()}
charts();var lw=innerWidth;addEventListener('resize',function(){if(innerWidth!==lw){lw=innerWidth;charts()}});

/* ---------- library and pictures ---------- */
var fb=$$('#filters button');fb.forEach(function(b){b.onclick=function(){fb.forEach(function(x){x.setAttribute('aria-pressed',x===b)});$$('.lib li').forEach(function(l){l.hidden=b.dataset.f!=='All'&&l.dataset.t!==b.dataset.f})}});
$$('.lib li').forEach(function(l){var s=document.createElement('span');s.textContent=l.dataset.t;l.insertBefore(s,l.firstChild)});
var dg=$('dialog');$$('[data-big]').forEach(function(b){b.onclick=function(){$('img',dg).src=$('img',b).getAttribute('src');$('img',dg).alt=$('img',b).alt;$('p',dg).innerHTML=$('figcaption',b.closest('figure')).innerHTML;dg.showModal()}});
$('button',dg).onclick=function(){dg.close()};dg.onclick=function(e){if(e.target===dg)dg.close()};
var nv=$$('nav a'),io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting)nv.forEach(function(a){var on=a.hash==='#'+e.target.id;on?a.setAttribute('aria-current','true'):a.removeAttribute('aria-current');if(on){var u=a.closest('ul');u.scrollLeft=a.offsetLeft-u.clientWidth/2+a.offsetWidth/2}})})},{rootMargin:'-30% 0px -65% 0px'});
$$('main>section').forEach(function(s){io.observe(s)});
})();
