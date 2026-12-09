'use strict';

/**
 * بيولّد lib/commands.generated.json من ملفات bot/commands/*.js
 * من غير ما يشغّل البوت ومن غير ما يحتاج أي مكتبة من مكتبات واتساب:
 * كل ملف بيتحمّل في sandbox، وأي require بيرجّع كائن فاضي بدل المكتبة الحقيقية،
 * فبنقرا بس البيانات (الاسم، الوصف، الاستخدام...) ومابنشغّلش أي كود.
 *
 *   npm run build:commands
 *
 * صفحة /commands بتقرا الملف ده. لو ضفت أمر جديد ونسيت تشغّله، lib/commands-meta.js
 * بيلاحظ إن ملفات المجلد اتغيرت وبيقرا من الملفات مباشرة بدل ما يعرض قائمة قديمة.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const COMMANDS_DIR = path.join(ROOT, 'bot', 'commands');
const OUT_FILE = path.join(ROOT, 'lib', 'commands.generated.json');

// نفس ترتيب التصنيفات اللي الصفحة بتستخدمه
const ORDER = ['أساسي', 'معلومات', 'المطوّر'];

/** require وهمي: أي حاجة بيتطلبها ملف الأمر بترجّع كائن يقبل أي حاجة، فمفيش مكتبة بتتحمّل */
function stubRequire() {
  const target = function () {
    return proxy;
  };
  const proxy = new Proxy(target, {
    get(_t, key) {
      if (key === 'then') return undefined; // عشان لو حد عمل await على الـstub
      if (key === Symbol.toPrimitive) return () => '';
      return proxy;
    },
    apply() {
      return proxy;
    },
    construct() {
      return proxy;
    },
  });
  return proxy;
}

function sandboxFor(file) {
  const req = stubRequire();
  return {
    module: { exports: {} },
    exports: {},
    require: req,
    console: { log() {}, warn() {}, error() {}, info() {} },
    process: { env: process.env, platform: process.platform, version: process.version },
    __dirname: COMMANDS_DIR,
    __filename: file,
    Buffer,
    URL,
    TextEncoder,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  };
}

function readCommand(file) {
  const full = path.join(COMMANDS_DIR, file);
  const code = fs.readFileSync(full, 'utf8');
  const sandbox = sandboxFor(full);
  sandbox.exports = sandbox.module.exports;
  vm.runInNewContext(code, sandbox, { filename: full, timeout: 5000 });
  const cmd = sandbox.module.exports;
  if (!cmd || !cmd.name) return null;
  return {
    file,
    name: String(cmd.name),
    aliases: Array.isArray(cmd.aliases) ? cmd.aliases.map(String) : [],
    description: String(cmd.description || ''),
    detail: String(cmd.detail || ''),
    usage: String(cmd.usage || cmd.name),
    examples: Array.isArray(cmd.examples) ? cmd.examples.map(String) : [],
    category: String(cmd.category || 'أساسي'),
  };
}

function sortCommands(list) {
  return list.sort((a, b) => {
    const ai = ORDER.indexOf(a.category);
    const bi = ORDER.indexOf(b.category);
    const byCat = (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    return byCat !== 0 ? byCat : a.name.localeCompare(b.name);
  });
}

function build() {
  const files = fs
    .readdirSync(COMMANDS_DIR)
    .filter((f) => f.endsWith('.js'))
    .sort();

  const commands = [];
  const skipped = [];
  for (const file of files) {
    try {
      const cmd = readCommand(file);
      if (cmd) commands.push(cmd);
      else skipped.push({ file, reason: 'مفيش name في الملف' });
    } catch (err) {
      skipped.push({ file, reason: err.message });
    }
  }

  sortCommands(commands);

  const out = {
    generatedAt: new Date().toISOString(),
    source: 'bot/commands',
    files,
    count: commands.length,
    commands,
  };
  fs.writeFileSync(OUT_FILE, JSON.stringify(out, null, 2) + '\n');

  const byCat = new Map();
  for (const cmd of commands) byCat.set(cmd.category, (byCat.get(cmd.category) || 0) + 1);
  console.log(`تم: ${commands.length} أمر من ${files.length} ملف → ${path.relative(ROOT, OUT_FILE)}`);
  console.log('التصنيفات: ' + [...byCat.entries()].map(([c, n]) => `${c} (${n})`).join('، '));
  if (skipped.length) {
    console.log('اتخطى:');
    for (const s of skipped) console.log(`  - ${s.file}: ${s.reason}`);
  }
  return out;
}

if (require.main === module) build();

module.exports = { build, OUT_FILE, COMMANDS_DIR, ORDER };
