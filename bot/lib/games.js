'use strict';

/**
 * حالة الألعاب في الذاكرة: كل شات ليه لعبة واحدة، وبتتشال لوحدها بعد ١٠ دقايق.
 * مفيش أي كتابة على الديسك (البوت على بانل صغير).
 */

const TTL = 10 * 60 * 1000;
const MAX = 200;

const games = new Map(); // jid → { type, state, at }

function set(jid, type, state) {
  if (games.size > MAX) games.delete(games.keys().next().value);
  games.set(jid, { type, state, at: Date.now() });
  return state;
}

function get(jid, type) {
  const found = games.get(jid);
  if (!found) return null;
  if (Date.now() - found.at > TTL || (type && found.type !== type)) {
    games.delete(jid);
    return null;
  }
  found.at = Date.now();
  return found.state;
}

function drop(jid) {
  games.delete(jid);
}

function reset() {
  games.clear();
}

module.exports = { set, get, drop, reset };
