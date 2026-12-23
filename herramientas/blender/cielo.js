// Deja solo el cielo y lo retrata entero: esférico, con +Y de Blender al centro, en EXR lineal. Sesión aparte.
const s=C.scene;if(!/copia/.test(D.filepath))throw new Error('no es la copia');
for(const o of [...D.objects])D.objects.remove(o);for(const m of [...s.timeline_markers])s.timeline_markers.remove(m);
const c=D.cameras.new('Esfera');c.type='PANO';let como='';try{c.panorama_type='EQUIRECTANGULAR';como='nuevo';}catch(e){c.cycles.panorama_type='EQUIRECTANGULAR';como='cycles';}
const o=D.objects.new('Esfera',c);s.collection.objects.link(o);o.location=[0,0,1];o.rotation_euler=[Math.PI/2,0,0];s.camera=o;
s.use_nodes=false;s.cycles.samples=16;s.cycles.use_denoising=false;s.render.use_motion_blur=false;s.render.use_compositing=false;
const x=await ba.render.frame({frame:200,path:params.sal,width:4096,height:2048,percentage:100,file_format:'OPEN_EXR'});return{como,ms:x.render_ms,st:x.stats};
