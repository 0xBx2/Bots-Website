'use strict';

/**
 * كتابة ملفات JSON الصغيرة (إعدادات، عدّادات): الكتابة بتتأجل ثانية وتتجمّع،
 * فعشرات التغييرات المتتالية بتبقى كتابة واحدة بدل كتابة على الهارد مع كل رسالة.
 * الكتابة نفسها آمنة: ملف مؤقت بعدين rename، فالملف الأصلي عمره ما بيبقى نص مكتوب.
 * البيانات الحالية دايمًا في الذاكرة عند صاحب الملف، فالقراءة بعد التغيير فورية.
 * وبيتكتب اللي لسه معلّق عند الإغلاق (exit / SIGTERM / SIGINT).
 */

const fs = require('fs');
const path = require('path');

const writers = new Set();
let hooked = false;

function flushAll() {
  for (const w of writers) {
    try {
      w.flush();
    } catch {
      /* مش قادر يكتب — مفيش حاجة تتعمل وإحنا بنقفل */
    }
  }
}

function hook() {
  if (hooked) return;
  hooked = true;
  process.on('exit', flushAll);
  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.on(sig, () => {
      flushAll();
      process.exit(sig === 'SIGINT' ? 130 : 143);
    });
  }
}

/** getFile بترجّع مسار الملف، getData بترجّع الكائن اللي هيتكتب */
function createWriter(getFile, getData, delayMs = 1000) {
  let timer = null;
  let dirty = false;

  function writeNow() {
    const file = getFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(getData(), null, 2) + '\n');
    fs.renameSync(tmp, file);
  }

  const writer = {
    schedule() {
      dirty = true;
      hook();
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        try {
          writer.flush();
        } catch (err) {
          console.error('  [save] الكتابة فشلت:', err.message);
        }
      }, delayMs);
      timer.unref?.();
    },
    flush() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (!dirty) return;
      dirty = false;
      writeNow();
    },
  };
  writers.add(writer);
  return writer;
}

module.exports = { createWriter, flushAll };
