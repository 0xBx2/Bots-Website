'use strict';

/**
 * الدومينات المسموح للبوت ينزّل منها.
 *
 * أوامر التنزيل (.play و.video و.mp4 و.soundtik و.mediafire) بقت بتقبل بس
 * اللينكات اللي من المواقع دي. قبل كده أي لينك http(s) كان بيروح لأداة التنزيل
 * على طول، وده كان بيسمح لأي حد يخلّي السيرفر يفتح عنوان داخلي
 * (127.0.0.1 مثلًا أو عناوين الشبكة الداخلية) ويشوف محتواه.
 *
 * المقارنة على الـ hostname نفسه، مش على النص: "mediafire.com" لازم تكون
 * الدومين بالظبط أو subdomain منه، فـ"https://x.com/mediafire.com/" مش بتعدّي.
 */

// المواقع اللي .play و.video و.mp4 بيقبلوها
const DOWNLOAD_HOSTS = [
  'youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'soundcloud.com',
  'tiktok.com',
  'facebook.com',
  'fb.com',
  'fb.watch',
  'instagram.com',
  'twitter.com',
  'x.com',
  'vimeo.com',
  'dailymotion.com',
];

/** الدومين من لينك — بترجع '' لو اللينك مش http/https أو مش مفهوم */
function hostOf(url) {
  try {
    const parsed = new URL(String(url || '').trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return '';
  }
}

/**
 * اللينك من الدومينات المسموحة؟
 * بيقبل الدومين نفسه وأي subdomain منه (www.youtube.com، vm.tiktok.com…).
 */
function isHostAllowed(url, list = DOWNLOAD_HOSTS) {
  const host = hostOf(url);
  if (!host) return false;
  const domains = Array.isArray(list) ? list : DOWNLOAD_HOSTS;
  return domains.some((domain) => {
    const clean = String(domain || '').toLowerCase();
    return !!clean && (host === clean || host.endsWith('.' + clean));
  });
}

module.exports = { DOWNLOAD_HOSTS, hostOf, isHostAllowed };
