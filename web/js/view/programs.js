// The shader programs of the 3D world (world3d.js) and of what paints its
// pictures (paint.js). To ask how one came out waits for it, and all of them
// take some devices seconds, in which a ride would stand still: so all are
// begun at once, side by side, and none is asked for before it is done.
export const pause = () => new Promise(r => setTimeout(r));

// {p, u: its uniforms by name}, begun: not to be used before linked().
export function program(gl, vs, fs) {
  const p = gl.createProgram();
  const shaders = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
    return s;
  });
  gl.linkProgram(p);
  return { p, shaders, u: new Proxy({}, { get: (known, k) => (k in known ? known[k] : (known[k] = gl.getUniformLocation(p, k))) }) };
}

// The program once it is done; null when the GPU is gone.
export async function linked(gl, made) {
  const { p, shaders } = made, side = gl.getExtension('KHR_parallel_shader_compile');
  while (side && !gl.isContextLost() && !gl.getProgramParameter(p, side.COMPLETION_STATUS_KHR)) await pause();
  if (gl.isContextLost()) return null;
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${shaders.map(s => gl.getShaderInfoLog(s)).join('\n')} ${gl.getProgramInfoLog(p)}`);
  for (const s of shaders.splice(0)) gl.deleteShader(s);
  return made;
}
