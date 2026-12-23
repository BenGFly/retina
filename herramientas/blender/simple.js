// Deja cada material en lo que Retina sabe leer: color y rugosidad por vértice, metal fijo, piel translúcida. Guarda otra copia.

const METAL={CanRed:0,Thimble:.75,FlyBody:.5,Tin:.35,Brass:.95,CanTop:.4};const r=[];
const usados=new Set();for(const o of D.objects)if(o.type==='MESH'&&!o.hide_render&&o.data.color_attributes.get('bk'))for(const x of o.material_slots)if(x.material)usados.add(x.material.name);
for(const n of usados){const m=D.materials.get(n),nt=m.node_tree,p=[...nt.nodes].find(x=>x.bl_idname==='ShaderNodeBsdfPrincipled');if(!p)continue;
 const fijo=(k,v)=>{const i=p.inputs.get(k);for(const l of [...i.links])nt.links.remove(l);if(v!==undefined)i.default_value=v;};
 const a=nt.nodes.new('ShaderNodeVertexColor');a.layer_name='bk';nt.links.new(a.outputs.get('Color'),p.inputs.get('Base Color'));nt.links.new(a.outputs.get('Alpha'),p.inputs.get('Roughness'));
 const met=p.inputs.get('Metallic');const mv=met.is_linked?(METAL[n]??0):met.default_value;fijo('Metallic',mv);fijo('Coat Weight',p.inputs.get('Coat Weight').is_linked?0:undefined);fijo('Normal');fijo('Coat Normal');fijo('Emission Strength',0);fijo('Alpha',1);
 const out=[...nt.nodes].find(x=>x.bl_idname==='ShaderNodeOutputMaterial'&&x.is_active_output);nt.links.new(p.outputs.get('BSDF'),out.inputs.get('Surface'));
 r.push([n,+mv.toFixed(2),+p.inputs.get('Coat Weight').default_value.toFixed(2)].join(' '));}
// Las piezas que no salían en los fotogramas horneados (la gravilla que salta en la caída) no traen color: llevan el medio de sus hermanas
const medio=new Map();
for(const o of D.objects){const a=o.type==='MESH'&&o.material_slots.length===1&&o.data.color_attributes.get('bk');if(!a||!o.material_slots[0].material)continue;const n=o.material_slots[0].material.name,v=new Float32Array(a.data.length*4);a.data.foreach_get('color',v);
 const m=medio.get(n)||[0,0,0,0,0];for(let i=0;i<v.length;i+=4){for(let k=0;k<4;k++)m[k]+=v[i+k];m[4]++;}medio.set(n,m);}
const sin=new Set();for(const o of D.objects){if(o.type!=='MESH'||!o.data.polygons.length||o.material_slots.length!==1||o.data.color_attributes.get('bk'))continue;const n=o.material_slots[0].material?.name,m=medio.get(n);if(!m||!usados.has(n))continue;
 const a=o.data.color_attributes.new('bk','FLOAT_COLOR','POINT'),v=new Float32Array(o.data.vertices.length*4);for(let i=0;i<v.length;i++)v[i]=m[i%4]/m[4];o.data.color_attributes.get('bk').data.foreach_set('color',v);o.data.color_attributes.active_color=o.data.color_attributes.get('bk');sin.add(n+' '+o.name.replace(/[_.]?\d+$/,''));}
r.push('sin hornear: '+[...sin].join(', '));
await ba.session.save({path:params.sal});return{n:r.length,r};
