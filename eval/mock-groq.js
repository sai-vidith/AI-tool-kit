// A fake Groq server for testing the evaluation harness WITHOUT an API key.
// It is NOT used for real results. It injects faults on purpose so the retry
// and fallback paths get exercised: ~8% HTTP 500, ~7% broken JSON.
// Usage: node eval/mock-groq.js [port]
const http = require('http');
const PORT = parseInt(process.argv[2] || process.env.MOCK_PORT || '7071', 10);
let seed = 42;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

function websiteJSON(p) {
  const name = (p.match(/Business Name: (.*)/) || [])[1] || 'Business';
  const ind = (p.match(/Industry: (.*)/) || [])[1] || 'services';
  return {
    hero: { headline: `${name}: trusted ${ind.toLowerCase()} in your neighbourhood`, subheadline: `Quality ${ind.toLowerCase()} for local customers.`, ctaText: 'Call us today' },
    about: { title: `About ${name}`, content: `${name} is a ${ind.toLowerCase()} business serving local customers with care and consistency. We focus on clear communication and reliable work.` },
    services: [1, 2, 3].map(i => ({ title: `${ind} service ${i}`, description: `A short description of ${ind.toLowerCase()} service ${i}.`, icon: 'star' })),
    features: [{ title: 'Local', description: 'Close to you' }],
    contact: { title: 'Get in touch', description: 'Call or WhatsApp us.' },
    seo: { title: `${name} | ${ind}`, description: `${name} offers ${ind.toLowerCase()} services for local customers. Visit, call or WhatsApp to book today.`, keywords: [name, ind, `${ind} near me`] }
  };
}
function marketingJSON() {
  return {
    targetAudience: { primary: 'Local customers', painPoints: ['Hard to find reliable options', 'No online presence'] },
    channels: ['Google Business Profile', 'WhatsApp Business', 'Instagram'].map(n => ({ name: n, why: 'Reaches local customers', firstAction: 'Set up profile' })),
    contentIdeas: ['Before/after photos', 'Customer FAQ', 'Behind the scenes', 'Festival offer post', 'How-to tip'],
    seoKeywords: ['near me', 'best local', 'affordable', 'open now', 'home delivery', 'Hyderabad', 'reviews', 'price'],
    weeklyPlan: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map(d => ({ day: d, task: 'Post one update' }))
  };
}

http.createServer((req, res) => {
  let body = '';
  req.on('data', c => (body += c));
  req.on('end', () => {
    if (req.url.endsWith('/audio/transcriptions')) {
      // multipart body: answer "next" so the bot replies with the next step; echo the language asked for
      const lang = (body.match(/name="language"\r\n\r\n(\w+)/) || [])[1] || '';
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ text: 'next', language: lang }));
    }
    if (!req.url.endsWith('/chat/completions')) { res.writeHead(404); return res.end('{}'); }
    const prompt = JSON.parse(body || '{}').messages?.map(m => m.content).join('\n') || '';
    const r = rnd();
    setTimeout(() => {
      if (r < 0.08) { res.writeHead(500, { 'content-type': 'application/json' }); return res.end('{"error":"mock 500"}'); }
      const ids = [...prompt.matchAll(/^(c\d+): /gm)].map(m => m[1]);
      let content = prompt.includes('Return {"estimates"') ? JSON.stringify({ estimates: ids.map((id, i) => ({ id, amount: i === 0 ? null : 10000 + i * 1000, note: 'mock estimate' })) })
        : prompt.includes('Return {"items"') ? JSON.stringify({ items: ['Mock item one for this idea', 'Mock item two', 'Mock item three'] })
        : prompt.includes('Return {"tasks"') ? JSON.stringify({ tasks: [{ stage: 'research', title: 'Visit 3 nearby offices at lunch time', why: 'Mock tailored task' }, { stage: 'nowhere', title: 'Ignored' }] })
        : prompt.includes('Return {"translations"') ? JSON.stringify({ translations: JSON.parse(prompt.slice(prompt.lastIndexOf('\n[') + 1)).map(t => `${/to Telugu/.test(prompt) ? '[te]' : '[hi]'} ${t}`) })
        : prompt.includes('Return {"answer"') ? JSON.stringify({ answer: /Reply in simple Telugu/.test(prompt) ? 'తెలుగులో మాక్ సమాధానం: ముందుగా ప్రొవిజనల్ పేటెంట్ ఫైల్ చేయండి.' : 'Mock mentor answer: start with the provisional patent and check the official IP India page.' })
        : prompt.includes('marketing plan') ? JSON.stringify(marketingJSON()) : JSON.stringify(websiteJSON(prompt));
      if (r < 0.15) content = content.slice(0, Math.floor(content.length / 2)); // broken JSON
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: { role: 'assistant', content } }],
        usage: { prompt_tokens: Math.round(prompt.length / 4), completion_tokens: Math.round(content.length / 4) }
      }));
    }, 150 + Math.floor(rnd() * 450));
  });
}).listen(PORT, () => console.log(`mock groq on ${PORT}`));
