'use strict';

const { groupGuard, botJid, isAdmin } = require('../lib/group');
const settings = require('../lib/groupsettings');

module.exports = {
  name: 'tagnotadmin',
  aliases: ['منشن_الأدمن_بس'],
  category: 'إدارة الجروبات',
  description: 'يمنع أي منشن من غير الأدمن',
  detail:
    'لما يتفتح، أي رسالة فيها منشن من عضو عادي البوت يمسحها — يعني المنشن للأدمن بس. الأدمن مستثنى، ولازم أكون أدمن عشان أمسح.',
  usage: '.tagnotadmin on / .tagnotadmin off',
  examples: ['.tagnotadmin on', '.tagnotadmin off'],
  async run({ sock, msg, reply, args, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;

    const action = String(args[0] || '').toLowerCase();
    const now = settings.get(g.jid);
    if (!action) {
      reply(
        `المنشن للأدمن بس: ${now.tagnotadmin ? 'مفتوح ✅' : 'مقفول ❌'}\nللفتح: .tagnotadmin on\nللقفل: .tagnotadmin off`
      );
      return;
    }
    if (action !== 'on' && action !== 'off') {
      reply('اكتب .tagnotadmin on أو .tagnotadmin off');
      return;
    }
    settings.patch(g.jid, { tagnotadmin: action === 'on' });
    const botAdmin = isAdmin(g.participants, botJid(sock));
    reply(
      action === 'on'
        ? `فتحت: المنشن للأدمن بس.${botAdmin ? '' : ' بس أنا مش أدمن هنا — لازم ترفعني عشان أقدر أمسح.'}`
        : 'قفلت منع المنشن من غير الأدمن.'
    );
  },
};
