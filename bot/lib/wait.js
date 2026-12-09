'use strict';

/**
 * ⏳ بدل رسالة الانتظار.
 *
 * أوامر التنزيل كانت بتبعت نص زي «ثانية بجيب الأغنية…» وبتسيبه في الشات.
 * دلوقتي بنحط رياكشن ⏳ على رسالة المستخدم نفسها، ولما الملف يتبعت بنبدّله ✅
 * عشان يشوف إنه خلص، ولو الأمر فشل بنشيله خالص ومفيش حاجة بتفضل معلّقة.
 *
 *   const wait = await startWait(sock, msg);
 *   try {
 *     ... التنزيل والإرسال ...
 *     await wait.ok();        // ✅ بدل ⏳ بعد ما الملف يتبعت
 *   } finally {
 *     await wait.cancel();    // لو حصل أي فشل: ⏳ بيتشال
 *   }
 */

const WAIT_EMOJI = '⏳';
const DONE_EMOJI = '✅';

/** بيحط ⏳ ويرجّع { ok, cancel }. لو الرياكشن نفسه فشل، الدالتين بيفضلوا فاضيين. */
async function startWait(sock, msg) {
  const jid = msg && msg.key && msg.key.remoteJid;
  const key = msg && msg.key;
  let placed = false;
  if (sock && typeof sock.sendMessage === 'function' && jid && key) {
    try {
      await sock.sendMessage(jid, { react: { text: WAIT_EMOJI, key } });
      placed = true;
    } catch (err) {
      // الرياكشن رفاهية — لو فشل مش بنوقف التنزيل عشانه
      console.error('  مش قادر أحط ⏳:', err && err.message);
    }
  }

  // بنغيّر الرياكشن مرة واحدة بس، وأول نتيجة هي اللي بتثبت
  let settled = false;
  const set = async (text, label) => {
    if (settled || !placed) return;
    settled = true;
    try {
      // نص فاضي = شيل الرياكشن
      await sock.sendMessage(jid, { react: { text, key } });
    } catch (err) {
      console.error(`  مش قادر ${label}:`, err && err.message);
    }
  };

  return {
    ok: () => set(DONE_EMOJI, 'أبدّل ⏳ بـ ✅'),
    cancel: () => set('', 'أشيل ⏳'),
  };
}

module.exports = { startWait, WAIT_EMOJI, DONE_EMOJI };
