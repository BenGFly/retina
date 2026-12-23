// El formato GLB no sabe que un objeto aparece o desaparece: se apunta en la lista de cámaras, una línea `ve <objeto> 189-245 ...` por cada uno.
const s=C.scene,V=new Map(),todos=[...D.objects].filter(o=>o.type==='MESH'&&o.data.polygons.length);let n=0;
for(let f=params.a;f<=params.b;f++){s.frame_set(f);n++;for(const o of todos)if(!(o['como']?D.objects.get(o['como']):o).hide_render&&!(f>o['fin'])){let v=V.get(o.name);if(!v)V.set(o.name,v=[]);v.push(f);}}
const L=[];for(const [nom,v] of V){D.objects.get(nom)['vis']=1;/* para que x_glb.js lo exporte aunque ahora no se vea */if(v.length===n)continue;if(/\s/.test(nom))throw new Error('nombre con espacios: '+nom);
 const t=[];for(const f of v){const u=t[t.length-1];if(u&&u[1]===f-1)u[1]=f;else t.push([f,f]);}L.push('ve '+nom+' '+t.map(x=>x.join('-')).join(' '));}
fs.write(params.sal,fs.read(params.sal).trimEnd()+'\n'+L.join('\n')+'\n');return{n:V.size,L:L.slice(0,60),cuantos:L.length};
