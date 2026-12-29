// The light that all covers in sight throw on the wall, as a small picture that the shader stretches.
// How far the light goes, in CSS pixels, and how much of it.
const HALOS = [[16, 0.55], [64, 0.8], [176, 0.55]];

/** One pass of a box blur along the rows or the columns of a picture. The outside is dark. */
function blur(from, to, { lines, lineStep, length, step }, radius) {
  const share = 1 / (2 * radius + 1);
  for (let line = 0; line < lines; line++) {
    for (let channel = 0; channel < 3; channel++) {
      const start = line * lineStep * 3 + channel;
      const stride = step * 3;
      let sum = 0;
      for (let i = 0; i < Math.min(radius, length); i++) sum += from[start + i * stride];
      for (let i = 0; i < length; i++) {
        if (i + radius < length) sum += from[start + (i + radius) * stride];
        to[start + i * stride] = sum * share;
        if (i >= radius) sum -= from[start + (i - radius) * stride];
      }
    }
  }
}

export class Glow {
  fit() {
    this.cell = innerWidth > 800 ? 24 : 16; // CSS pixels
    this.width = Math.ceil(innerWidth / this.cell);
    this.height = Math.ceil(innerHeight / this.cell);
    // How to walk over the cells either way.
    this.rows = { lines: this.height, lineStep: this.width, length: this.width, step: 1 };
    this.columns = { lines: this.width, lineStep: 1, length: this.height, step: this.width };
    const cells = this.width * this.height;
    this.light = new Float32Array(cells * 3);
    this.spare = new Float32Array(cells * 3);
    this.total = new Float32Array(cells * 3);
    this.data = new Uint8Array(cells * 4).fill(255);
  }

  /** `lamps` is a list of `{ rect, cells, gain }`; `cells` holds 2 by 3 linear colours. */
  render(lamps) {
    const { light, total, data } = this;
    light.fill(0);
    total.fill(0);
    for (const lamp of lamps) this.add(lamp);
    // Near a cover its light is strong and close to its own colours, far away it is faint and mixed.
    for (const [distance, share] of HALOS) {
      const radius = Math.max(1, Math.round(distance / this.cell));
      for (let pass = 0; pass < 2; pass++) {
        blur(light, this.spare, this.rows, radius);
        blur(this.spare, light, this.columns, radius);
      }
      for (let i = 0; i < total.length; i++) total[i] += light[i] * share;
    }
    for (let i = 0, j = 0; i < total.length; i += 3, j += 4) {
      data[j] = Math.min(255, Math.sqrt(total[i]) * 255);
      data[j + 1] = Math.min(255, Math.sqrt(total[i + 1]) * 255);
      data[j + 2] = Math.min(255, Math.sqrt(total[i + 2]) * 255);
    }
    return this;
  }

  add({ rect, cells, gain }) {
    const { cell } = this;
    const across = rect.width / 2 / cell;
    const down = rect.height / 3 / cell;
    for (let part = 0; part < 6; part++) {
      const left = rect.left / cell + (part % 2) * across;
      const top = rect.top / cell + Math.floor(part / 2) * down;
      const lastRow = Math.min(this.height - 1, Math.ceil(top + down) - 1);
      const lastColumn = Math.min(this.width - 1, Math.ceil(left + across) - 1);
      for (let row = Math.max(0, Math.floor(top)); row <= lastRow; row++) {
        const rowShare = Math.min(row + 1, top + down) - Math.max(row, top);
        for (let column = Math.max(0, Math.floor(left)); column <= lastColumn; column++) {
          const share = rowShare * (Math.min(column + 1, left + across) - Math.max(column, left)) * gain;
          const at = (row * this.width + column) * 3;
          for (let channel = 0; channel < 3; channel++) this.light[at + channel] += cells[part * 3 + channel] * share;
        }
      }
    }
  }
}
