import { VERTEX } from "./shaders.js";

/** Drivers that draw without a graphics card. Not every browser refuses them when asked, and they slow the page down. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

function graphics(canvas) {
  const gl = canvas.getContext("webgl2", { antialias: false, depth: false, failIfMajorPerformanceCaveat: true });
  const names = gl?.getExtension("WEBGL_debug_renderer_info");
  return names && SOFTWARE.test(gl.getParameter(names.UNMASKED_RENDERER_WEBGL)) ? null : gl;
}

/** A canvas over the whole window that one fragment shader fills. */
export class Surface {
  /** `scale` is how many pixels of the canvas go into a CSS pixel. */
  constructor(id, shader, scale) {
    this.canvas = Object.assign(document.createElement("canvas"), { id, className: "motion-layer", ariaHidden: "true" });
    this.shader = shader;
    this.scale = scale;
    this.gl = graphics(this.canvas);
    if (!this.gl) return;
    this.build();
    // A phone takes the graphics memory of a page that was put away.
    this.canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); this.lost = true; });
    this.canvas.addEventListener("webglcontextrestored", () => { this.lost = false; this.build(); });
  }

  build() {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, this.shader]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    this.program = program;
    this.places = new Map();
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [key, value] of [["WRAP_S", "CLAMP_TO_EDGE"], ["WRAP_T", "CLAMP_TO_EDGE"], ["MIN_FILTER", "LINEAR"], ["MAG_FILTER", "LINEAR"]]) {
      gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${key}`], gl[value]);
    }
    this.fit();
  }

  fit() {
    this.canvas.width = Math.ceil(innerWidth * this.scale);
    this.canvas.height = Math.ceil(innerHeight * this.scale);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  /** `picture` is an image, or `{ width, height, data }` with four bytes for each pixel. */
  texture(picture) {
    const { gl } = this;
    if (picture.data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, picture.width, picture.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, picture.data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
  }

  place(name) {
    if (!this.places.has(name)) this.places.set(name, this.gl.getUniformLocation(this.program, name));
    return this.places.get(name);
  }

  /** Numbers and lists of 4 go in as they are; a longer list is read as colours. */
  draw(values) {
    const { gl } = this;
    if (this.lost) return;
    gl.uniform2f(this.place("size"), this.canvas.width, this.canvas.height);
    gl.uniform1f(this.place("unit"), 1 / this.scale);
    for (const [name, value] of Object.entries(values)) {
      if (typeof value === "number") gl.uniform1f(this.place(name), value);
      else if (value.length === 4) gl.uniform4fv(this.place(name), value);
      else gl.uniform3fv(this.place(name), value);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  show(visible) { this.canvas.style.visibility = visible ? "visible" : "hidden"; }
}
