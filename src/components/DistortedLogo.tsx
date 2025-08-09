// /components/DistortedLogo.tsx
'use client';

import { useEffect, useRef } from 'react';
import GUI from 'lil-gui';
import * as THREE from 'three';

type DistortedLogoProps = {
  src: string;                     // <- use the src you pass from the page
  webglImageMode?: boolean;        // false = canvas->image UV path (same as theirs)
  config?: Partial<{
    falloff: number;
    alpha: number;
    dissipation: number;
    distortionStrength: number;
    chromaticAberration: number;
    chromaticSpread: number;
    velocityScale: number;
    velocityDamping: number;
    motionBlurStrength: number;
    motionBlurDecay: number;
    motionBlurThreshold: number;
  }>;
  className?: string;
};

export default function DistortedLogo({
  src,
  webglImageMode = false,
  config,
  className,
}: DistortedLogoProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const guiRef = useRef<GUI | null>(null);

  useEffect(() => {
    const container = containerRef.current!;
    const canvas = canvasRef.current!;
    const img = imgRef.current!;
    if (!container || !canvas || !img) return;

    const distortionStrength = (() => {
      const y =
        container?.dataset.distortionStrength ||
        container?.dataset.distortion ||
        container?.dataset.distortionStrength ||
        container?.dataset.distortion;
      const parsed = parseFloat(y as string);
      return !isNaN(parsed) && parsed >= 0 ? parsed : 0.08;
    })();

    const W = {
      falloff: 0.18,
      alpha: 0.97,
      dissipation: 0.965,
      distortionStrength,
      chromaticAberration: 0.004,
      chromaticSpread: 1,
      velocityScale: 0.6,
      velocityDamping: 0.85,
      mouseRadius: 0.18,
      motionBlurStrength: 0.35,
      motionBlurDecay: 0.88,
      motionBlurThreshold: 0.5,
      ...config,
    };

    const passVert = `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `;

    const flowFrag = `
      uniform vec2 uMouse,uVelocity,uResolution;
      uniform float uFalloff,uAlpha,uDissipation,uAspect;
      uniform sampler2D uTexture;
      varying vec2 vUv;
      void main(){
        vec2 uv=vUv;
        vec4 color=texture2D(uTexture,uv);
        color.rgb*=uDissipation;
        vec2 cursor=uMouse, aspectUv=uv;
        aspectUv.x*=uAspect; cursor.x*=uAspect;
        float dist=distance(aspectUv,cursor);
        float influence=1.0-smoothstep(0.0,uFalloff,dist);
        vec2 vel=vec2(uVelocity.x,-uVelocity.y)*influence*uAlpha;
        color.rg+=vel;
        color.b=length(color.rg)*2.0;
        gl_FragColor=color;
      }
    `;

    const imgVert_A = `
      uniform vec2 uImageScale,uImageOffset;
      varying vec2 vUv,vImageUv;
      void main(){
        vUv=uv;
        vec2 centered=(uv-0.5)/uImageScale+uImageOffset;
        vImageUv=centered+0.5;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
      }
    `;

    const imgFrag_A = `
      uniform sampler2D uLogo,uFlowmap,uPreviousFrame;
      uniform vec2 uImageScale,uImageOffset;
      uniform float uDistortionStrength,uChromaticAberration,uChromaticSpread;
      uniform float uMotionBlurStrength,uMotionBlurDecay,uMotionBlurThreshold;
      uniform bool uIsFirstFrame;
      varying vec2 vUv,vImageUv;
      precision mediump float;
      void main(){
        vec2 uv=vUv;
        vec3 flow=texture2D(uFlowmap,uv).rgb;
        float mag=length(flow.rg);
        vec2 duv=vImageUv+flow.rg*uDistortionStrength*0.5;
        float ab=flow.b*uChromaticAberration;
        vec2 dir=mag>0.001?normalize(flow.rg):vec2(0.0);
        vec2 rOff=dir*ab*uChromaticSpread;
        vec2 gOff=vec2(-dir.y,dir.x)*ab*uChromaticSpread*0.8;
        vec2 bOff=-rOff;
        vec2 rUv=duv+rOff,gUv=duv+gOff,bUv=duv+bOff;
        bool rOK=rUv.x>=0.0&&rUv.x<=1.0&&rUv.y>=0.0&&rUv.y<=1.0;
        bool gOK=gUv.x>=0.0&&gUv.x<=1.0&&gUv.y>=0.0&&gUv.y<=1.0;
        bool bOK=bUv.x>=0.0&&bUv.x<=1.0&&bUv.y>=0.0&&bUv.y<=1.0;
        bool cOK=duv.x>=0.0&&duv.x<=1.0&&duv.y>=0.0&&duv.y<=1.0;
        if(!rOK&&!gOK&&!bOK&&!cOK){ gl_FragColor=vec4(0.0); return; }
        vec4 cS=cOK?texture2D(uLogo,duv):vec4(0.0);
        float r=rOK?texture2D(uLogo,rUv).r:cS.r;
        float g=gOK?texture2D(uLogo,gUv).g:cS.g;
        float b=bOK?texture2D(uLogo,bUv).b:cS.b;
        float a=cS.a;
        if(!cOK){ a=0.0;
          if(rOK)a=max(a,texture2D(uLogo,rUv).a);
          if(gOK)a=max(a,texture2D(uLogo,gUv).a);
          if(bOK)a=max(a,texture2D(uLogo,bUv).a);
        }
        if(a<0.01){ gl_FragColor=vec4(0.0); return; }
        vec4 curr=vec4(vec3(r,g,b),a);
        if(!uIsFirstFrame&&mag>uMotionBlurThreshold){
          vec4 prev=texture2D(uPreviousFrame,uv);
          float amt=min(mag*uMotionBlurStrength,0.7);
          curr.rgb=mix(curr.rgb,prev.rgb,amt*uMotionBlurDecay);
        }
        gl_FragColor=curr;
      }
    `;

    const imgFrag_B = `
      uniform sampler2D uLogo,uFlowmap,uPreviousFrame;
      uniform vec2 uImageScale,uImageOffset,uResolution;
      uniform float uDistortionStrength,uChromaticAberration,uChromaticSpread;
      uniform float uMotionBlurStrength,uMotionBlurDecay,uMotionBlurThreshold;
      uniform bool uIsFirstFrame;
      varying vec2 vUv; precision mediump float;

      vec2 canvasToImageUV(vec2 uv){
        vec2 c=(uv-0.5); c/=uImageScale; c+=uImageOffset; return c+0.5;
      }
      vec4 sampleLogo(vec2 uv){
        vec2 iuv=canvasToImageUV(uv);
        if(iuv.x<0.0||iuv.x>1.0||iuv.y<0.0||iuv.y>1.0) return vec4(0.0);
        return texture2D(uLogo,iuv);
      }
      bool inImg(vec2 uv){
        vec2 iuv=canvasToImageUV(uv);
        return iuv.x>=0.0&&iuv.x<=1.0&&iuv.y>=0.0&&iuv.y<=1.0;
      }
      void main(){
        vec2 uv=vUv;
        vec3 flow=texture2D(uFlowmap,uv).rgb;
        float mag=length(flow.rg);
        vec2 dUv=uv+flow.rg*uDistortionStrength;

        float ab=flow.b*uChromaticAberration;
        vec2 dir=mag>0.0?normalize(flow.rg):vec2(0.0);
        vec2 rOff=dir*ab*uChromaticSpread;
        vec2 gOff=vec2(-dir.y,dir.x)*ab*uChromaticSpread*0.8;
        vec2 bOff=-dir*ab*uChromaticSpread;

        vec2 rUv=dUv+rOff, gUv=dUv+gOff, bUv=dUv+bOff;

        float r=sampleLogo(rUv).r;
        float g=sampleLogo(gUv).g;
        float b=sampleLogo(bUv).b;

        vec4 center=sampleLogo(dUv);

        float a=0.0;
        if(inImg(rUv)) a=max(a,sampleLogo(rUv).a);
        if(inImg(gUv)) a=max(a,sampleLogo(gUv).a);
        if(inImg(bUv)) a=max(a,sampleLogo(bUv).a);
        if(inImg(dUv)) a=max(a,center.a);
        if(a<0.01){ gl_FragColor=vec4(0.0); return; }

        vec3 col=vec3(r,g,b);
        if(r+g+b<0.05 && inImg(dUv)) col=center.rgb;

        if(mag>0.01){
          float th=0.05;
          if(r>th&&r>g+0.1&&r>b+0.1){ col.r=min(1.0,r*1.8); col.g*=0.8; col.b*=0.8; }
          if(g>th&&g>r+0.1&&g>b+0.1){ col.g=min(1.0,g*1.6); col.r*=0.8; col.b*=0.8; }
          if(b>th&&b>r+0.1&&b>g+0.1){ col.b=min(1.0,b*2.0); col.r*=0.8; col.g*=0.8; }
          col += col * (flow.b * 0.15);
        }

        vec4 outc=vec4(col,a);
        if(!uIsFirstFrame){
          vec4 prev=texture2D(uPreviousFrame,uv);
          float m=smoothstep(uMotionBlurThreshold,uMotionBlurThreshold+0.05,mag);
          float blur=m*uMotionBlurStrength;
          vec3 mixCol=mix(outc.rgb,prev.rgb,blur*uMotionBlurDecay);
          float mixA=max(outc.a,prev.a*uMotionBlurDecay);
          outc=vec4(mixCol,mixA);
        }
        gl_FragColor=outc;
      }
    `;

    // THREE setup
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1,1,1,-1,0,1);
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: false,
      canvas,
      // dither: true,
      preserveDrawingBuffer: false,
    });
    renderer.setClearColor(0,0);

    const mouse = {
      current: new THREE.Vector2(-1,-1),
      target:  new THREE.Vector2(-1,-1),
      last:    new THREE.Vector2(-1,-1),
      velocity:new THREE.Vector2(0,0),
      smoothVelocity:new THREE.Vector2(0,0),
    };

    // load only the logo texture (no displacement map)
    const loader = new THREE.TextureLoader();
    loader.crossOrigin = 'anonymous';

    let logoTex: THREE.Texture | null = null;
    let flowWrite!: THREE.WebGLRenderTarget, flowRead!: THREE.WebGLRenderTarget;
    let frameWrite!: THREE.WebGLRenderTarget, frameRead!: THREE.WebGLRenderTarget;
    let flowMat!: THREE.ShaderMaterial, imgMat!: THREE.ShaderMaterial, quad!: THREE.Mesh;
    let firstFrame = true, raf = 0, running = true;

    loader.load(
      img.src, // <- read from the DOM <img> so it matches exactly
      (tex) => {
        logoTex = tex;
        logoTex.minFilter = THREE.LinearFilter;
        logoTex.magFilter = THREE.LinearFilter;
        logoTex.wrapS = THREE.ClampToEdgeWrapping;
        logoTex.wrapT = THREE.ClampToEdgeWrapping;

        const type = renderer.capabilities.isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType;
        const rtOpts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type, colorSpace: THREE.SRGBColorSpace as THREE.ColorSpace, depthBuffer:false, stencilBuffer:false };

        flowWrite = new THREE.WebGLRenderTarget(128,128,rtOpts);
        flowRead  = new THREE.WebGLRenderTarget(128,128,rtOpts);

        const w0 = Math.min(container.clientWidth, 512);
        const h0 = Math.min(container.clientHeight, 512);
        frameWrite = new THREE.WebGLRenderTarget(w0,h0,rtOpts);
        frameRead  = new THREE.WebGLRenderTarget(w0,h0,rtOpts);

        buildMaterials();
        buildMesh();
        onResize();
        attach();

        // Add here
        setupGUI();
        updateUniforms();

        loop();
      },
      undefined,
      (err) => console.error('Failed to load logo texture', err)
    );

    function buildMaterials() {
      // alias for parity with their "h" flag
      const h = webglImageMode; // true = image-UV vertex path (their j/z), false = canvas-UV path (our passVert/imgFrag_B)

      // Flowmap material (== their Z)
      flowMat = new THREE.ShaderMaterial({
        vertexShader: passVert,                    // K
        fragmentShader: flowFrag,                  // Q
        uniforms: {
          uMouse:        { value: mouse.current.clone() },
          uVelocity:     { value: mouse.velocity.clone() },
          uResolution:   { value: new THREE.Vector2() },
          uFalloff:      { value: W.falloff },
          uAlpha:        { value: W.alpha },
          uDissipation:  { value: W.dissipation },
          uAspect:       { value: 1 },
          uTexture:      { value: null },
          uMouseRadius:  { value: W.mouseRadius }
        },
      });
      flowMat.dithering = true;

      // Image material (== their O) with two shader variants
      if (h) {
        // Variant A: image-UV precompute (their vertex j + fragment z)
        imgMat = new THREE.ShaderMaterial({
          vertexShader:   imgVert_A,               // j
          fragmentShader: imgFrag_A,               // z
          uniforms: {
            uLogo:                 { value: logoTex },
            uFlowmap:              { value: null },
            uPreviousFrame:        { value: null },
            uImageScale:           { value: new THREE.Vector2(1, 1) },
            uImageOffset:          { value: new THREE.Vector2(0, 0) },
            uDistortionStrength:   { value: W.distortionStrength },
            uChromaticAberration:  { value: W.chromaticAberration },
            uChromaticSpread:      { value: W.chromaticSpread },
            uMotionBlurStrength:   { value: W.motionBlurStrength },
            uMotionBlurDecay:      { value: W.motionBlurDecay },
            uMotionBlurThreshold:  { value: W.motionBlurThreshold },
            uIsFirstFrame:         { value: true },
          },
          transparent: true,
        });
      } else {
        // Variant B: canvas-UV to image-UV (their vertex K + fragment G)
        imgMat = new THREE.ShaderMaterial({
          vertexShader:   passVert,                // K
          fragmentShader: imgFrag_B,               // G
          uniforms: {
            uLogo:                 { value: logoTex },
            uFlowmap:              { value: null },
            uPreviousFrame:        { value: null },
            uImageScale:           { value: new THREE.Vector2(1, 1) },
            uImageOffset:          { value: new THREE.Vector2(0, 0) },
            uDistortionStrength:   { value: W.distortionStrength },
            uChromaticAberration:  { value: W.chromaticAberration },
            uChromaticSpread:      { value: W.chromaticSpread },
            uResolution:           { value: new THREE.Vector2() }, // only on this path
            uMotionBlurStrength:   { value: W.motionBlurStrength },
            uMotionBlurDecay:      { value: W.motionBlurDecay },
            uMotionBlurThreshold:  { value: W.motionBlurThreshold },
            uIsFirstFrame:         { value: true },
          },
          transparent: true,
        });
      }
      imgMat.dithering = true;
    }

    function buildMesh(){
      quad = new THREE.Mesh(new THREE.PlaneGeometry(2,2), imgMat);
      scene.add(quad);
    }

    // Mirrors their L() — push current `w` values into shader uniforms
    function updateUniforms() {
      if (flowMat) {
        flowMat.uniforms.uFalloff.value = W.falloff;
        flowMat.uniforms.uAlpha.value = W.alpha;
        flowMat.uniforms.uDissipation.value = W.dissipation;
        flowMat.uniforms.uMouseRadius.value = W.mouseRadius;
      }
      if (imgMat) {
        imgMat.uniforms.uDistortionStrength.value = W.distortionStrength;
        imgMat.uniforms.uMotionBlurStrength.value = W.motionBlurStrength;
        imgMat.uniforms.uMotionBlurDecay.value = W.motionBlurDecay;
        imgMat.uniforms.uMotionBlurThreshold.value = W.motionBlurThreshold;

        // Only set if the uniform exists on this shader variant
        if (imgMat.uniforms.uChromaticAberration) {
          imgMat.uniforms.uChromaticAberration.value = W.chromaticAberration;
        }
        if (imgMat.uniforms.uChromaticSpread) {
          imgMat.uniforms.uChromaticSpread.value = W.chromaticSpread;
        }
      }
    }

    // Mirrors their sc() — build the GUI folders/sliders
    function setupGUI() {
      // Optional: only in dev
      // if (process.env.NODE_ENV === 'production') return;

      if (guiRef.current) return; // already created
      const gui = new GUI({ title: 'Image Distortion Controls' });
      guiRef.current = gui;

      // Flowmap folder
      const fFlow = gui.addFolder('Flowmap');
      fFlow.add(W, 'falloff', 0.1, 1, 0.01).onChange(updateUniforms);
      fFlow.add(W, 'alpha', 0, 3, 0.01).onChange(updateUniforms);
      fFlow.add(W, 'dissipation', 0.8, 0.999, 0.001).onChange(updateUniforms);
      fFlow.add(W, 'mouseRadius', 0.1, 0.5, 0.01).onChange(updateUniforms);

      // Distortion folder
      const fDist = gui.addFolder('Distortion');
      fDist.add(W, 'distortionStrength', 0, 0.2, 0.001).onChange(updateUniforms);
      fDist.add(W, 'chromaticAberration', 0, 0.1, 0.001).onChange(updateUniforms);
      fDist.add(W, 'chromaticSpread', 1, 8, 0.1).onChange(updateUniforms);

      // Motion Blur folder
      const fMB = gui.addFolder('Motion Blur');
      fMB.add(W, 'motionBlurStrength', 0, 1, 0.01).onChange(updateUniforms);
      fMB.add(W, 'motionBlurDecay', 0.5, 0.99, 0.01).onChange(updateUniforms);
      fMB.add(W, 'motionBlurThreshold', 0, 0.1, 0.001).onChange(updateUniforms);

      // Mouse folder (no uniforms, but useful to tweak)
      const fMouse = gui.addFolder('Mouse');
      fMouse.add(W, 'velocityScale', 0.1, 3, 0.1);
      fMouse.add(W, 'velocityDamping', 0.1, 0.99, 0.01);
    }


    function toUv(x:number,y:number){
      const r = container.getBoundingClientRect();
      return { x:(x-r.left)/r.width, y:1-((y-r.top)/r.height) };
    }

    function onMove(e:MouseEvent){ const p=toUv(e.clientX,e.clientY); mouse.target.set(p.x,p.y); }
    function onEnter(e:MouseEvent){ const p=toUv(e.clientX,e.clientY); mouse.current.set(p.x,p.y); mouse.target.copy(mouse.current); mouse.last.copy(mouse.current); }
    function onLeave(){ mouse.target.set(-1,-1); }
    function onTouchStart(e:TouchEvent){ if(!e.touches.length) return; const t=e.touches[0]; const p=toUv(t.clientX,t.clientY); mouse.current.set(p.x,p.y); mouse.target.copy(mouse.current); mouse.last.copy(mouse.current); }
    function onTouchMove(e:TouchEvent){ if(!e.touches.length) return; const t=e.touches[0]; const p=toUv(t.clientX,t.clientY); mouse.target.set(p.x,p.y); }
    function onTouchEnd(){ mouse.target.set(-1,-1); }

    function attach(){
      container.addEventListener('mousemove', onMove);
      container.addEventListener('mouseenter', onEnter);
      container.addEventListener('mouseleave', onLeave);
      container.addEventListener('touchstart', onTouchStart, { passive:true });
      container.addEventListener('touchmove', onTouchMove,   { passive:true });
      container.addEventListener('touchend', onTouchEnd);
      window.addEventListener('resize', onResize);
    }
    function detach(){
      container.removeEventListener('mousemove', onMove);
      container.removeEventListener('mouseenter', onEnter);
      container.removeEventListener('mouseleave', onLeave);
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchmove', onTouchMove);
      container.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('resize', onResize);
    }

    function updateMouse(){
      mouse.last.copy(mouse.current);
      mouse.current.lerp(mouse.target,0.7);
      const dx=mouse.current.x-mouse.last.x, dy=mouse.current.y-mouse.last.y;
      const v=new THREE.Vector2(dx,dy).multiplyScalar(80);
      mouse.velocity.lerp(v,0.6);
      mouse.smoothVelocity.lerp(mouse.velocity,0.3);
      mouse.velocity.multiplyScalar(W.velocityDamping);
    }

    function onResize(){
      const w = container.clientWidth, h = container.clientHeight;
      renderer.setSize(w,h);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
      const aspect = w/h;
      flowMat.uniforms.uResolution.value.set(w,h);
      flowMat.uniforms.uAspect.value = aspect;
      if (imgMat.uniforms.uResolution) imgMat.uniforms.uResolution.value.set(w,h);

      const tw=Math.min(w,512), th=Math.min(h,512);
      frameWrite.setSize(tw,th); frameRead.setSize(tw,th);

      updateImageMapping(w,h);
    }

    function updateImageMapping(w:number,h:number){
      if(!logoTex) return;
      const iw=(logoTex.image as HTMLImageElement).width||1;
      const ih=(logoTex.image as HTMLImageElement).height||1;
      const imgAspect=iw/ih, viewAspect=w/h;
      let sx=1, sy=1;
      if(imgAspect>viewAspect){ sx=1; sy=viewAspect/imgAspect; } else { sx=imgAspect/viewAspect; sy=1; }
      imgMat.uniforms.uImageScale.value.set(sx,sy);
      imgMat.uniforms.uImageOffset.value.set(0,0);
    }

    function renderOnce(){
      if(!running) return;
      const w=container.clientWidth, h=container.clientHeight;
      if(!w||!h) return;

      updateMouse();

      // flowmap
      quad.material=flowMat;
      (flowMat.uniforms.uMouse.value as THREE.Vector2).copy(mouse.current);
      const vel=mouse.smoothVelocity.clone().multiplyScalar(W.velocityScale);
      (flowMat.uniforms.uVelocity.value as THREE.Vector2).copy(vel);
      flowMat.uniforms.uTexture.value=flowRead.texture;
      renderer.setRenderTarget(flowWrite);
      renderer.render(quad,camera);

      // logo pass (with previous frame for blur)
      quad.material=imgMat;
      imgMat.uniforms.uFlowmap.value=flowWrite.texture;
      imgMat.uniforms.uPreviousFrame.value=frameRead.texture;
      imgMat.uniforms.uIsFirstFrame.value=firstFrame;
      renderer.setRenderTarget(frameWrite);
      renderer.render(quad,camera);

      // to screen
      renderer.setRenderTarget(null);
      renderer.render(quad,camera);

      // ping-pong
      let t=flowWrite; flowWrite=flowRead; flowRead=t;
      t=frameWrite; frameWrite=frameRead; frameRead=t;

      firstFrame=false;
    }

    function loop(){ renderOnce(); raf=requestAnimationFrame(loop); }

    return () => {
      running=false; cancelAnimationFrame(raf); detach();
      guiRef.current?.destroy();
      guiRef.current = null;
      flowWrite.dispose(); flowRead.dispose(); frameWrite.dispose(); frameRead.dispose();
      logoTex?.dispose?.(); flowMat?.dispose?.(); imgMat?.dispose?.();
      renderer.dispose();
    };
  }, [src, webglImageMode, config]);

  return (
    <div ref={containerRef} className={className} data-webgl-container>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={imgRef} src={src} alt="" className="fallback-image" />
      <canvas ref={canvasRef} className="canvas-distortion" />
    </div>
  );
}
