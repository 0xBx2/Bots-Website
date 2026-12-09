'use strict';

/** .unblock — يلغي حظر رقم */

const { targetOf, memberTag } = require('../lib/group');

module.exports = {
  name: 'unblock',
  aliases: ['الغاء_الحظر'],
  category: 'أساسي',
  description: 'يلغي حظر رقم',
  detail: 'منشن العضو أو رد على رسالته واكتب .unblock.',
  usage: '.unblock @رقم',
  examples: ['.unblock @201111111111'],
  async run({ sock, msg, reply, args, fromSelf }) {
    if (!fromSelf) {
      reply('الأمر ده لصاحب الرقم بس.');
      return;
    }
    const target = targetOf(msg, args);
    if (!target) {
      reply('حدد الرقم: .unblock @رقم أو رد على رسالته.');
      return;
    }
    try {
      await sock.updateBlockStatus(target, 'unblock');
      const tag = await memberTag(sock, [], target);
      reply(`شلت الحظر عن ${tag.text}.`);
    } catch (err) {
      reply(`مش قادر أشيل الحظر: ${String(err.message || '').slice(0, 100)}`);
    }
  },
};
