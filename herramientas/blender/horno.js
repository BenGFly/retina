// Hornea color y rugosidad de todo lo visible a los vértices, en un solo atlas. Solo sobre la copia.
const s=C.scene;const t0=Date.now();if(D.filepath.indexOf('copia')<0)throw new Error('no es la copia: '+D.filepath);
const ver=f=>{s.frame_set(f);return new Set([...D.objects].filter(o=>o.type==='MESH'&&!o.hide_render&&o.data.polygons.length>0).map(o=>o.name));};
const V=params.f.map(ver);const todos=[...new Set(V.flatMap(x=>[...x]))];
if(params.lista)return{n:V.map(x=>x.size),dif:todos.filter(n=>!V.every(x=>x.has(n))),anim:todos.filter(n=>{const a=D.objects.get(n).animation_data;return a&&a.action})};
s.frame_set(params.f[0]);const pr=m=>[...m.node_tree.nodes].find(n=>n.bl_idname==='ShaderNodeBsdfPrincipled');
const ob=[...V[0]].map(n=>D.objects.get(n)).filter(o=>[...o.material_slots].some(x=>x.material&&pr(x.material)));
const vistos=new Set(),L=[];for(const o of ob){if(vistos.has(o.data.name))continue;vistos.add(o.data.name);if(params.solo&&!params.solo.includes(o.name))continue;L.push(o);}
s.cycles.samples=params.spp||2;s.cycles.use_denoising=false;s.render.bake.use_clear=true;s.render.use_persistent_data=true;
// Copias sin huesos ni expresiones, unidas en una sola malla; 'oid' recuerda de qué vértice sale cada uno
let tv=0;const G=[],dups=[];for(const x of D.objects)if(x.select_get())x.select_set(false);
for(const o of L){const n=o.data.vertices.length,d=o.copy();d.data=o.data.copy();d.name='horno_'+o.name;s.collection.objects.link(d);d.animation_data_clear();if(d.data.shape_keys)d.shape_key_clear();for(const m of [...d.modifiers])d.modifiers.remove(m);const mw=o.matrix_world.copy();d.parent=null;if(params.separa){mw[0][3]+=5*G.length;}/* cada pieza lejos de las demás: el óxido depende de los huecos */d.matrix_world=mw;d.hide_render=false;d.hide_viewport=false;d.hide_select=false;
 const at=d.data.attributes.new('oid','INT','POINT'),v=new Int32Array(n);for(let i=0;i<n;i++)v[i]=tv+i;d.data.attributes.get('oid').data.foreach_set('value',v);G.push({o,me:o.data,n,ini:tv});tv+=n;d.select_set(true);dups.push(d);}
C.view_layer.objects.active=dups[0];const tj=Date.now();bpy.ops.object.join();if(params.separa){bpy.ops.object.mode_set({mode:'EDIT'});bpy.ops.mesh.select_all({action:'SELECT'});bpy.ops.mesh.normals_make_consistent({inside:false});bpy.ops.object.mode_set({mode:'OBJECT'});}const U=C.view_layer.objects.active,me=U.data;if(params.solo&&L[0]['pupil']!==undefined)U['pupil']=L[0]['pupil'];
const tot=me.polygons.length,nl=me.loops.length,ls=new Int32Array(tot),lt=new Int32Array(tot),lv=new Int32Array(nl),oid=new Int32Array(me.vertices.length);me.polygons.foreach_get('loop_start',ls);me.polygons.foreach_get('loop_total',lt);me.loops.foreach_get('vertex_index',lv);me.attributes.get('oid').data.foreach_get('value',oid);
const cw=Math.ceil(Math.sqrt(tot)),W=2*cw,CX=[.45,1.55,1.55,.45],CY=[.45,.45,1.55,1.55];
{const uv=new Float32Array(nl*2);for(let p=0;p<tot;p++){const x=2*(p%cw),y=2*Math.floor(p/cw),a=ls[p],k=lt[p];for(let q=0;q<k;q++){const h=q<4?q:3;uv[2*(a+q)]=(x+CX[h])/W;uv[2*(a+q)+1]=(y+CY[h])/W;}}
 me.uv_layers.new({name:'horno'});const ul=me.uv_layers.get('horno');ul.data.foreach_set('uv',uv);me.uv_layers.active=ul;}
