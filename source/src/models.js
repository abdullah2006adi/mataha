/* ===== نماذج الشخصيات: فك البيانات وبناء مجسم بهيكل عظمي ===== */
const Models = (() => {
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const cache = {};
  function geometry(name) {
    if (cache[name]) return cache[name];
    const d = ASSETS.models[name], g = new THREE.BufferGeometry(), raw = new Uint16Array(b64(d.pos).buffer), p = new Float32Array(d.n * 3);
    for (let i = 0; i < d.n; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = raw[i * 4 + k] * d.sc + d.lo[k];
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b64(d.nor).buffer), 4, true));
    g.setAttribute('aCol', new THREE.BufferAttribute(b64(d.col), 4, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(b64(d.si), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(b64(d.sw), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(b64(d.ix).buffer), 1));
    // نسخة بنوع vec3 للناظم حتى يعمل مع كل الأجهزة
    const n4 = g.attributes.normal, n3 = new Float32Array(d.n * 3);
    for (let i = 0; i < d.n; i++) { n3[i * 3] = n4.getX(i); n3[i * 3 + 1] = n4.getY(i); n3[i * 3 + 2] = n4.getZ(i); }
    g.setAttribute('normal', new THREE.BufferAttribute(n3, 3));
    return cache[name] = g;
  }
  function material(o = {}) {
    const m = new THREE.MeshStandardMaterial({ roughness: o.rough ?? .72, metalness: 0, envMapIntensity: .8 });
    m.userData.u = { uGlow: { value: o.glow ?? 1 }, uFlash: { value: 0 }, uFlashC: { value: new THREE.Color('#ff3020') }, uRim: { value: new THREE.Color(o.rim || '#bfe4ff') }, uFade: { value: 0 }, uBump: { value: o.bump ?? .5 } };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, m.userData.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCol;varying vec4 vC;varying vec3 vO;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvC=aCol;vO=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 vC;varying vec3 vO;uniform float uGlow,uFlash,uFade,uBump;uniform vec3 uFlashC,uRim;
        float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
        float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
        .replace('#include <color_fragment>', 'vec3 cc=vC.rgb;cc=cc*cc*(cc*.305+.682)+cc*.0125;float nn=n3(vO*26.);diffuseColor.rgb=cc*(1.-uBump*.28+uBump*.56*nn);')
        .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance+=cc*vC.a*uGlow*1.15;
          float rim=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),3.);totalEmissiveRadiance+=uRim*rim*.22;`)
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.rgb=mix(gl_FragColor.rgb,uFlashC,uFlash);gl_FragColor.rgb*=1.-uFade;');
    };
    return m;
  }
  function create(name, o = {}) {
    const d = ASSETS.models[name], g = geometry(name), mat = material(o), bones = [], by = {}, rest = {};
    for (const [n, parent, p] of d.bones) {
      const b = new THREE.Bone(); b.name = n; by[n] = b; bones.push(b);
      const pp = parent ? d.bones.find(x => x[0] === parent)[2] : [0, 0, 0];
      b.position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]); rest[n] = b.position.clone();
      if (parent) by[parent].add(b);
    }
    const mesh = new THREE.SkinnedMesh(g, mat); mesh.add(bones[0]); mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(bones)); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    const root = new THREE.Group(); root.add(mesh);
    return { root, mesh, mat, u: mat.userData.u, b: by, rest };
  }
  return { create };
})();
