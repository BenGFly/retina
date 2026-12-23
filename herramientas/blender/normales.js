// Pone hacia fuera las caras de unas piezas cerradas. Va antes de texturas.js, porque cambia el orden de las esquinas.
if(!/copia/.test(D.filepath))throw new Error('no es la copia: '+D.filepath);const r=[],hechas=new Set();
for(const n of params.obs){const o=D.objects.get(n);if(hechas.has(o.data.name))continue;hechas.add(o.data.name);const oc=[o.hide_viewport,o.hide_select];o.hide_viewport=false;o.hide_select=false;o.hide_set(false);
 const a=new Float32Array(o.data.polygons.length*3);o.data.polygons.foreach_get('normal',a);for(const x of D.objects)if(x.select_get())x.select_set(false);o.select_set(true);C.view_layer.objects.active=o;
 bpy.ops.object.mode_set({mode:'EDIT'});bpy.ops.mesh.reveal();bpy.ops.mesh.select_all({action:'SELECT'});bpy.ops.mesh.normals_make_consistent({inside:false});bpy.ops.object.mode_set({mode:'OBJECT'});
 const b=new Float32Array(a.length);o.data.polygons.foreach_get('normal',b);let q=0;for(let i=0;i<a.length;i+=3)if(a[i]*b[i]+a[i+1]*b[i+1]+a[i+2]*b[i+2]<0)q++;r.push([n,o.data.polygons.length,'dadas la vuelta',q].join(' '));[o.hide_viewport,o.hide_select]=oc;}
return r;
