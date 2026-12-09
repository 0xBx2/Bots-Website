'use strict';

/** .block — يحظر رقم من البوت نفسه (الخاص والجروبات) */

const { targetOf, memberTag } = require('../lib/group');

module.exports = {
  name: 'block',
  aliases: ['احظر'],
  category: 'أساسي',
  description: 'يحظر رقم',
  detail: 'منشن العضو أو رد على رسالته واكتب .block — الرقم بيتحظر من البوت (مش من الجروب). .unblock بيرجّعه.',
  usage: '.block @رقم / .unblock @رقم',
  examples: ['.block @201111111111'],
  async run({ sock, msg, reply, args, fromSelf }) {
    if (!fromSelf) {
      reply('الأمر ده لصاحب الرقم بس.');
      return;
    }
    const target = targetOf(msg, args);
    if (!target) {
      reply('حدد الرقم: .block @رقم أو رد على رسالته.');
      return;
    }
    try {
      await sock.updateBlockStatus(target, 'block');
      const tag = await memberTag(sock, [], target);
      reply(`حظرت ${tag.text}.`);
    } catch (err) {
      reply(`مش قادر أحظره: ${String(err.message || '').slice(0, 100)}`);
    }
  },
};
