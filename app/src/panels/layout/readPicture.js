// readPicture.js — an image file as TOTEM's shape (#3022). The file is read here in the browser and goes nowhere: what comes out is
// the small net of engine/totemPicture.mjs.
import { packPicture, pictureNet, pictureSize } from '../../engine/totemPicture.mjs';

/** The `fillShape` value for an image file; throws a sentence the player can read. */
export async function readPicture(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {
      throw new Error('This file does not open as an image');
    });
    // an SVG may name no size
    const { w, h } = pictureSize(img.naturalWidth || 100, img.naturalHeight || 100);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, w, h);
    const net = pictureNet(g.getImageData(0, 0, w, h).data, w, h);
    if (!net) throw new Error('This image is one flat tone, so there is no shape in it');
    return packPicture(net);
  } finally {
    URL.revokeObjectURL(url);
  }
}
