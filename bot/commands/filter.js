'use strict';

const { groupGuard } = require('../lib/group');
const settings = require('../lib/groupsettings');

module.exports = {
  name: 'filter',
  aliases: ['فلتر'],
  category: 'إدارة الجروبات',
  description: 'كلمات ممنوعة في الجروب',
  detail:
    'بتضيف كلمات ممنوعة، وأي رسالة فيها كلمة منهم البوت يمسحها ويحذّر صاحبها (لو التحذيرات مفتوحة). الأدمن مستثنى.',
  usage: '.filter on / off / add <كلمة> / del <كلمة> / list',
  examples: ['.filter add سبام', '.filter list', '.filter on'],
  async run({ sock, msg, reply, args, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;

    const sub = String(args[0] || '').toLowerCase();
    const rest = args.slice(1).join(' ').trim();
    const now = settings.get(g.jid);

    if (!sub) {
      reply(
        `الفلتر: ${now.filter ? 'مفتوح ✅' : 'مقفول ❌'} — ${now.words.length} كلمة\n` +
          'للفتح: .filter on\nللقفل: .filter off\nلإضافة كلمة: .filter add كلمة\nلحذف كلمة: .filter del كلمة\nلكل الكلمات: .filter list'
      );
      return;
    }

    if (sub === 'on' || sub === 'off') {
      settings.patch(g.jid, { filter: sub === 'on' });
      reply(
        sub === 'on'
          ? `فتحت الفلتر${now.words.length ? '' : ' — بس لسه مفيش كلمات، ضيف بـ .filter add كلمة'}.`
          : 'قفلت الفلتر في الجروب ده.'
      );
      return;
    }

    if (sub === 'add') {
      if (!rest) {
        reply('اكتب الكلمة بعد الأمر: .filter add كلمة');
        return;
      }
      const after = settings.addWord(g.jid, rest);
      reply(
        after.words.length === now.words.length
          ? `الكلمة «${rest.toLowerCase()}» موجودة عندي أصلاً.`
          : `ضفت «${rest.toLowerCase()}» — بقى عندي ${after.words.length} كلمة.`
      );
      return;
    }

    if (sub === 'del') {
      if (!rest) {
        reply('اكتب الكلمة بعد الأمر: .filter del كلمة');
        return;
      }
      const after = settings.delWord(g.jid, rest);
      reply(
        after.words.length === now.words.length
          ? `مفيش كلمة «${rest.toLowerCase()}» في القايمة.`
          : `شلت «${rest.toLowerCase()}» — فاضل ${after.words.length} كلمة.`
      );
      return;
    }

    if (sub === 'list') {
      reply(
        now.words.length
          ? `الكلمات الممنوعة (${now.words.length}):\n• ${now.words.join('\n• ')}`
          : 'مفيش كلمات ممنوعة لسه.'
      );
      return;
    }

    reply('الاستخدام: .filter on / off / add كلمة / del كلمة / list');
  },
};
