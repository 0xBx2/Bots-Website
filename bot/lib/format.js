'use strict';

/** مدة بالمللي ثانية → كلام مفهوم: "٤ ساعة و١٢ دقيقة" */
function uptime(ms) {
  const total = Math.max(0, Math.floor(Number(ms) || 0) / 1000);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = Math.floor(total % 60);
  if (days) return `${days} يوم و${hours} ساعة`;
  if (hours) return `${hours} ساعة و${minutes} دقيقة`;
  if (minutes) return `${minutes} دقيقة`;
  return `${seconds} ثانية`;
}

/** بايت → "٨٤.٥ ميجا" — بنقرّب لرقم عشري واحد */
function size(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(1)} جيجا`;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} ميجا`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} كيلو`;
  return `${n} بايت`;
}

module.exports = { uptime, size };
