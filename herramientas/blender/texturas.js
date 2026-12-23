// Hornea color, rugosidad+metal y relieve de unas piezas a imágenes (un atlas por grupo). Va después de horno.js y antes de simple.js.
//   Opciones: separa (aleja las piezas entre sí), opaca (nodo que da la opacidad: va al alfa del color), reusa (carga los PNG ya hechos)
//   {"nom":"ropa","tam":4096,"hueco":0.002,"obs":["Cloth_Vest",...]}   Deja en cada pieza las coordenadas 'tex' y las imágenes tex_<nom>_{color,datos,normal}.
const s=C.scene,t0=Date.now(),tr={};if(!/copia/.test(D.filepath))throw new Error('no es la copia: '+D.filepath);
s.render.engine='CYCLES';s.cycles.device='GPU';s.cycles.samples=params.spp||4;s.cycles.use_denoising=false;s.render.use_persistent_data=true;s.render.bake.use_clear=true;s.frame_set(params.f||200);
const pr=m=>[...m.node_tree.nodes].find(n=>n.bl_idname==='ShaderNodeBsdfPrincipled');
for(const x of D.objects)if(x.select_get())x.select_set(false);
let ini=0;const G=[];
for(const nom of params.obs){const o=D.objects.get(nom),n=o.data.loops.length,d=o.copy();d.data=o.data.copy();d.name='tex_'+nom;s.collection.objects.link(d);d.animation_data_clear();if(d.data.shape_keys)d.shape_key_clear();for(const m of [...d.modifiers])d.modifiers.remove(m);const mw=o.matrix_world.copy();d.parent=null;if(params.separa)mw[0][3]+=5*G.length;/* lejos unas de otras: el óxido depende de los huecos */d.matrix_world=mw;d.hide_render=false;d.hide_viewport=false;d.hide_select=false;
 d.data.attributes.new('lid','INT','CORNER');const v=new Int32Array(n);for(let i=0;i<n;i++)v[i]=ini+i;d.data.attributes.get('lid').data.foreach_set('value',v);G.push({o,n,ini});ini+=n;d.select_set(true);if(G.length===1)C.view_layer.objects.active=d;}
