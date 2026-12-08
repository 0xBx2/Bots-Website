'use strict';

/**
 * مصدر واحد لقائمة الأوامر: بيقرأ ملفات bot/commands/*.js نفسها اللي البوت
 * بيشغّلها، فصفحة /commands بتعرض الحقيقة اللي شغالة مش قائمة مكتوبة بإيد.
 * أي أمر جديد بملف جديد بيظهر في الصفحة لوحده.
 */

const fs = require('fs');
const path = require('path');

const COMMANDS_DIR = path.join(__dirname, '..', 'bot', 'commands');
const ORDER = ['أساسي', 'معلومات', 'المطوّر'];

function load() {
  let files = [];
  try {
    files = fs.readdirSync(COMMANDS_DIR).filter((f) => f.endsWith('.js'));
  } catch {
    return [];
  }

  const list = [];
  for (const file of files.sort()) {
    let cmd;
    try {
      cmd = require(path.join(COMMANDS_DIR, file));
    } catch (err) {
      console.warn('[commands] ملف أمر مش قادر أحمّله:', file, err.message);
      continue;
    }
    if (!cmd || !cmd.name) continue;
    list.push({
      file,
      name: String(cmd.name),
      aliases: Array.isArray(cmd.aliases) ? cmd.aliases.map(String) : [],
      description: String(cmd.description || ''),
      detail: String(cmd.detail || ''),
      usage: String(cmd.usage || cmd.name),
      examples: Array.isArray(cmd.examples) ? cmd.examples.map(String) : [],
      category: String(cmd.category || 'أساسي'),
    });
  }

  return list.sort((a, b) => {
    const ai = ORDER.indexOf(a.category);
    const bi = ORDER.indexOf(b.category);
    const byCat = (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    return byCat !== 0 ? byCat : a.name.localeCompare(b.name);
  });
}

/** نفس القائمة مجمّعة بالتصنيف، جاهزة للعرض. */
function grouped() {
  const map = new Map();
  for (const cmd of load()) {
    if (!map.has(cmd.category)) map.set(cmd.category, []);
    map.get(cmd.category).push(cmd);
  }
  return [...map.entries()].map(([category, commands]) => ({ category, commands }));
}

module.exports = { load, grouped, COMMANDS_DIR };
