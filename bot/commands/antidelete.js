'use strict';

const { groupGuard } = require('../lib/group');
const settings = require('../lib/groupsettings');

module.exports = {
  name: 'antidelete',
  aliases: ['منع_الحذف'],
  category: 'إدارة الجروبات',
  description: 'يرجّع الرسائل اللي حد يمسحها',
  detail:
    'لما يتفتح، البوت بيحفظ آخر الرسايل في الجروب (نص ساعة بس وفي الذاكرة) ولو حد مسح رسالة بيرجّعها ويقول مين مسحها. لو البوت اتعمله restart اللي قبل الـ restart بيتنسى.',
  usage: '.antidelete on / .antidelete off',
  examples: ['.antidelete on', '.antidelete off'],
  async run({ sock, msg, reply, args, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;

    const action = String(args[0] || '').toLowerCase();
    const now = settings.get(g.jid);

    if (!action) {
      reply(`منع الحذف: ${now.antidelete ? 'مفتوح ✅' : 'مقفول ❌'}\nللفتح: .antidelete on\nللقفل: .antidelete off`);
      return;
    }
    if (action !== 'on' && action !== 'off') {
      reply('اكتب .antidelete on أو .antidelete off');
      return;
    }

    settings.patch(g.jid, { antidelete: action === 'on' });
    reply(
      action === 'on'
        ? 'فتحت منع الحذف — أي رسالة تتشال هترجع تاني (بحتفظ بآخر نص ساعة في الذاكرة).'
        : 'قفلت منع الحذف في الجروب ده.'
    );
  },
};
