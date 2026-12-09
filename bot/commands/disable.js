'use strict';

/** .disable — يقفل أمر في الجلسة دي */

const prefs = require('../lib/prefs');
const { requireOwner } = require('../lib/owner-guard');

module.exports = {
  name: 'disable',
  aliases: ['قفل_أمر'],
  category: 'أساسي',
  description: 'يقفل أمر من أوامر البوت',
  detail: 'اكتب .disable واسم الأمر. .enable بيفتحه تاني. واكتب .disable لوحده عشان تشوف المقفول.',
  usage: '.disable الأمر / .disable',
  examples: ['.disable play', '.disable sticker'],
  async run({ reply, args, session, commands, fromSelf }) {
    // قفل الأوامر لصاحب الرقم بس — أي حد تاني ياخد رد عام
    if (!requireOwner({ fromSelf }, reply)) return;
    const sid = session && session.id;
    const name = String((args && args[0]) || '').toLowerCase();
    if (!name) {
      const off = prefs.get(sid).disabled;
      reply(off.length ? `الأوامر المقفولة (${off.length}):\n• ${off.join('\n• ')}` : 'مفيش أوامر مقفولة.');
      return;
    }
    const command = commands.get(name);
    if (!command) {
      reply(`مفيش أمر اسمه ${name}.`);
      return;
    }
    if (['disable', 'enable', 'menu'].includes(command.name)) {
      reply('الأوامر دي مش بتتقفل.');
      return;
    }
    prefs.setDisabled(sid, command.name, false);
    reply(`قفلت الأمر ${command.name}.`);
  },
};
