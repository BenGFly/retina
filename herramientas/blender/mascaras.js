// Cambia el color horneado de la piel por las máscaras que usa el material de escamas de Retina. Sobre la copia simple.
if(!/copia_simple/.test(D.filepath))throw new Error('no es la copia simple: '+D.filepath);
const L={Skin:['pale','brow','lip','mouth'],SkinEye:['groove',null,null,'tt']},r=[];
for(const o of D.objects){if(o.type!=='MESH'||o.hide_render||!o.data.color_attributes.get('bk'))continue;const m=[...o.material_slots].map(x=>x.material&&x.material.name);const k=m.length===1&&L[m[0]];if(!k){if(m.some(x=>L[x]))r.push(['mezcla',o.name,m]);continue;}
 const me=o.data,n=me.vertices.length,c=new Float32Array(4*n),t=[o.name];
 k.forEach((a,q)=>{const at=a&&me.attributes.get(a);if(!at){t.push(a+':-');return;}if(at.domain!=='POINT')throw new Error(a+' '+at.domain);const v=new Float32Array(n);at.data.foreach_get('value',v);let mx=0;for(let i=0;i<n;i++){const x=Math.min(1,Math.max(0,v[i]));c[4*i+q]=x;mx=Math.max(mx,v[i]);}t.push(a+':'+mx.toFixed(2));});
 me.color_attributes.get('bk').data.foreach_set('color',c);me.color_attributes.active_color=me.color_attributes.get('bk');r.push(t.join(' '));}
// Sombra del borde del párpado: casi negra, con la opacidad en el alfa
{const m=D.materials.get('LidShade');if(m){const nt=m.node_tree;nt.nodes.clear();const a=nt.nodes.new('ShaderNodeVertexColor'),p=nt.nodes.new('ShaderNodeBsdfPrincipled'),o=nt.nodes.new('ShaderNodeOutputMaterial');a.layer_name='bk';nt.links.new(a.outputs.get('Color'),p.inputs.get('Base Color'));nt.links.new(a.outputs.get('Alpha'),p.inputs.get('Alpha'));p.inputs.get('Roughness').default_value=1;p.inputs.get('Specular IOR Level').default_value=0;nt.links.new(p.outputs.get('BSDF'),o.inputs.get('Surface'));
 for(const o of D.objects){if(o.type!=='MESH'||![...o.material_slots].some(x=>x.material&&x.material.name==='LidShade'))continue;const me=o.data,n=me.vertices.length,v=new Float32Array(n),c=new Float32Array(4*n);me.attributes.get('sh').data.foreach_get('value',v);let mx=0;for(let i=0;i<n;i++){const k=.88*v[i]*v[i];mx=Math.max(mx,k);c.set([.01,.004,.002,k],4*i);}
  if(!me.color_attributes.get('bk'))me.color_attributes.new('bk','FLOAT_COLOR','POINT');me.color_attributes.get('bk').data.foreach_set('color',c);me.color_attributes.active_color=me.color_attributes.get('bk');r.push(o.name+' opacidad máxima '+mx.toFixed(2));}}}
return r;
