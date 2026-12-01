from pathlib import Path

root = Path('/mnt/data/atomix_work')
files = [
    root / 'web/index.html',
    root / 'desktop/renderer/index.html',
    root / 'android/app/src/main/assets/index.html',
]

old = '''const atomGeo=new THREE.SphereGeometry(1,32,24),bondGeo=new THREE.CylinderGeometry(1,1,1,16),matC={};
const mat=(col,o)=>matC[col]||(matC[col]=new THREE.MeshPhongMaterial(Object.assign({color:col,shininess:80,specular:0x666666},o||{})));
function lights(sc){sc.add(new THREE.HemisphereLight(0xffffff,0x2a3550,.95));const d=new THREE.DirectionalLight(0xffffff,.8);d.position.set(4,7,5);sc.add(d);const e=new THREE.DirectionalLight(0x88aaff,.35);e.position.set(-5,2,-4);sc.add(e)}
lights(sceneM);lights(sceneL);'''
new = '''// Higher-resolution geometry and physically based surfaces give the models a
// polished, studio-rendered appearance while keeping all textures local/offline.
const atomGeo=new THREE.SphereGeometry(1,48,40),bondGeo=new THREE.CylinderGeometry(1,1,1,24,1),matC={};
function makeMicroSurface(){
  const c=document.createElement('canvas');c.width=c.height=128;
  const x=c.getContext('2d'),im=x.createImageData(128,128);
  let seed=41723;
  for(let i=0;i<128*128;i++){
    seed=(seed*1664525+1013904223)>>>0;
    const v=116+((seed>>>24)&31);
    const p=i*4;im.data[p]=v;im.data[p+1]=v;im.data[p+2]=v;im.data[p+3]=255;
  }
  x.putImageData(im,0,0);
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.needsUpdate=true;return t;
}
const atomMicroSurface=makeMicroSurface();
const mat=(col,o)=>matC[col]||(matC[col]=new THREE.MeshPhysicalMaterial(Object.assign({
  color:col,roughness:.27,metalness:.025,clearcoat:.48,clearcoatRoughness:.2,
  reflectivity:.72,bumpMap:atomMicroSurface,bumpScale:.007
},o||{})));
function lights(sc){
  const hemi=new THREE.HemisphereLight(0xeaf3ff,0x172033,.9);sc.add(hemi);
  const key=new THREE.DirectionalLight(0xfff1df,1.35);key.position.set(-4,6,7);sc.add(key);
  const fill=new THREE.DirectionalLight(0x8bbdff,.72);fill.position.set(5,2,4);sc.add(fill);
  const rim=new THREE.DirectionalLight(0x9aaeff,1.05);rim.position.set(1,3,-6);sc.add(rim);
  const bounce=new THREE.DirectionalLight(0xffd7bd,.22);bounce.position.set(-3,-2,4);sc.add(bounce);
}
lights(sceneM);lights(sceneL);'''

