// Exporta a GLB lo visible con su animación. Los modificadores se aplican al nivel del render.
const s=C.scene;s.frame_set(params.a);const t0=Date.now();
for(const x of D.objects)if(x.select_get())x.select_set(false);
const pon=o=>{if(!o)return;try{o.hide_viewport=false;o.hide_set(false);o.select_set(true);}catch(e){}if(o.parent)pon(o.parent);};
let n=0;for(const o of D.objects){if(o.type==='MESH'&&(!o.hide_render||o['vis'])&&o.data.polygons.length){for(const m of o.modifiers)if(m.type==='SUBSURF')m.levels=m.render_levels;pon(o);n++;}}
for(const c of params.cam)pon(D.objects.get(c));pon(D.objects.get('Rig'));
s.frame_start=params.a;s.frame_end=params.b;
const q=bpy.ops.export_scene.gltf({filepath:params.sal,export_format:'GLB',use_selection:true,export_apply:true,export_yup:true,export_texcoords:!!params.tex,export_normals:true,export_tangents:false,export_materials:'EXPORT',export_image_format:params.tex?'AUTO':'NONE',export_vertex_color:'ACTIVE',export_all_vertex_colors:false,export_active_vertex_color_when_no_material:true,export_cameras:true,export_lights:false,export_extras:false,export_animations:true,export_animation_mode:'SCENE',export_force_sampling:true,export_frame_range:true,export_anim_slide_to_zero:false,export_optimize_animation_size:true,export_skins:true,export_influence_nb:4,export_all_influences:false,export_morph:true,export_try_sparse_sk:false,export_draco_mesh_compression_enable:false});
return{q:[...q],n,ms:Date.now()-t0};
