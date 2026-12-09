'use strict';

const { groupGuard } = require('../lib/group');

module.exports = {
  name: 'revokelink',
  aliases: ['جدد-اللينك'],
  category: 'إدارة الجروبات',
  description: 'يلغي لينك الدعوة ويعمل واحد جديد',
  detail: 'أي حد معاه اللينك القديم مش هيقدر يدخل تاني. لازم أنا أكون أدمن.',
  usage: '.revokelink',
  examples: ['.revokelink'],
  async run({ sock, msg, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf });
    if (!g) return;
    try {
      const code = await sock.groupRevokeInvite(g.jid);
      reply(`اتجدد اللينك، والقديم بقى ملغي.\nالجديد:\nhttps://chat.whatsapp.com/${code}`);
    } catch (err) {
      reply(`مش قادر أجدده: ${err.message}`);
    }
  },
};
