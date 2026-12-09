const { botJid } = require('../lib/group');

/** بيبعت القايمة لصاحب الرقم في الخاص بدل الشات اللي كتب فيه */
async function sendToOwner(sock, reply, text) {
  const target = botJid(sock);
  if (!target) {
    reply('مش عارف أبعتلك في الخاص — اكتب الأمر من شات «الرسائل لنفسك».');
    return;
  }
  try {
    await sock.sendMessage(target, { text });
    reply('بعتهالك في الخاص (رسائل لنفسك).');
  } catch {
    reply('مش قادر أبعتلك في الخاص — جرّب من شات «الرسائل لنفسك».');
  }
}

module.exports = {
  name: 'groups',
  aliases: ['جروبات', 'الجروبات'],
  category: 'معلومات',
  description: 'كل الجروبات اللي البوت فيها (لصاحب الرقم بس)',
  detail:
    'بيقراها من واتساب نفسه: اسم الجروب ورقمه وعدد أعضائه. أول ٣٠ جروب بس عشان الرسالة تفضل مقروءة، ' +
    'وبيقولك فيه كام كمان لو العدد أكبر.',
  usage: '.groups',
  examples: ['.groups'],
  async run({ sock, reply, fromSelf }) {
    if (!fromSelf) return reply('الأمر ده لصاحب الرقم بس.');

    let all;
    try {
      all = await sock.groupFetchAllParticipating();
    } catch {
      return reply('مش قادر أجيب الجروبات دلوقتي، جرّب تاني.');
    }

    const list = Object.values(all || {})
      .map((g) => ({
        id: String((g && g.id) || ''),
        name: String((g && g.subject) || 'بدون اسم'),
        members: Array.isArray(g && g.participants) ? g.participants.length : 0,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'));

    if (!list.length) return reply('البوت مش في أي جروب لحد دلوقتي.');

    const show = list.slice(0, 30);
    const lines = [`*جروبات البوت* (${list.length})`, ''];
    show.forEach((g, i) => {
      lines.push(`${i + 1}. ${g.name}`);
      lines.push(`   ${g.id.split('@')[0]} · ${g.members} عضو`);
    });
    if (list.length > show.length) lines.push('', `وفيه ${list.length - show.length} كمان مش مكتوبين هنا.`);
    await sendToOwner(sock, reply, lines.join('\n'));
  },
};
