'use strict';

const { groupGuard, botJid, isAdmin } = require('../lib/group');
const settings = require('../lib/groupsettings');

module.exports = {
  name: 'antitag',
  aliases: ['منع_المنشن'],
  category: 'إدارة الجروبات',
  description: 'يمنع المنشن الجماعي (٥ أعضاء أو أكتر)',
  detail:
    'أي رسالة فيها منشن لخمسة أعضاء أو أكتر من غير الأدمن البوت يمسحها. الأدمن مستثنى، ولازم أكون أدمن عشان أمسح.',
  usage: '.antitag on / .antitag off',
  examples: ['.antitag on', '.antitag off'],
  async run({ sock, msg, reply, args, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;

    const action = String(args[0] || '').toLowerCase();
    const now = settings.get(g.jid);
    if (!action) {
      reply(`منع المنشن الجماعي: ${now.antitag ? 'مفتوح ✅' : 'مقفول ❌'}\nللفتح: .antitag on\nللقفل: .antitag off`);
      return;
    }
    if (action !== 'on' && action !== 'off') {
      reply('اكتب .antitag on أو .antitag off');
      return;
    }
    settings.patch(g.jid, { antitag: action === 'on' });
    const botAdmin = isAdmin(g.participants, botJid(sock));
    reply(
      action === 'on'
        ? `فتحت منع المنشن الجماعي.${botAdmin ? '' : ' بس أنا مش أدمن هنا — لازم ترفعني عشان أقدر أمسح.'}`
        : 'قفلت منع المنشن الجماعي.'
    );
  },
};
