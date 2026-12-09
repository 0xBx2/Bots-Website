'use strict';

/** .github — معلومات حساب أو ريبو من GitHub API العام (من غير أي مفتاح) */

const https = require('https');

const UA = 'haydra-bot';

function getJson(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'user-agent': UA, accept: 'application/vnd.github+json' } }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          if (res.statusCode !== 200) {
            reject(new Error(res.statusCode === 404 ? 'مش موجود على جيتهاب.' : `رد ${res.statusCode}`));
            return;
          }
          try {
            resolve(JSON.parse(body));
          } catch {
            reject(new Error('رد غير مفهوم من جيتهاب.'));
          }
        });
      })
      .on('error', reject);
  });
}

module.exports = {
  name: 'github',
  aliases: ['جيتهاب', 'gh'],
  category: 'معلومات',
  description: 'معلومات حساب أو ريبو من جيتهاب',
  detail: 'اكتب .github المستخدم أو .github المستخدم/الريبو — البيانات من GitHub API العام من غير أي مفتاح.',
  usage: '.github user أو user/repo',
  examples: ['.github 0xBx2', '.github 0xBx2/Bots-Website'],
  async run({ reply, args }) {
    const target = String((args && args[0]) || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/$/, '');
    if (!target) {
      reply('اكتب اسم الحساب أو المستخدم/الريبو: .github 0xBx2');
      return;
    }
    try {
      if (target.includes('/')) {
        const repo = await getJson(`https://api.github.com/repos/${target}`);
        reply(
          [
            `📦 ${repo.full_name}`,
            repo.description ? String(repo.description).slice(0, 200) : '',
            `⭐ النجوم: ${repo.stargazers_count}`,
            `🍴 النسخ: ${repo.forks_count}`,
            `👀 المشاهدات: ${repo.watchers_count}`,
            `اللغة: ${repo.language || '—'}`,
            `مفتوح Issues: ${repo.open_issues_count}`,
            `آخر تحديث: ${String(repo.updated_at || '').slice(0, 10)}`,
            repo.license ? `الترخيص: ${repo.license.spdx_id}` : 'مفيش ترخيص',
          ]
            .filter(Boolean)
            .join('\n')
        );
        return;
      }
      const user = await getJson(`https://api.github.com/users/${target}`);
      reply(
        [
          `👤 ${user.login}${user.name ? ` — ${user.name}` : ''}`,
          user.bio ? String(user.bio).slice(0, 200) : '',
          `الريبوهات: ${user.public_repos}`,
          `المتابعين: ${user.followers}`,
          `بيتابع: ${user.following}`,
          `الشركة: ${user.company || '—'}`,
          `الموقع: ${user.blog || '—'}`,
          `انضم: ${String(user.created_at || '').slice(0, 10)}`,
        ]
          .filter(Boolean)
          .join('\n')
      );
    } catch (err) {
      reply(String(err.message || 'مش قادر أجيب البيانات.'));
    }
  },
};
