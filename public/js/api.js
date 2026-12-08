/** أدوات صغيرة مشتركة بين صفحات الموقع. */

export async function api(path, { method = 'GET', body = null } = {}) {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const err = new Error((data && data.error) || 'حدث خطأ غير متوقع، جرّب تاني');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function toast(message) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

/** يحوّل كود مثل A7K2-9QF4 إلى خلايا منفصلة. */
export function renderCode(target, code) {
  if (!target) return;
  target.innerHTML = '';
  String(code || '')
    .split('')
    .forEach((ch) => {
      const cell = document.createElement('span');
      if (ch === '-') {
        cell.className = 'cell cell--dash';
        cell.textContent = '–';
      } else {
        cell.className = 'cell';
        cell.textContent = ch;
      }
      target.appendChild(cell);
    });
}

export function formatTime(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = String(Math.floor(total / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${m}:${s}`;
}
