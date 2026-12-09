'use strict';

/**
 * .antibot — بيمسح رسايل البوتات التانية في الجروب.
 * البوت بيتعرف من الـ jid: حسابات البوتات مش أرقام حقيقية.
 */

const { groupGuard, botJid, isAdmin } = require('../lib/group');
const settings = require('../lib/groupsettings');

module.exports = {
  name: 'antibot',
  aliases: ['منع_البوتات'],
  category: 'إدارة الجروبات',
  description: 'يمسح رسايل البوتات التانية',
  detail:
    'لما يتفتح، أي رسالة جاية من حساب بوت (jid مش رقم) بتتشال. الأدمن مستثنى، ولازم أكون أدمن عشان أمسح.',
  usage: '.antibot on / .antibot off',
  examples: ['.antibot on', '.antibot off'],
  async run({ sock, msg, reply, args, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;
    const action = String(args[0] || '').toLowerCase();
    const now = settings.get(g.jid);
    if (!action) {
      reply(`منع البوتات: ${now.antibot ? 'مفتوح ✅' : 'مقفول ❌'}\nللفتح: .antibot on\nللقفل: .antibot off`);
      return;
    }
    if (action !== 'on' && action !== 'off') {
      reply('اكتب .antibot on أو .antibot off');
      return;
    }
    settings.patch(g.jid, { antibot: action === 'on' });
    const botAdmin = isAdmin(g.participants, botJid(sock));
    reply(
      action === 'on'
        ? `فتحت منع البوتات.${botAdmin ? '' : ' بس أنا مش أدمن هنا — لازم ترفعني عشان أقدر أمسح.'}`
        : 'قفلت منع البوتات.'
    );
  },
};
