'use strict';

/** .enable — يفتح أمر كان مقفول في الجلسة دي */

const prefs = require('../lib/prefs');
const { requireOwner } = require('../lib/owner-guard');

module.exports = {
  name: 'enable',
  aliases: ['فتح_أمر'],
  category: 'أساسي',
  description: 'يفتح أمر كان مقفول',
  detail: 'اكتب .enable واسم الأمر عشان يرجع يشتغل.',
  usage: '.enable الأمر',
  examples: ['.enable play'],
  async run({ reply, args, session, commands, fromSelf }) {
    // فتح الأوامر لصاحب الرقم بس — أي حد تاني ياخد رد عام
    if (!requireOwner({ fromSelf }, reply)) return;
    const sid = session && session.id;
    const name = String((args && args[0]) || '').toLowerCase();
    if (!name) {
      reply('اكتب اسم الأمر: .enable play');
      return;
    }
    const command = commands.get(name);
    if (!command) {
      reply(`مفيش أمر اسمه ${name}.`);
      return;
    }
    prefs.setDisabled(sid, command.name, true);
    reply(`فتحت الأمر ${command.name}.`);
  },
};
