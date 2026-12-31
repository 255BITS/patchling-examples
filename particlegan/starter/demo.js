// The browser demo. Patchling rewrites this file for each direction.
export default async function demo({ gan, root }) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [gan.width, gan.height];
  const label = document.createElement('label');
  const slider = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 1, step: 0.01, value: 0.5 });
  const [measure] = gan.measures;
  label.append(measure.name, slider);
  root.append(canvas, label);

  let clip = gan.field(await gan.generate(gan.latent(gan.find({ [measure.name]: 0.5 }))));
  slider.oninput = async () => {
    clip = gan.field(await gan.generate(gan.latent(gan.find({ [measure.name]: Number(slider.value) }))));
  };

  const paint = canvas.getContext('2d');
  const image = paint.createImageData(gan.width, gan.height);
  requestAnimationFrame(function draw(now) {
    const frame = (now / 200) % gan.channels;
    for (let y = 0, i = 0; y < gan.height; y++) {
      for (let x = 0; x < gan.width; x++, i += 4) {
        const light = (clip(frame, y, x) + 1) * 127.5;
        image.data.set([light * 0.4, light * 0.8, light, 255], i);
      }
    }
    paint.putImageData(image, 0, 0);
    requestAnimationFrame(draw);
  });
}
