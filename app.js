const stage = document.querySelector('.project-ribbon');
const links = [...stage.querySelectorAll('.project-card')];
const motionButton = document.querySelector('#toggle-paper-motion');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const title = document.querySelector('#hero-title');
let renderer, scene, camera, ring, THREE, deformPaper;
let papers = [], frontMeshes = [], allMeshes = [];
let rotation = -.55, targetRotation = rotation, time = 0, last = performance.now();
let paused = false, hovered = null, focused = false, visible = true, running = false;
let pointer = null, startX = 0, startY = 0, startRotation = 0, dragged = false;
let pointerPosition = null, raycaster, pointerVector;
let openingNear, openingFar, localCamera;
let titleMesh, titleAnchor, titleView;
let titleWidth = 0, titleHeight = 0;
const paperRadius = 3.45, paperWidth = 4.08, paperHeight = 2.35;
const step = Math.PI * 2 / links.length;
let cssRibbon = null;
function showFallback(reason = 'webgl-unavailable') {
  running = false;
  stage.classList.remove('paper-rendered');
  if (renderer) renderer.domElement.hidden = true;
  if (motionButton) motionButton.hidden = true;
  stage.dataset.ribbonRenderer = 'css-3d';
  stage.dataset.ribbonFallback = reason;
  if (cssRibbon) return;
  stage.classList.add('css-ribbon');
  const world = document.createElement('div'); world.className = 'css-ribbon-world';
  const spinner = document.createElement('div'); spinner.className = 'css-ribbon-spinner';
  world.append(spinner, title); stage.append(world);
  const radius = 250, width = 292, height = 188, slices = 18;
  links.forEach((link, index) => {
    const page = link.parentElement;
    spinner.append(page);
    const angle = index * step;
    page.style.setProperty('--page-x', `${radius * Math.sin(angle)}px`);
    page.style.setProperty('--page-z', `${radius * Math.cos(angle)}px`);
    page.style.setProperty('--page-angle', `${angle}rad`);
    link.setAttribute('aria-label', `Explore ${link.querySelector('strong').textContent}`);
    const image = link.querySelector('img');
    for (let slice = 0; slice < slices; slice++) {
      const strip = document.createElement('span');
      strip.className = 'css-paper-slice'; strip.setAttribute('aria-hidden', 'true');
      const u = ((slice + .5) / slices - .5) * width, curve = u / radius;
      strip.style.width = `${width / slices + .5}px`;
      strip.style.height = `${height}px`;
      strip.style.backgroundImage = `url("${image.getAttribute('src')}")`;
      strip.style.backgroundPosition = `${-slice * width / slices}px 0`;
      strip.style.transform = `translate(-50%,-50%) translate3d(${radius*Math.sin(curve)}px,0,${radius*(Math.cos(curve)-1)}px) rotateY(${curve}rad)`;
      // Keep each piece of the caption on the same curved surface as its paper.
      const caption = document.createElement('span'); caption.className = 'css-paper-caption';
      caption.textContent = link.querySelector('strong').textContent;
      caption.style.left = `${-slice * width / slices}px`;
      strip.append(caption);
      link.append(strip);
    }
  });
  const play = document.createElement('button');
  play.type = 'button'; play.className = 'ribbon-motion-choice';
  let optIn = false, angle = rotation, previous = performance.now(), dragging = null, moved = false;
  cssRibbon = {world, spinner};
  stage.append(play);
  const updateChoice = () => {
    play.hidden = !reduced.matches;
    play.textContent = optIn ? 'Pause ribbon animation' : 'Play ribbon animation';
    play.setAttribute('aria-pressed', String(optIn));
  };
  updateChoice();
  play.addEventListener('click', () => {optIn = !optIn; updateChoice();});
  reduced.addEventListener('change', () => {optIn = false; updateChoice();});
  stage.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target === play) return;
    dragging = {x:event.clientX, angle}; moved = false;
  });
  stage.addEventListener('pointermove', event => {
    if (!dragging) return;
    const distance = event.clientX-dragging.x;
    if (Math.abs(distance)>6) {moved = true; stage.setPointerCapture(event.pointerId);}
    if (moved) angle = dragging.angle+distance/230;
  });
  const release = () => {dragging = null;};
  window.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);
  stage.addEventListener('lostpointercapture', release);
  stage.addEventListener('click', event => {if (moved && event.target !== play) {event.preventDefault(); moved = false;}}, true);
  stage.addEventListener('keydown', event => {
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault(); angle += (event.key === 'ArrowRight' ? -1 : 1)*step;
  });
  function draw(now) {
    const dt = Math.min(now-previous,40); previous = now;
    if (!document.hidden && (!reduced.matches || optIn) && !dragging && !links.some(link=>link.matches(':hover')) && !links.includes(document.activeElement)) angle += dt*.00019;
    spinner.style.transform = `rotateY(${angle}rad)`;
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}
function cover(ctx, image, x, y, width, height) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const sourceWidth = width / scale, sourceHeight = height / scale;
  ctx.drawImage(image, (image.naturalWidth-sourceWidth)/2, (image.naturalHeight-sourceHeight)/2, sourceWidth, sourceHeight, x, y, width, height);
}
async function textureFor(link) {
  const image = link.querySelector('img');
  if (!image.complete || !image.naturalWidth) {
    try { await image.decode(); } catch { /* Keep the remaining project textures usable. */ }
  }
  const canvas = document.createElement('canvas'); canvas.width = 1280; canvas.height = 820;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fafaf7'; ctx.fillRect(0,0,1280,820);
  if (image.naturalWidth) cover(ctx,image,0,0,1280,700);
  ctx.fillStyle = '#25281f'; ctx.font = '500 44px Manrope, Arial, sans-serif';
  ctx.fillText(link.querySelector('strong').textContent,36,770);
  ctx.textAlign = 'right'; ctx.fillStyle = '#666960'; ctx.font = '28px Arial, sans-serif';
  ctx.fillText(link.querySelector('.card-caption > span').textContent,1244,768);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(4,renderer.capabilities.getMaxAnisotropy());
  return texture;
}
function bendPaper(paper, index, now) {
  deformPaper(paper.geometry,paperRadius,paperWidth,paperHeight,now,index,paper.lift);
}
function updateTitleTexture() {
  if (!titleMesh) return;
  const style = getComputedStyle(title);
  const fontSize = parseFloat(style.fontSize);
  const lineHeight = parseFloat(style.lineHeight) || fontSize * 1.23;
  titleWidth = title.clientWidth;
  titleHeight = lineHeight * 2 + 12;
  const canvas = document.createElement('canvas');
  const density = 3;
  canvas.width = Math.ceil(titleWidth * density);
  canvas.height = Math.ceil(titleHeight * density);
  const ctx = canvas.getContext('2d');
  ctx.scale(density,density);
  ctx.font = `${style.fontWeight} ${fontSize}px ${style.fontFamily}`;
  ctx.letterSpacing = style.letterSpacing;
  ctx.fillStyle = style.color;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('Curiosity asks.',titleWidth/2,6+lineHeight/2);
  const normalFont = ctx.font;
  const prefix = 'Intention ', suffix = 'shapes.';
  const prefixWidth = ctx.measureText(prefix).width;
  ctx.font = `italic ${normalFont}`;
  const suffixWidth = ctx.measureText(suffix).width;
  const start = (titleWidth-prefixWidth-suffixWidth)/2;
  ctx.textAlign = 'left';
  ctx.font = normalFont;
  ctx.fillText(prefix,start,6+lineHeight*1.5);
  ctx.font = `italic ${normalFont}`;
  ctx.fillText(suffix,start+prefixWidth,6+lineHeight*1.5);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  titleMesh.material.map?.dispose();
  titleMesh.material.map = texture;
  titleMesh.material.needsUpdate = true;
}
function resize() {
  if (!renderer) return;
  const width = stage.clientWidth, height = stage.clientHeight;
  renderer.setSize(width,height,false);
  camera.aspect = width/height;
  camera.position.set(0,2.2,width<650 ? 17.0 : 10.0);
  camera.fov = width<650 ? 38 : 42;
  camera.updateProjectionMatrix();
  camera.lookAt(0,0,0);
  camera.updateMatrixWorld();
  updateTitleTexture();
}
function centreTitleInOpening() {
  localCamera.copy(camera.position);
  ring.worldToLocal(localCamera);
  const theta = Math.atan2(localCamera.x,localCamera.z);
  const x = paperRadius*Math.sin(theta), z = paperRadius*Math.cos(theta);
  openingNear.set(x,paperHeight/2,z).applyMatrix4(ring.matrixWorld).project(camera);
  openingFar.set(-x,-paperHeight/2,-z).applyMatrix4(ring.matrixWorld).project(camera);
  title.style.left = `${50 + (openingNear.x+openingFar.x)*25}%`;
  title.style.top = `${50 - (openingNear.y+openingFar.y)*25}%`;
  // The title occupies the ribbon's centre depth, rather than a DOM layer
  // behind the entire canvas. Real paper depth now occludes it correctly.
  titleAnchor.setFromMatrixPosition(ring.matrixWorld).project(camera);
  titleAnchor.x = (openingNear.x+openingFar.x)/2;
  titleAnchor.y = (openingNear.y+openingFar.y)/2;
  titleMesh.position.copy(titleAnchor.unproject(camera));
  titleMesh.quaternion.copy(camera.quaternion);
  titleView.copy(titleMesh.position).applyMatrix4(camera.matrixWorldInverse);
  const unitsPerPixel = 2*Math.abs(titleView.z)*Math.tan(THREE.MathUtils.degToRad(camera.fov/2))/stage.clientHeight;
  titleMesh.scale.set(titleWidth*unitsPerPixel,titleHeight*unitsPerPixel,1);
}
function pick(clientX,clientY) {
  const bounds = renderer.domElement.getBoundingClientRect();
  pointerVector.set((clientX-bounds.left)/bounds.width*2-1,-(clientY-bounds.top)/bounds.height*2+1);
  raycaster.setFromCamera(pointerVector,camera);
  const hit = raycaster.intersectObjects(allMeshes,false)[0];
  return hit ? {index:hit.object.userData.index,back:hit.object.userData.back} : null;
}
function bringForward(index) {
  const desired = -index*step;
  targetRotation = desired + Math.round((rotation-desired)/(Math.PI*2))*Math.PI*2;
}
function animate(now) {
  if (!running) return;
  const dt = Math.min(now-last,40); last = now;
  if (running && visible && !document.hidden && !reduced.matches) {
    const stopped = paused || hovered !== null || focused || pointer !== null;
    if (!stopped) { targetRotation += dt*.00019; time += dt; }
    rotation += (targetRotation-rotation)*Math.min(1,dt/120);
    const mobile = stage.clientWidth < 650;
    ring.rotation.set((mobile ? .74 : .48) + Math.sin(time*.00016)*(mobile ? .04 : .10), rotation, -.18 + Math.sin(time*.00012)*.07);
    papers.forEach((paper,index) => {
      const goal = hovered === index ? 1 : 0;
      paper.lift += (goal-paper.lift)*.10;
      bendPaper(paper,index,time,stopped);
    });
    ring.updateMatrixWorld(true);
    centreTitleInOpening();
    if (pointerPosition && pointer === null) {
      const hit = pick(pointerPosition.x,pointerPosition.y);
      hovered = hit ? hit.index : null;
      stage.style.cursor = hit ? 'pointer' : 'grab';
    }
    try { renderer.render(scene,camera); }
    catch { showFallback('render-failed'); return; }
  }
  requestAnimationFrame(animate);
}
async function initialise() {
  // CSS keeps the curved ribbon available without GPU/WebGL2 support.
  // The query override makes this path reproducible for compatibility checks.
  if (reduced.matches || new URLSearchParams(location.search).get('ribbon') === 'css') {
    showFallback(reduced.matches ? 'reduced-motion' : 'compatibility-mode'); return;
  }
  THREE = await import('./vendor/three.module.min.js');
  ({deformPaper} = await import('./paper-geometry.mjs'));
  renderer = new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setClearColor(0x000000,0);
  renderer.domElement.className = 'paper-canvas';
  renderer.domElement.setAttribute('aria-hidden','true');
  scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(35,1,.1,60);
  scene.add(new THREE.HemisphereLight(0xffffff,0xc5c1b5,2.5));
  const key = new THREE.DirectionalLight(0xffffff,2.6); key.position.set(-4,6,8); scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff,1); fill.position.set(5,-2,-4); scene.add(fill);
  ring = new THREE.Group(); scene.add(ring);
  const titleMaterial = new THREE.MeshBasicMaterial({transparent:true,depthTest:true,depthWrite:false,alphaTest:.01,toneMapped:false});
  titleMesh = new THREE.Mesh(new THREE.PlaneGeometry(1,1),titleMaterial);
  titleMesh.name = 'Title inside the ribbon';
  scene.add(titleMesh);
  titleAnchor = new THREE.Vector3(); titleView = new THREE.Vector3();
  raycaster = new THREE.Raycaster(); pointerVector = new THREE.Vector2();
  openingNear = new THREE.Vector3(); openingFar = new THREE.Vector3(); localCamera = new THREE.Vector3();
  if (document.fonts) await document.fonts.ready;
  const textures = await Promise.all(links.map(textureFor));
  links.forEach((link,index) => {
    const geometry = new THREE.PlaneGeometry(paperWidth,paperHeight,48,12);
    const material = new THREE.MeshStandardMaterial({map:textures[index],roughness:.86,metalness:0,side:THREE.FrontSide});
    const backTexture = textures[index].clone();
    backTexture.repeat.x=-1; backTexture.offset.x=1; backTexture.needsUpdate=true;
    const backMaterial = new THREE.MeshStandardMaterial({map:backTexture,color:0xf0ede5,roughness:.94,metalness:0,side:THREE.BackSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});
    const sheet = new THREE.Group();
    sheet.position.set(paperRadius*Math.sin(index*step),0,paperRadius*Math.cos(index*step));
    sheet.rotation.y = index*step;
    const front = new THREE.Mesh(geometry,material), back = new THREE.Mesh(geometry,backMaterial);
    front.userData = {index,back:false}; back.userData = {index,back:true};
    sheet.add(front,back); ring.add(sheet);
    papers.push({geometry,sheet,lift:0}); frontMeshes.push(front); allMeshes.push(front,back);
    bendPaper(papers[index],index,0,true);
  });
  stage.prepend(renderer.domElement); stage.prepend(title); stage.classList.add('paper-rendered');
  stage.dataset.ribbonRenderer = 'webgl';
  resize(); running = true;
  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;}).observe(stage);
  renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();showFallback('context-lost');});
  stage.addEventListener('pointerdown',event=>{
    if (reduced.matches || event.button!==0 || event.target!==renderer.domElement) return;
    pointer=event.pointerId; startX=event.clientX; startY=event.clientY; startRotation=rotation; dragged=false;
  });
  stage.addEventListener('pointermove',event=>{
    pointerPosition={x:event.clientX,y:event.clientY};
    if (pointer===null) return;
    const distance=event.clientX-startX;
    if (Math.abs(distance)>6) {dragged=true;stage.setPointerCapture(pointer);}
    if (dragged) {targetRotation=startRotation+distance/(stage.clientWidth<650?95:230);rotation=targetRotation;}
  });
  stage.addEventListener('pointerleave',()=>{pointerPosition=null;hovered=null;stage.style.cursor='grab';});
  stage.addEventListener('pointerup',event=>{
    if (event.pointerId!==pointer) return;
    const wasDragged=dragged || Math.hypot(event.clientX-startX,event.clientY-startY)>7;
    pointer=null;
    if (!wasDragged) {
      const hit=pick(event.clientX,event.clientY);
      if (hit) links[hit.index].click();
    }
  });
  const release=()=>{pointer=null;};
  stage.addEventListener('pointercancel',release); stage.addEventListener('lostpointercapture',release);
  window.addEventListener('pointerup',release);
  stage.addEventListener('keydown',event=>{
    if (event.target === stage && event.code === 'Space') {
      event.preventDefault(); paused = !paused;
    }
    if (['ArrowLeft','ArrowRight'].includes(event.key) && !reduced.matches) {
      event.preventDefault(); targetRotation+=(event.key==='ArrowRight'?-1:1)*step;
    }
  });
  stage.addEventListener('focusin',event=>{focused=true;const index=links.indexOf(event.target);if(index>=0)bringForward(index);});
  stage.addEventListener('focusout',event=>{if(!stage.contains(event.relatedTarget))focused=false;});
  motionButton?.addEventListener('click',()=>{paused=!paused;motionButton.textContent=paused?'Resume motion':'Pause motion';motionButton.setAttribute('aria-pressed',String(paused));});
  reduced.addEventListener('change',()=>{
    if(reduced.matches) showFallback('reduced-motion');
  });
  requestAnimationFrame(animate);
}
initialise().catch(()=>showFallback());

