import { VERTEX } from "./shaders.js";

/** Drivers that draw without a graphics card. Not every browser refuses them when asked, and they slow the page down. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

function graphics(canvas) {
  const gl = canvas.getContext("webgl2", { antialias: false, depth: false, failIfMajorPerformanceCaveat: true });
  const names = gl?.getExtension("WEBGL_debug_renderer_info");
  return names && SOFTWARE.test(gl.getParameter(names.UNMASKED_RENDERER_WEBGL)) ? null : gl;
}

/** A canvas over the whole window that one fragment shader fills, with two pictures to draw from. */
export class Surface {
  /** `scale` is how many pixels of the canvas go into a CSS pixel. `restored` is called when the pictures are gone. */
  constructor(shader, scale, restored) {
    this.canvas = document.createElement("canvas");
    this.shader = shader;
    this.scale = scale;
    this.gl = graphics(this.canvas);
    if (!this.gl) return;
    this.build();
    // A phone takes the graphics memory of a page that was put away.
    this.canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); this.lost = true; });
    this.canvas.addEventListener("webglcontextrestored", () => { this.lost = false; this.build(); restored(); });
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
    this.places = new Map(["size", "one", "two", "ratios", "slits", "blend", "smear", "veil", "pan"]
      .map((name) => [name, gl.getUniformLocation(program, name)]));
    ["one", "two"].forEach((name, slot) => {
      gl.uniform1i(this.places.get(name), slot);
      gl.activeTexture(gl.TEXTURE0 + slot);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const [key, value] of [["WRAP_S", "CLAMP_TO_EDGE"], ["WRAP_T", "CLAMP_TO_EDGE"], ["MIN_FILTER", "LINEAR"], ["MAG_FILTER", "LINEAR"]]) {
        gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${key}`], gl[value]);
      }
      this.picture(slot);
    });
    this.fit();
  }

  fit() {
    this.canvas.width = Math.ceil(innerWidth * this.scale);
    this.canvas.height = Math.ceil(innerHeight * this.scale);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  /** Puts an image into slot 0 or 1, or darkness if there is none. */
  picture(slot, image) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + slot);
    if (image) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  }

  draw(values) {
    const { gl } = this;
    if (this.lost) return;
    gl.uniform2f(this.places.get("size"), this.canvas.width, this.canvas.height);
    for (const [name, value] of Object.entries(values)) {
      if (typeof value === "number") gl.uniform1f(this.places.get(name), value);
      else gl.uniform2fv(this.places.get(name), value);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
