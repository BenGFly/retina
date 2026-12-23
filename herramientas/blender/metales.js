// Metales a los que el horneado deja a cero o casi: se les pone a mano. Sobre la copia simple.
const M={Buckle:.9,Plomo:.8,Gun:.8,Star:.85,Spur:.85};for(const n in M){const m=D.materials.get(n);[...m.node_tree.nodes].find(x=>x.bl_idname==='ShaderNodeBsdfPrincipled').inputs.get('Metallic').default_value=M[n];}
await ba.session.save({path:params.sal});return 1;