if(G.length>1)bpy.ops.object.join();const U=C.view_layer.objects.active,me=U.data;
const antes=me.uv_layers.active?.name??null;me.uv_layers.new({name:'tex'});me.uv_layers.active=me.uv_layers.get('tex');
let t=Date.now();bpy.ops.object.mode_set({mode:'EDIT'});bpy.ops.mesh.select_all({action:'SELECT'});bpy.ops.uv.smart_project({angle_limit:1.15,island_margin:params.hueco??.002});bpy.ops.object.mode_set({mode:'OBJECT'});tr.despliega=Date.now()-t;
const uv=new Float32Array(ini*2),lid=new Int32Array(ini);me.uv_layers.get('tex').data.foreach_get('uv',uv);me.attributes.get('lid').data.foreach_get('value',lid);
/* lo demás no influye y hace que cada pasada tarde medio minuto */const ocultos=[];for(const x of D.objects)if(x.name!==U.name&&!x.hide_render&&(x.type==='MESH'||x.type==='CURVE')){x.hide_render=true;ocultos.push(x.name);}
let a=0;{const ls=new Int32Array(me.polygons.length),lt=new Int32Array(me.polygons.length);me.polygons.foreach_get('loop_start',ls);me.polygons.foreach_get('loop_total',lt);for(let p=0;p<ls.length;p++){let q=0;for(let k=0;k<lt[p];k++){const i=ls[p]+k,j=ls[p]+(k+1)%lt[p];q+=uv[2*i]*uv[2*j+1]-uv[2*j]*uv[2*i+1];}a+=Math.abs(q)/2;}}
const mats=[...new Set([...U.material_slots].map(x=>x.material&&x.material.name).filter(Boolean))].map(n=>D.materials.get(n));
const hornea=async(que,cs)=>{const nom=`tex_${params.nom}_${que}`;const ant=D.images.get(nom);if(ant)D.images.remove(ant);const ruta=`${params.d}/.tools/exporta/tex/${nom}.png`;if(params.reusa){const v=D.images.load(ruta);v.name=nom;v.colorspace_settings.name=cs;v.pack();return;}const im=D.images.new(nom,params.tam,params.tam);im.colorspace_settings.name=cs;const des=[];t=Date.now();
 for(const m of mats){const nt=m.node_tree,p=pr(m),n=nt.nodes.new('ShaderNodeTexImage');n.image=im;nt.nodes.active=n;des.push(()=>nt.nodes.remove(n));if(que==='normal'||!p)continue;
  const out=[...nt.nodes].find(x=>x.bl_idname==='ShaderNodeOutputMaterial'&&x.is_active_output),l=out.inputs.get('Surface').links[0],an=l.from_node.name,as=l.from_socket.name,e=nt.nodes.new('ShaderNodeEmission'),extra=[e];
  const une=(sock,dest)=>{const i=p.inputs.get(sock);if(i.is_linked)nt.links.new(i.links[0].from_socket,dest);else{const v=i.default_value;dest.default_value=typeof v==='number'?(typeof dest.default_value==='number'?v:[v,v,v,1]):[...v];}};
  if(que==='color')une('Base Color',e.inputs.get('Color'));else if(que==='opaca'){nt.links.new(nt.nodes.get(params.opaca).outputs[0],e.inputs.get('Color'));}else{const c=nt.nodes.new('ShaderNodeCombineColor');extra.push(c);c.inputs.get('Red').default_value=0;une('Roughness',c.inputs.get('Green'));une('Metallic',c.inputs.get('Blue'));nt.links.new(c.outputs[0],e.inputs.get('Color'));}
  nt.links.new(e.outputs[0],out.inputs.get('Surface'));des.push(()=>{nt.links.new(nt.nodes.get(an).outputs.get(as),out.inputs.get('Surface'));for(const x of extra)nt.nodes.remove(x);});}
 bpy.ops.object.bake({type:que==='normal'?'NORMAL':'EMIT',target:'IMAGE_TEXTURES',save_mode:'INTERNAL',margin:params.margen||4,...(que==='normal'?{normal_space:'TANGENT'}:{})});des.forEach(f=>f());
 if(que==='color'&&params.opaca){await hornea('opaca','Non-Color');const N=params.tam*params.tam*4,c=new Float32Array(N),a=new Float32Array(N),q=D.images.get(`tex_${params.nom}_opaca`);im.pixels.foreach_get(c);q.pixels.foreach_get(a);for(let i=0;i<N;i+=4)c[i+3]=a[i];im.alpha_mode='CHANNEL_PACKED';im.pixels.foreach_set(c);D.images.remove(q);}
 im.pack();if(que==='opaca')return;const g=await ba.image.save({image:nom,path:ruta,raw:true});tr[que]=[Date.now()-t,+(g.bytes/1048576).toFixed(1)];};
await hornea('color','sRGB');await hornea('datos','Non-Color');await hornea('normal','Non-Color');
for(const n of ocultos)D.objects.get(n).hide_render=false;for(const g of G){const v=new Float32Array(g.n*2);g.v=v;}for(let i=0;i<ini;i++){const q=lid[i];let k=0;while(q>=G[k].ini+G[k].n)k++;G[k].v[2*(q-G[k].ini)]=uv[2*i];G[k].v[2*(q-G[k].ini)+1]=uv[2*i+1];}
for(const g of G){const m=g.o.data,x=m.uv_layers.get('tex');if(x)m.uv_layers.remove(x);m.uv_layers.new({name:'tex'});m.uv_layers.get('tex').data.foreach_set('uv',g.v);}
D.objects.remove(U);D.meshes.remove(me);return{ms:Date.now()-t0,tr,ini,ocupa:+a.toFixed(3),antes};
