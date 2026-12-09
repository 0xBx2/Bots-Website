'use strict';

const { groupGuard, botJid, isAdmin } = require('../lib/group');
const settings = require('../lib/groupsettings');

function onOff(value) {
  return value ? 'مفتوح ✅' : 'مقفول ❌';
}

module.exports = {
  name: 'settings',
  aliases: ['إعدادات'],
  category: 'إدارة الجروبات',
  description: 'يعرض إعدادات الجروب',
  detail: 'بيوريك كل حراس الجروب مفتوحين ولا مقفولين، وكام كلمة في الفلتر، وهل أنا أدمن هنا ولا لأ.',
  usage: '.settings',
  examples: ['.settings'],
  async run({ sock, msg, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;

    const s = settings.get(g.jid);
    const botAdmin = isAdmin(g.participants, botJid(sock));

    reply(
      [
        '⚙️ إعدادات الجروب',
        '',
        `منع اللينكات: ${onOff(s.antilink)}`,
        `منع جهات الاتصال: ${onOff(s.anticontact)}`,
        `منع الحذف: ${onOff(s.antidelete)}`,
        `الفلتر: ${onOff(s.filter)} — ${s.words.length} كلمة`,
        `التحذيرات: ${onOff(s.warn)} — الطرد بعد ${s.warnLimit}`,
        `كتم البوت: ${onOff(s.mute)}`,
        `منع المنشن الجماعي: ${onOff(s.antitag)}`,
        `المنشن للأدمن بس: ${onOff(s.tagnotadmin)}`,
        `المحظورين: ${s.banned.length}`,
        '',
        `أنا أدمن هنا: ${botAdmin ? 'نعم' : 'لأ — مش هقدر أمسح ولا أطرد'}`,
      ].join('\n')
    );
  },
};
