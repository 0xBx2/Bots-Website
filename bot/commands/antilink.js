'use strict';

const { groupGuard, botJid, isAdmin } = require('../lib/group');
const settings = require('../lib/groupsettings');

module.exports = {
  name: 'antilink',
  aliases: ['منع_اللينكات'],
  category: 'إدارة الجروبات',
  description: 'يمنع اللينكات في الجروب',
  detail:
    'لما يتفتح، أي لينك يتبعت في الجروب البوت يمسحه. الأدمن وصاحب الرقم مستثنيين. لازم أكون أدمن عشان أقدر أمسح.',
  usage: '.antilink on / .antilink off',
  examples: ['.antilink on', '.antilink off'],
  async run({ sock, msg, reply, args, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;

    const action = String(args[0] || '').toLowerCase();
    const now = settings.get(g.jid);

    if (!action) {
      reply(`منع اللينكات: ${now.antilink ? 'مفتوح ✅' : 'مقفول ❌'}\nللفتح: .antilink on\nللقفل: .antilink off`);
      return;
    }
    if (action !== 'on' && action !== 'off') {
      reply('اكتب .antilink on أو .antilink off');
      return;
    }

    settings.patch(g.jid, { antilink: action === 'on' });
    if (action === 'off') {
      reply('قفلت منع اللينكات في الجروب ده.');
      return;
    }
    const botAdmin = isAdmin(g.participants, botJid(sock));
    reply(
      botAdmin
        ? 'فتحت منع اللينكات — أي لينك جديد هيتشال.'
        : 'فتحت منع اللينكات، بس أنا مش أدمن هنا — لازم ترفعني أدمن عشان أقدر أمسح.'
    );
  },
};
