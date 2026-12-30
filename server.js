const http = require('http');
const fs = require('fs');
const path = require('path');

const KEY = process.env.GEMINI_API_KEY;            // set in Render, never in GitHub
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
let calls = 0;
setInterval(() => (calls = 0), 60000);             // simple limit: 20 AI requests a minute

const reply = (res, code, data) => {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
};

http.createServer((req, res) => {
  if (req.method === 'POST' && (req.url === '/api/sentence' || req.url === '/api/action')) {
    let body = '';
    req.on('data', c => { body += c; if (body.length > (req.url === '/api/action' ? 600000 : 2000)) req.destroy(); });
    req.on('end', async () => {
      try {
        if (!KEY) return reply(res, 503, { error: 'GEMINI_API_KEY is not set' });
        if (++calls > 20) return reply(res, 429, { error: 'Too many requests, wait a minute' });
        const { words, frames, lang } = JSON.parse(body);
        let prompt = `Join these sign messages into one short, polite ${lang === 'Tamil' ? 'Tamil' : 'English'} sentence. ` +
          `Do not add new facts. Reply with the sentence only.\n${words.slice(0, 6).join('\n')}`;
        const images = [];
        if (req.url === '/api/action') {
          prompt = `These are 3 camera frames in order from a person who cannot speak. ` +
            `Say what they are trying to communicate by gesture, action or sign letter (for example drinking means they want water). ` +
            `Reply with one short first-person sentence in ${lang === 'Tamil' ? 'Tamil' : 'English'}. ` +
            `If there is no clear message, reply NONE.`;
          for (const data of frames.slice(0, 3)) images.push({ inline_data: { mime_type: 'image/jpeg', data } });
        }
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, ...images] }] })
        });
        const j = await r.json();
        if (!r.ok) return reply(res, 502, { error: j.error?.message || 'Gemini error' });
        const text = j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
        reply(res, text ? 200 : 502, text ? { text } : { error: 'Empty answer' });
      } catch (e) {
        reply(res, 500, { error: 'Request failed' });
      }
    });
    return;
  }
  fs.readFile(path.join(__dirname, 'index.html'), (err, html) => {
    res.writeHead(err ? 500 : 200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(err ? 'Missing page' : html);
  });
}).listen(process.env.PORT || 3000);
