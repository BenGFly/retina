// Conecta los atlas horneados a los materiales. Va después de simple.js y metales.js, sobre la copia simple.
// Cada material pasa a llamarse <material>_<grupo> y conserva su barniz y lo demás: así Retina puede retocarlo por su nombre.
const r=[],con=new Set(),usa=new Map();
for(const [nom,obs] of Object.entries(params.grupos))for(const x of obs){const o=D.objects.get(x);con.add(o.data.name);
 for(const k of o.material_slots){if(!k.material)continue;const base=k.material.name,ll=base+'_'+nom;if(!usa.has(ll)){
   const m=k.material.copy();m.name=ll;const nt=m.node_tree,p=[...nt.nodes].find(q=>q.bl_idname==='ShaderNodeBsdfPrincipled');const im=q=>{const n=nt.nodes.new('ShaderNodeTexImage');const t=`tex_${nom}_${q}`;let i=D.images.get(t);if(!i){i=D.images.load(`${params.d}/.tools/exporta/tex/${t}.png`);i.name=t;i.colorspace_settings.name=q==='color'?'sRGB':'Non-Color';if(q==='color'&&(params.alfa||[]).includes(nom))i.alpha_mode='CHANNEL_PACKED';i.pack();r.push('cargada '+t);}n.image=i;return n;};
   const limpia=q=>{const i=p.inputs.get(q);for(const l of [...i.links])nt.links.remove(l);return i;};
   // el exportador de glTF escribe el tinte del brillo de tela sin multiplicarlo por su peso: se junta aquí
   const te=p.inputs.get('Sheen Weight'),ti=p.inputs.get('Sheen Tint');if(te.default_value>0){const w=te.default_value,t=[...ti.default_value];ti.default_value=[t[0]*w,t[1]*w,t[2]*w,1];te.default_value=1;r.push('tela '+ll+' '+w);}
   const c=im('color');nt.links.new(c.outputs.get('Color'),limpia('Base Color'));if((params.alfa||[]).includes(nom))nt.links.new(c.outputs.get('Alpha'),limpia('Alpha'));
   const s=nt.nodes.new('ShaderNodeSeparateColor');nt.links.new(im('datos').outputs.get('Color'),s.inputs[0]);nt.links.new(s.outputs.get('Green'),limpia('Roughness'));nt.links.new(s.outputs.get('Blue'),limpia('Metallic'));
   const n=nt.nodes.new('ShaderNodeNormalMap');nt.links.new(im('normal').outputs.get('Color'),n.inputs.get('Color'));nt.links.new(n.outputs[0],limpia('Normal'));const out=[...nt.nodes].find(q=>q.bl_idname==='ShaderNodeOutputMaterial'&&q.is_active_output);nt.links.new(p.outputs.get('BSDF'),out.inputs.get('Surface'));
   usa.set(ll,m);r.push(ll);}
  k.material=usa.get(ll);}
 const a=o.data.color_attributes.get('bk');if(a)o.data.color_attributes.remove(a);for(const u of [...o.data.uv_layers].map(u=>u.name))if(u!=='tex')o.data.uv_layers.remove(o.data.uv_layers.get(u));}
let q=0;for(const o of D.objects)if(o.type==='MESH'&&!con.has(o.data.name)){const m=o.data;while(m.uv_layers.length){m.uv_layers.remove(m.uv_layers[0]);q++;}}
return{r,q};