// Project stories: a pinned cover, followed by a sheet of readable content.
// All scroll work is separate from the homepage's paper ribbon.
function initialiseStoryMotion() {
  const openings = [...document.querySelectorAll('.case')].map(article => {
    const heading = article.querySelector(':scope > .case-heading');
    const visual = article.querySelector(':scope > .wide-visual');
    const intro = article.querySelector(':scope > .case-intro');
    if (!heading || !visual || !intro) return null;
    const opening = document.createElement('div');
    opening.className = 'project-opening';
    const cover = document.createElement('div');
    cover.className = 'project-cover';
    heading.before(opening);
    opening.append(cover); cover.append(heading, visual); opening.append(intro);
    return {opening, cover, intro, visual};
  }).filter(Boolean);
  const reveals = [...document.querySelectorAll('.case > .case-heading, .case > .case-intro > *, .demo-story-heading, .walkthrough-heading, .app-walkthrough > li, .clinical-considerations, .build-note, .project-conclusion, .section-divider, .decision, .image-pair > figure, .demo-scene, .reflection > *, .prototype-feature, .instruction-story > *, .substeps-detail > *, .film-heading, .project-film, .about > *')];
  reveals.forEach(element => {
    element.classList.add('story-reveal');
    if (element.matches('.case-intro > *')) {
      element.style.setProperty('--reveal-delay', element.previousElementSibling ? '110ms' : '0ms');
    }
    if (element.matches('.decision, .image-pair > figure')) {
      const siblings = [...element.parentElement.children].filter(sibling => sibling.matches('.decision, figure'));
      element.style.setProperty('--reveal-delay', `${siblings.indexOf(element) * 85}ms`);
    }
  });
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('story-visible');
        observer.unobserve(entry.target);
      }
    });
  }, {threshold: 0, rootMargin: '0px 0px -5% 0px'});
  reveals.forEach(element => observer.observe(element));
  const clamp = value => Math.max(0, Math.min(1, value));
  let pending = false;
  function updateStories() {
    pending = false;
    const height = innerHeight;
    const mobile = innerWidth <= 650;
    // Read geometry before writing styles to avoid interleaving layout work.
    const positions = openings.map(item => ({...item,
      top: item.opening.getBoundingClientRect().top,
      bottom: item.opening.getBoundingClientRect().bottom,
      introTop: item.intro.getBoundingClientRect().top
    }));
    positions.forEach(({cover, top, bottom, introTop}) => {
      if (reduced.matches) { cover.removeAttribute('style'); return; }
      if (top > height * 1.3 || bottom < -height * .3) return;
      const enter = clamp((height * .95 - top) / (height * .75));
      const layer = clamp((height * .8 - introTop) / (height * .65));
      cover.style.setProperty('--cover-scale', (1 - (1-enter)*.065 - layer*.035).toFixed(4));
      cover.style.setProperty('--cover-tilt', `${((1-enter)*(mobile ? 1.5 : 3.5) - layer*1.2).toFixed(3)}deg`);
      cover.style.setProperty('--cover-inset', `${((1-enter)*(mobile ? 2 : 5)).toFixed(3)}%`);
      cover.style.setProperty('--image-scale', (1 + (1-enter)*.075).toFixed(4));
      cover.style.setProperty('--cover-shade', (layer*.09).toFixed(3));
    });
  }
  function scheduleStories() {
    if (!pending) { pending = true; requestAnimationFrame(updateStories); }
  }
  document.documentElement.classList.add('story-motion');
  addEventListener('scroll', scheduleStories, {passive:true});
  addEventListener('resize', scheduleStories, {passive:true});
  reduced.addEventListener('change', scheduleStories);
  updateStories();
}
initialiseStoryMotion();

const demoVideo = document.querySelector('#spaceagain-demo');
document.querySelectorAll('[data-demo-time]').forEach(button => {
  button.addEventListener('click', () => {
    if (!demoVideo) return;
    const seekAndPlay = () => {
      demoVideo.currentTime = Math.min(Number(button.dataset.demoTime), demoVideo.duration);
      demoVideo.play().catch(() => {});
    };
    if (demoVideo.readyState) seekAndPlay();
    else demoVideo.addEventListener('loadedmetadata', seekAndPlay, {once:true});
    demoVideo.scrollIntoView({behavior:reduced.matches?'auto':'smooth',block:'center'});
  });
});


