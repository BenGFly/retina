// Una línea por fotograma: cuál, qué cámara manda, apertura (0 = todo enfocado) y distancia de foco en metros.
// Otra cuando cambia la pupila, `pupila <fotograma> <abertura>`.
// Y otra por cada nube de polvo que se ve: `humo <nombre> <fotograma>`, base y medidas de su caja, y sus R, H, Q y T de ese momento.
const s=C.scene,dg=()=>C.evaluated_depsgraph_get(),M=[...s.timeline_markers].filter(m=>m.camera).map(m=>[m.frame,m.camera.name]).sort((a,b)=>a[0]-b[0]);const L=[],H=[],r={};let pu=null;
for(let f=params.a;f<=params.b;f++){s.frame_set(f);const n=M.filter(m=>m[0]<=f).pop()[1],c=D.objects.get(n).evaluated_get(dg()).data,d=c.dof;if(d.focus_object)throw new Error(n+' enfoca un objeto');
 L.push([f,n,d.use_dof?+d.aperture_fstop.toFixed(3):0,+d.focus_distance.toFixed(5)].join(' '));r[n]=(r[n]||0)+1;
 {const v=+D.objects.get('Eye_Ball.L').evaluated_get(dg())['pupil'].toFixed(4);if(v!==pu){pu=v;H.push('pupila '+f+' '+v);}}
 for(const o of D.objects)if(o.name.startsWith('Polvo_')&&!o.hide_render)H.push(['humo',o.name,f,...[...o.location,...o.dimensions,o['R'],o['H'],o['Q'],o['T']].map(x=>+x.toFixed(5))].join(' '));}
fs.write(params.sal,[...L,...H].join('\n')+'\n');return{n:L.length,humo:H.length,cy:[s.cycles.max_bounces,s.cycles.volume_bounces,s.cycles.diffuse_bounces,s.cycles.sample_clamp_indirect],r,uno:L[0],fin:L[L.length-1],exp:s.view_settings.exposure,anim:s.animation_data&&s.animation_data.action&&s.animation_data.action.name};