const img=D.images.new('horno',W,W,{float_buffer:true});img.colorspace_settings.name='Non-Color';
const mats=[...new Set([U].flatMap(o=>[...o.material_slots].map(x=>x.material&&x.material.name).filter(Boolean)))].map(n=>D.materials.get(n));
const cable=(m,sock)=>{const nt=m.node_tree,p=pr(m);const n=nt.nodes.new('ShaderNodeTexImage');n.image=img;nt.nodes.active=n;if(!p)return()=>nt.nodes.remove(n);const out=[...nt.nodes].find(n=>n.bl_idname==='ShaderNodeOutputMaterial'&&n.is_active_output);const i=p.inputs.get(sock);const e=nt.nodes.new('ShaderNodeEmission');const ant=out.inputs.get('Surface').links[0].from_node.name,ants=out.inputs.get('Surface').links[0].from_socket.name;
 if(i.is_linked)nt.links.new(i.links[0].from_socket,e.inputs.get('Color'));else{const v=i.default_value;e.inputs.get('Color').default_value=typeof v==='number'?[v,v,v,1]:[...v];}
 nt.links.new(e.outputs.get('Emission'),out.inputs.get('Surface'));return()=>{nt.links.new(nt.nodes.get(ant).outputs.get(ants),out.inputs.get('Surface'));nt.nodes.remove(e);nt.nodes.remove(n);};};
const tr=[],V4=new Float32Array(tv*4);
for(const sock of ['Base Color','Roughness']){const t=Date.now();const des=mats.map(m=>cable(m,sock));
 bpy.ops.object.bake({type:'EMIT',target:'IMAGE_TEXTURES',save_mode:'INTERNAL',margin:1});des.forEach(f=>f());
 const px=new Float32Array(W*W*4);img.pixels.foreach_get(px);
 const R=sock==='Roughness',cu=new Uint16Array(tv),ro=R?new Float32Array(tv):null;
 for(let p=0;p<tot;p++){const x=2*(p%cw),y=2*Math.floor(p/cw),a=ls[p],k=Math.min(4,lt[p]);for(let q=0;q<k;q++){const i=4*((y+(q>>1))*W+x+(q===1||q===2?1:0)),o=oid[lv[a+q]];if(R)ro[o]+=px[i];else{V4[4*o]+=px[i];V4[4*o+1]+=px[i+1];V4[4*o+2]+=px[i+2];}cu[o]++;}}
 for(let o=0;o<tv;o++){const d=cu[o]||1;if(R)V4[4*o+3]=ro[o]/d;else{V4[4*o]/=d;V4[4*o+1]/=d;V4[4*o+2]/=d;}}
 tr.push(Date.now()-t);}
D.objects.remove(U);D.meshes.remove(me);
const r=[];for(const g of G){const v=V4.subarray(4*g.ini,4*(g.ini+g.n)).slice();{const a=g.me.color_attributes.get('bk');if(a)g.me.color_attributes.remove(a);}g.me.color_attributes.new('bk','FLOAT_COLOR','POINT');g.me.color_attributes.get('bk').data.foreach_set('color',v);g.me.color_attributes.active_color=g.me.color_attributes.get('bk');
 const m=[0,0,0,0];for(let i=0;i<g.n;i+=7)for(let q=0;q<4;q++)m[q]+=v[4*i+q]*7/g.n;r.push([g.o.name,...m.map(x=>+x.toFixed(2))].join(' '));}
D.images.remove(img);if(params.sal)await ba.session.save({path:params.sal});
return{W,tot,tv,tr,tj:Date.now()-tj,ms:Date.now()-t0,r:r.slice(0,70)};
