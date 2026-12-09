'use strict';

const { groupGuard } = require('../lib/group');
const settings = require('../lib/groupsettings');

module.exports = {
  name: 'mute',
  aliases: ['كتم'],
  category: 'إدارة الجروبات',
  description: 'يخلي البوت ساكت في الجروب',
  detail: 'لما يتفتح، البوت مش بيرد على أي أمر في الجروب ده — أوامرك انت بس اللي بتشتغل.',
  usage: '.mute on / .mute off',
  examples: ['.mute on', '.mute off'],
  async run({ sock, msg, reply, args, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;

    const action = String(args[0] || '').toLowerCase();
    const now = settings.get(g.jid);

    if (!action) {
      reply(`البوت في الجروب ده: ${now.mute ? 'ساكت 🔇' : 'شغال 🔊'}\nللكتم: .mute on\nللتشغيل: .mute off`);
      return;
    }
    if (action !== 'on' && action !== 'off') {
      reply('اكتب .mute on أو .mute off');
      return;
    }

    settings.patch(g.jid, { mute: action === 'on' });
    reply(
      action === 'on'
        ? 'كتمت البوت في الجروب ده — أوامرك انت بس اللي هتشتغل.'
        : 'شغّلت البوت تاني في الجروب ده.'
    );
  },
};
