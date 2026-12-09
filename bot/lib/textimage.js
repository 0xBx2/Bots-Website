'use strict';

/**
 * كتابة نص عربي على صورة (كروت الاقتباس، attp، كروت wasted/simp...).
 * الخط جوه الريبو نفسه (assets/fonts) عشان ما نعتمدش على خطوط السيرفر.
 *
 * sharp بيرسم النص أسود، فبنعكسه لأبيض (negate) وبعدها بنحطه فوق الخلفية —
 * الحروف بس اللي بتتأثر، والباقي شفاف فمش بيتغيّر.
 */

const fs = require('fs');
const path = require('path');

const FONT_FILE = path.join(__dirname, '..', '..', 'assets', 'fonts', 'NotoNaskhArabic-Regular.ttf');
const FONT_NAME = 'Noto Naskh Arabic';

function sharp() {
  try {
    return require('sharp');
  } catch {
    return null;
  }
}

/** الخط موجود جوه الريبو؟ */
function hasFont() {
  try {
    return fs.statSync(FONT_FILE).size > 10000;
  } catch {
    return false;
  }
}

/** طبقة نص شفافة، بيضاء، جاهزة للحط فوق أي خلفية */
async function textLayer(text, { width, height, size = 46, align = 'center' } = {}) {
  const lib = sharp();
  const w = Math.max(64, Math.round(width));
  const h = Math.max(32, Math.round(height));
  const layer = await lib({ create: { width: w, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([
      {
        input: {
          text: {
            text: String(text),
            font: `${FONT_NAME} ${size}`,
            fontfile: FONT_FILE,
            rgba: true,
            align,
            width: w,
            height: h,
            wrap: 'word',
          },
        },
        gravity: 'center',
      },
    ])
    .png()
    .toBuffer();
  return lib(layer).negate({ alpha: false }).png().toBuffer();
}

/**
 * نص → صورة PNG بخلفية لون.
 * options: width, height, background, size, watermark
 */
async function renderText(text, options = {}) {
  const lib = sharp();
  if (!lib) return { ok: false, error: 'مكتبة الصور (sharp) مش مسطبة على السيرفر.' };
  if (!hasFont()) return { ok: false, error: 'ملف الخط العربي مش موجود في assets/fonts.' };

  const width = options.width || 720;
  const height = options.height || 720;
  const size = options.size || 46;
  const background = options.background || { r: 17, g: 24, b: 39, alpha: 1 };
  const body = String(text || '').trim().slice(0, 600);
  if (!body) return { ok: false, error: 'مفيش نص.' };

  try {
    const layers = [
      { input: await textLayer(body, { width: width - 90, height: height - 240, size }), gravity: 'center' },
    ];
    if (options.watermark) {
      layers.push({
        input: await textLayer(String(options.watermark).slice(0, 40), {
          width: width - 120,
          height: 70,
          size: Math.round(size * 0.45),
        }),
        gravity: 'south',
      });
    }
    const png = await lib({ create: { width, height, channels: 4, background } })
      .composite(layers)
      .png()
      .toBuffer();
    return { ok: true, buffer: png };
  } catch (err) {
    return { ok: false, error: `مش قادر أكتب النص: ${String(err.message || '').slice(0, 120)}` };
  }
}

/** صورة موجودة + كلمة كبيرة فوقها (wasted / simp / stupid) */
async function stampImage(buffer, label, options = {}) {
  const lib = sharp();
  if (!lib) return { ok: false, error: 'مكتبة الصور (sharp) مش مسطبة على السيرفر.' };
  if (!hasFont()) return { ok: false, error: 'ملف الخط العربي مش موجود في assets/fonts.' };
  try {
    const base = await lib(buffer)
      .resize(512, 512, { fit: 'cover' })
      .modulate({ brightness: options.brightness || 0.8 })
      .png()
      .toBuffer();
    const layer = await textLayer(label, { width: 480, height: 140, size: options.size || 64 });
    const png = await lib(base).composite([{ input: layer, gravity: 'center' }]).png().toBuffer();
    return { ok: true, buffer: png };
  } catch (err) {
    return { ok: false, error: `مش قادر أعدّل الصورة: ${String(err.message || '').slice(0, 120)}` };
  }
}

module.exports = { renderText, stampImage, hasFont, FONT_FILE };