for f in files:
    text=f.read_text()
    count=text.count(old)
    if count != 1:
        raise SystemExit(f'{f}: expected one graphics block, found {count}')
    text=text.replace(old,new)
    # Convert the shared lab prop material to a more natural satin/metal finish.
    old_lab="const M=(g,c,o)=>new THREE.Mesh(g,new THREE.MeshPhongMaterial(Object.assign({color:c,shininess:40},o||{})));"
    new_lab="const M=(g,c,o)=>new THREE.Mesh(g,new THREE.MeshPhysicalMaterial(Object.assign({color:c,roughness:.36,metalness:.12,clearcoat:.22,clearcoatRoughness:.28},o||{})));"
    if text.count(old_lab) != 1:
        raise SystemExit(f'{f}: lab material block not found exactly once')
    text=text.replace(old_lab,new_lab)
    # More convincing transparent glass and liquid highlights.
    text=text.replace(
        "new THREE.MeshPhongMaterial({color:0xcfe6ff,transparent:true,opacity:.2,side:THREE.DoubleSide,shininess:120,specular:0xffffff,depthWrite:false})",
        "new THREE.MeshPhysicalMaterial({color:0xcfe6ff,transparent:true,opacity:.18,side:THREE.DoubleSide,roughness:.045,metalness:0,clearcoat:1,clearcoatRoughness:.035,depthWrite:false})"
    )
    text=text.replace(
        "new THREE.MeshPhongMaterial({color:0xe5f1ff,transparent:true,opacity:.6})",
        "new THREE.MeshPhysicalMaterial({color:0xe5f1ff,transparent:true,opacity:.62,roughness:.055,metalness:.02,clearcoat:1})"
    )
    text=text.replace(
        "new THREE.MeshPhongMaterial({color:0xcfe6ff,transparent:true,opacity:.35})",
        "new THREE.MeshPhysicalMaterial({color:0xcfe6ff,transparent:true,opacity:.3,roughness:.07,clearcoat:1,depthWrite:false})"
    )
    text=text.replace(
        "new THREE.MeshPhongMaterial({color:0x8ccfff,transparent:true,opacity:.72,shininess:90,depthWrite:false})",
        "new THREE.MeshPhysicalMaterial({color:0x8ccfff,transparent:true,opacity:.78,roughness:.13,metalness:0,clearcoat:.72,clearcoatRoughness:.08,depthWrite:false})"
    )
    text=text.replace(
        "new THREE.MeshPhongMaterial({color:0xffffff})",
        "new THREE.MeshPhysicalMaterial({color:0xffffff,roughness:.72,clearcoat:.08})"
    )
    text=text.replace(
        "new THREE.MeshPhongMaterial({color:0xf6f9ff})",
        "new THREE.MeshPhysicalMaterial({color:0xf6f9ff,roughness:.58,clearcoat:.16})"
    )
    text=text.replace(
        "new THREE.MeshPhongMaterial({color:col,shininess:18,flatShading:false})",
        "new THREE.MeshPhysicalMaterial({color:col,roughness:.68,metalness:.015,clearcoat:.1,flatShading:false})"
    )
    # More accurate color response and restrained mobile pixel density.
    old_renderer="function initGL(){try{renderer=new THREE.WebGLRenderer({canvas:gl,antialias:true,alpha:true,powerPreference:'default',preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));cam=new THREE.PerspectiveCamera(42,1,.1,100);glOK=true}catch(e){glOK=false;toast('3D is not supported on this device')}}"
    new_renderer="function initGL(){try{renderer=new THREE.WebGLRenderer({canvas:gl,antialias:true,alpha:true,powerPreference:'default',preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));renderer.outputEncoding=THREE.sRGBEncoding;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.18;cam=new THREE.PerspectiveCamera(42,1,.1,100);glOK=true}catch(e){glOK=false;toast('3D is not supported on this device')}}"
    if text.count(old_renderer) != 1:
        raise SystemExit(f'{f}: renderer block not found exactly once')
    text=text.replace(old_renderer,new_renderer)
    text=text.replace('<!-- ATOMIX_UI_REV 2026-12-01c -->','<!-- ATOMIX_UI_REV 2026-12-01d | studio PBR graphics -->')
    f.write_text(text)

# Reflect the graphics update in project documentation.
readme=root/'README.md'
r=readme.read_text()
needle='- Graphics direction: Eye-Atlas-style educational 3D polish in later iterations.\n'
replacement='- Graphics: upgraded molecule and lab rendering with higher-resolution geometry, physically based materials, subtle procedural surface detail, multi-direction studio lighting, ACES tone mapping and improved glass/liquid highlights. The same renderer is used by web, Android and desktop builds.\n'
if needle not in r:
    raise SystemExit('README graphics note not found')
r=r.replace(needle,replacement)
readme.write_text(r)

report=root/'SOURCE_TEST_REPORT.txt'
r=report.read_text()
r += '''\n\nGraphics polish update (2026-12-01):\n---------------------------------\n- Replaced Phong atom shading with physically based clear-coated materials and\n  subtle locally generated surface micro-detail.\n- Increased sphere and bond mesh resolution and added multi-direction studio\n  lighting for richer shape definition.\n- Updated lab props, glassware and liquids with physically based materials.\n- Enabled sRGB output and ACES filmic tone mapping with a mobile-conscious\n  pixel-ratio cap.\n- Applied the same HTML renderer update to web, Android WebView assets and\n  desktop renderer copies.\n- Static syntax validation is required after this update; device-level visual\n  performance and color tuning still require testing on target devices.\n'''
report.write_text(r)
