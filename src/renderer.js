import { sampleLUT } from "./engine.js";
const vertex = `#version 300 es
in vec2 position; out vec2 uv;
void main(){uv=vec2((position.x+1.)*.5,1.-(position.y+1.)*.5);gl_Position=vec4(position,0,1);}`;
const fragment = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 uv; out vec4 color; uniform sampler2D source; uniform sampler3D lut;
uniform float size; uniform int mode;
vec3 grade(vec3 c){
 vec3 p=clamp(c,0.,1.)*(size-1.), f=fract(p);ivec3 a=ivec3(floor(p)), b=min(a+1,ivec3(int(size)-1));
 vec3 z0=mix(mix(texelFetch(lut,ivec3(a.x,a.y,a.z),0).rgb,texelFetch(lut,ivec3(b.x,a.y,a.z),0).rgb,f.x),mix(texelFetch(lut,ivec3(a.x,b.y,a.z),0).rgb,texelFetch(lut,ivec3(b.x,b.y,a.z),0).rgb,f.x),f.y);
 vec3 z1=mix(mix(texelFetch(lut,ivec3(a.x,a.y,b.z),0).rgb,texelFetch(lut,ivec3(b.x,a.y,b.z),0).rgb,f.x),mix(texelFetch(lut,ivec3(a.x,b.y,b.z),0).rgb,texelFetch(lut,ivec3(b.x,b.y,b.z),0).rgb,f.x),f.y);
 return mix(z0,z1,f.z);
}
void main(){vec3 c=texture(source,uv).rgb;bool original=mode==1||(mode==2&&uv.x<.5);color=vec4(original?c:grade(c),1.);}`;
export function createRenderer(canvas) {
  let gl = canvas.getContext("webgl2", {
    preserveDrawingBuffer: true,
    antialias: false,
    alpha: false,
  });
  if (!gl) return createCPU(canvas);
  const shader = (type, code) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, code);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const program = gl.createProgram(),
    vs = shader(gl.VERTEX_SHADER, vertex),
    fs = shader(gl.FRAGMENT_SHADER, fragment);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error("Could not initialize GPU pipeline");
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );
  const loc = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const source = gl.createTexture(),
    lut = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, source);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.uniform1i(gl.getUniformLocation(program, "source"), 0);
  gl.uniform1i(gl.getUniformLocation(program, "lut"), 1);
  let ready = false,
    dirty = true,
    lastMedia,
    lastMode,
    lastTime;
  const maxWidth = window.matchMedia("(max-width: 900px)").matches ? 960 : 1600;
  const observer = new ResizeObserver(() => {
    dirty = true;
  });
  observer.observe(canvas);
  return {
    gpu: true,
    setLUT(data, size) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_3D, lut);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
        gl.texParameteri(gl.TEXTURE_3D, p, gl.CLAMP_TO_EDGE);
      gl.texImage3D(
        gl.TEXTURE_3D,
        0,
        gl.RGBA32F,
        size,
        size,
        size,
        0,
        gl.RGBA,
        gl.FLOAT,
        data,
      );
      gl.uniform1f(gl.getUniformLocation(program, "size"), size);
      ready = true;
      dirty = true;
    },
    draw(media, mode = 0) {
      if (
        !ready ||
        gl.isContextLost() ||
        media.seeking ||
        (media.readyState !== undefined && media.readyState < 2)
      )
        return;
      if (
        !dirty &&
        lastMedia === media &&
        lastMode === mode &&
        lastTime === media.currentTime
      )
        return;
      const w = media.videoWidth || media.naturalWidth,
        h = media.videoHeight || media.naturalHeight;
      if (!w || !h) return;
      const fittedWidth = Math.min(
        canvas.clientWidth || maxWidth,
        ((canvas.clientHeight || (maxWidth * h) / w) * w) / h,
      );
      const targetWidth = Math.max(
        320,
        fittedWidth * Math.min(window.devicePixelRatio || 1, 2),
      );
      const scale = Math.min(1, maxWidth / w, targetWidth / w);
      const cw = Math.round(w * scale),
        ch = Math.round(h * scale);
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      gl.viewport(0, 0, cw, ch);
      gl.useProgram(program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, source);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        media,
      );
      gl.uniform1i(gl.getUniformLocation(program, "mode"), mode);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      canvas.frameVersion = (canvas.frameVersion || 0) + 1;
      dirty = false;
      lastMedia = media;
      lastMode = mode;
      lastTime = media.currentTime;
    },
    dispose() {
      observer.disconnect();
      gl.deleteTexture(source);
      gl.deleteTexture(lut);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    },
  };
}
function createCPU(canvas) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let data,
    size,
    dirty = true,
    lastMedia,
    lastMode,
    lastTime;
  return {
    gpu: false,
    setLUT(d, s) {
      data = d;
      size = s;
      dirty = true;
    },
    draw(media, mode = 0) {
      if (
        !data ||
        media.seeking ||
        (media.readyState !== undefined && media.readyState < 2)
      )
        return;
      if (
        !dirty &&
        lastMedia === media &&
        lastMode === mode &&
        lastTime === media.currentTime
      )
        return;
      canvas.frameVersion = (canvas.frameVersion || 0) + 1;
      dirty = false;
      lastMedia = media;
      lastMode = mode;
      lastTime = media.currentTime;
      const w = media.videoWidth || media.naturalWidth,
        h = media.videoHeight || media.naturalHeight;
      if (!w || !h) return;
      canvas.width = Math.min(w, 640);
      canvas.height = Math.round((canvas.width * h) / w);
      ctx.drawImage(media, 0, 0, canvas.width, canvas.height);
      if (mode === 1) return;
      const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
      for (let p = 0; p < frame.data.length; p += 4) {
        if (mode === 2 && (p / 4) % canvas.width < canvas.width / 2) continue;
        const c = sampleLUT(data, size, [
          frame.data[p] / 255,
          frame.data[p + 1] / 255,
          frame.data[p + 2] / 255,
        ]);
        for (let k = 0; k < 3; k++) frame.data[p + k] = Math.round(c[k] * 255);
      }
      ctx.putImageData(frame, 0, 0);
    },
    dispose() {},
  };
}
