'use strict';

const express = require('express');
const seo = require('../lib/seo');

/**
 * الملفات اللي بتتقرأ من جذر الموقع: robots.txt، sitemap.xml، وملف تحقق
 * Search Console. كلها بتتحسب من الطلب نفسه (أو BASE_URL) عشان اللينكات
 * تطلع على الدومين الحقيقي من غير ما تتحط في الكود.
 */
module.exports = function seoRouter({ pages }) {
  const router = express.Router();

  router.get('/robots.txt', (req, res) => {
    res.type('text/plain; charset=utf-8').send(seo.robots(req));
  });

  router.get('/sitemap.xml', (req, res) => {
    res.type('application/xml; charset=utf-8').send(seo.sitemap(pages, req));
  });

  // ملف تحقق Google Search Console: بيتحط في مجلد (data/google-verify افتراضيًا)
  // ومش محتاج أي تعديل في الكود. لو الملف مش موجود بنرد 404 عادي.
  router.get(/^\/google[A-Za-z0-9_-]{6,}\.html$/, (req, res) => {
    const body = seo.verificationFile(req.path.slice(1));
    if (body == null) {
      res.status(404).type('text/plain; charset=utf-8').send('not found');
      return;
    }
    res.type('text/html; charset=utf-8').send(body);
  });

  return router;
};
