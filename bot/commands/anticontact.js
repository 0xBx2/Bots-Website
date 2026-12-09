'use strict';

const { groupGuard, botJid, isAdmin } = require('../lib/group');
const settings = require('../lib/groupsettings');

module.exports = {
  name: 'anticontact',
  aliases: ['منع_جهات_الاتصال'],
  category: 'إدارة الجروبات',
  description: 'يمنع إرسال جهات الاتصال في الجروب',
  detail:
    'لما يتفتح، أي جهة اتصال تتبعت في الجروب البوت يمسحها على طول. الأدمن وصاحب الرقم مستثنيين. لازم أكون أدمن عشان أقدر أمسح.',
  usage: '.anticontact on / .anticontact off',
  examples: ['.anticontact on', '.anticontact off'],
  async run({ sock, msg, reply, args, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;

    const action = String(args[0] || '').toLowerCase();
    const now = settings.get(g.jid);

    if (!action) {
      reply(
        `منع جهات الاتصال: ${now.anticontact ? 'مفتوح ✅' : 'مقفول ❌'}\nللفتح: .anticontact on\nللقفل: .anticontact off`
      );
      return;
    }
    if (action !== 'on' && action !== 'off') {
      reply('اكتب .anticontact on أو .anticontact off');
      return;
    }

    settings.patch(g.jid, { anticontact: action === 'on' });
    if (action === 'off') {
      reply('قفلت منع جهات الاتصال في الجروب ده.');
      return;
    }
    const botAdmin = isAdmin(g.participants, botJid(sock));
    reply(
      botAdmin
        ? 'فتحت منع جهات الاتصال — أي كارت اتصال جديد هيتشال.'
        : 'فتحت منع جهات الاتصال، بس أنا مش أدمن هنا — لازم ترفعني أدمن عشان أقدر أمسح.'
    );
  },
};
