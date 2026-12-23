// El formato GLB no lleva curvas que se mueven punto a punto (la lengua): se convierten en mallas. Los textos del título tampoco viajan, pero solo salen en su plano.
// Lo que cambia de forma lleva una forma por fotograma; entre dos fotogramas va en línea recta de una a otra. Va antes de simple.js.
const s=C.scene,r=[],lin=h=>[0,2,4].map(i=>{const x=parseInt(h.slice(i,i+2),16)/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}),mix=(t,a,b)=>a.map((x,i)=>x+(b[i]-x)*t);
// Color y rugosidad por vértice de los materiales que no pasan por el horno: el dibujo medio de sus nodos
const COLOR={Tongue:(u,v)=>{const ca=Math.cos(v*2*Math.PI),n=.5+.22*Math.sin(u*61+3*Math.sin(v*6.28+u*23))+.12*Math.sin(u*173+ca*4),t=Math.min(1,Math.max(0,(ca-.2)/.8));return[...mix(.25*t*t*(3-2*t),mix(.1,mix(n,lin('b23c3a'),lin('dd7f72')),lin('7e2030')),lin('eba99a')),.25];}};
for(const o of [...D.objects]){if(o.type!=='CURVE')continue;const F=[];for(let f=params.a;f<=params.b;f++){s.frame_set(f);if(!o.hide_render)F.push(f);}if(!F.length)continue;
 const a=F[0],b=Math.min(params.b,F[F.length-1]+1),P=[];let me=null,nv=0,nada=0;
 for(let f=a;f<=b;f++){s.frame_set(f);const ev=o.evaluated_get(C.evaluated_depsgraph_get()),m=ev.to_mesh(),v=new Float32Array(m.vertices.length*3);m.vertices.foreach_get('co',v);
  if(!me){me=D.meshes.new_from_object(ev);nv=m.vertices.length;}if(m.vertices.length!==nv){ev.to_mesh_clear();if(o.hide_render)break;if(f===F[F.length-1]){/* al recogerse del todo se queda en un punto: hacia ahí va en el fotograma anterior, y este ya no se dibuja */nada=f;const c=o.data.splines[0].points[0].co,w=o.matrix_world,q=[0,1,2].map(k=>w[k][0]*c[0]+w[k][1]*c[1]+w[k][2]*c[2]+w[k][3]),z=new Float32Array(nv*3);for(let i=0;i<z.length;i++)z[i]=q[i%3];P.push([f,z]);break;}throw new Error(`${o.name}: cambia de número de puntos en el fotograma ${f}`);}
  const M=[...o.matrix_world].map(q=>[...q]);for(let i=0;i<v.length;i+=3){const p=[v[i],v[i+1],v[i+2]];for(let k=0;k<3;k++)v[i+k]=M[k][0]*p[0]+M[k][1]*p[1]+M[k][2]*p[2]+M[k][3];}P.push([f,v]);ev.to_mesh_clear();}
 const quieta=P.every(([,v])=>v.every((x,i)=>Math.abs(x-P[0][1][i])<1e-6)),n=o.name+'_Malla';me.name=n;me.vertices.foreach_set('co',P[0][1]);me.update();const x=D.objects.new(n,me);s.collection.objects.link(x);x['como']=o.name;x['fin']=nada?nada-1:F[F.length-1];
 if(!me.materials.length)for(const k of o.material_slots)me.materials.append(k.material);
 const mat=o.material_slots[0]?.material?.name;if(COLOR[mat]&&me.uv_layers.length){const uv=me.uv_layers[0].uv,li=new Int32Array(me.loops.length),uu=new Float32Array(me.loops.length*2),c=new Float32Array(nv*4);me.loops.foreach_get('vertex_index',li);uv.foreach_get('vector',uu);for(let i=0;i<li.length;i++)c.set(COLOR[mat](uu[2*i],uu[2*i+1]),4*li[i]);
  me.color_attributes.new('bk','FLOAT_COLOR','POINT');me.color_attributes.get('bk').data.foreach_set('color',c);me.color_attributes.active_color=me.color_attributes.get('bk');}
 if(!quieta){x.shape_key_add({name:'Basis'});for(const [f,v] of P.slice(1)){const k=x.shape_key_add({name:'f'+f});k.data.foreach_set('co',v);for(const [q,w] of [[f-1,0],[f,1],[f+1,0]])if(w||q<=P[P.length-1][0]){k.value=w;k.keyframe_insert('value',{frame:q});}}
  const ac=me.shape_keys.animation_data.action;for(const l of ac.layers)for(const t of l.strips)for(const cb of t.channelbags)for(const fc of cb.fcurves)for(const k of fc.keyframe_points)k.interpolation='LINEAR';}
 r.push(`${n} ${nv} puntos, ${quieta?'quieta':P.length+' formas'}, ${F[0]}-${x['fin']}`);}
return r;
