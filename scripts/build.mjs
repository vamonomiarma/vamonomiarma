// Genera la web estática de vamonomiarma.com en _site/ a partir de los archivos del repositorio.
// - index.html (con enlaces a cada evento, índice y enlaces legales)
// - evento/<slug>/index.html, una página por evento
// - lugar/<slug>/index.html, una página por sala o recinto con 2 o más eventos
// - privacidad/ y aviso-legal/ (esta última solo si legal.json trae nombre, nif y email)
// - sitemap.xml
// Se ejecuta en GitHub Actions en cada cambio de la rama main.
import fs from 'node:fs';
import path from 'node:path';

const SITE = 'https://vamonomiarma.com';
const GOATCOUNTER = '<script data-goatcounter="https://vamonomiarma.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script>';
const OUT = '_site';
const AWIN_ID = '3208486';
const root = process.cwd();
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const exists = f => fs.existsSync(path.join(root, f));

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const write = (rel, content) => {
  const p = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
};

// ---------- datos ----------
const loadJs = f => {
  const m = /=\s*(\{[\s\S]*\})\s*;?\s*$/.exec(read(f));
  if (!m) throw new Error('No se pudo leer ' + f);
  return JSON.parse(m[1]);
};
const parts = ['datos-1.js', 'datos-2.js'].filter(exists).map(loadJs);
if (!parts.length) throw new Error('No hay archivos de datos');
const actualizado = parts[0].actualizado;
const sizes = parts.map(p => p.eventos.length);
const eventos = parts.flatMap(p => p.eventos);

let legal = {};
if (exists('legal.json')) { try { legal = JSON.parse(read('legal.json')); } catch (e) { console.warn('legal.json no es válido'); } }
const hasAviso = !!(legal.nombre && legal.nif && legal.email);

// ---------- utilidades ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const slugify = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/ñ/g, 'n').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/g, '');
const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const fmtDate = s => { const d = parseD(s); return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`; };
const fmtShort = s => { const d = parseD(s); return `${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`; };
// Horario de Madrid: +02:00 entre el último domingo de marzo y el último domingo de octubre.
const lastSunday = (y, m) => { const d = new Date(Date.UTC(y, m + 1, 0)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d; };
const madridOffset = s => { const d = parseD(s), y = d.getUTCFullYear(); return d >= lastSunday(y, 2) && d < lastSunday(y, 9) ? '+02:00' : '+01:00'; };
const isoStart = e => { const m = /^(\d{1,2})[:.](\d{2})/.exec(e.h || ''); return m ? `${e.d}T${m[1].padStart(2, '0')}:${m[2]}:00${madridOffset(e.d)}` : e.d; };
const buyLink = e => {
  if (!e.e) return null;
  try {
    const u = new URL(e.e);
    if (u.protocol !== 'https:') return null;
    if (/(^|\.)entradas\.com$/.test(u.hostname)) return { href: 'https://www.awin1.com/cread.php?awinmid=24761&awinaffid=' + AWIN_ID + '&ued=' + encodeURIComponent(e.e), aff: true };
    return { href: e.e, aff: false };
  } catch { return null; }
};
const isFree = e => /\b(gratis|gratuit[oa]s?|entrada libre)\b/i.test(String(e.p || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
const venueName = l => String(l || '').split(/,| \(/)[0].trim();

// ---------- slugs ----------
const used = new Set();
for (const e of eventos) {
  let base = (slugify(e.t) || 'evento') + '-' + e.d;
  let s = base, i = 2;
  while (used.has(s)) s = base + '-' + i++;
  used.add(s);
  e.u = s;
}
const venues = new Map();
for (const e of eventos) {
  const name = venueName(e.l);
  if (!name || /^consultar$/i.test(name) || /^calles/i.test(name)) continue;
  const k = slugify(name);
  if (!k) continue;
  if (!venues.has(k)) venues.set(k, { name, items: [] });
  venues.get(k).items.push(e);
}
const venueList = [...venues.entries()].filter(([, v]) => v.items.length >= 2).sort((a, b) => a[1].name.localeCompare(b[1].name, 'es'));
const venueOf = e => { const k = slugify(venueName(e.l)); const v = venues.get(k); return v && v.items.length >= 2 ? k : null; };
const byDate = (a, b) => a.d.localeCompare(b.d) || String(a.h).localeCompare(String(b.h));

// ---------- plantilla común ----------
const CSS = `:root{color-scheme:light dark;--bg:light-dark(#fff,#0c1a33);--ink:light-dark(#0f1e3a,#eef2fa);--soft:light-dark(#5a6680,#a9b4cc);--blue:#143f86;--blue2:light-dark(#e8eefa,#15284d);--albero:#e8a92a;--line:light-dark(#dfe5f0,#24365c)}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:inherit}header.top{background:var(--blue);color:#fff;padding:14px max(5vw,16px)}header.top a{text-decoration:none;font-weight:800;font-size:22px}header.top a b{color:var(--albero)}
.tiles{height:14px;background:repeating-linear-gradient(90deg,#fff 0 22px,var(--albero) 22px 26px,#fff 26px 48px,var(--blue) 48px 52px)}
main{max-width:860px;margin:0 auto;padding:28px max(5vw,16px) 48px}h1{font-size:clamp(30px,5vw,44px);line-height:1.1;margin:0 0 12px}h2{font-size:24px;margin:36px 0 10px}
.crumbs{font-size:14px;color:var(--soft);margin-bottom:14px}.crumbs a{color:var(--soft)}
.card{background:var(--blue2);border-radius:12px;padding:18px 20px;margin:16px 0}.card dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 16px;margin:0}.card dt{font-weight:700}.card dd{margin:0}
.tag{display:inline-block;font-size:13px;font-weight:700;padding:2px 10px;border-radius:10px;background:var(--albero);color:#13203d}
.btn{display:inline-block;background:var(--albero);color:#13203d;font-weight:700;text-decoration:none;padding:12px 20px;border-radius:24px;margin:8px 10px 8px 0}.btn.alt{background:transparent;border:2px solid var(--line);color:var(--ink)}
.note{color:var(--soft);font-size:14px}ul.list{list-style:none;padding:0;margin:0}ul.list li{padding:10px 0;border-top:1px solid var(--line)}ul.list li a{font-weight:600}ul.list .meta{display:block;color:var(--soft);font-size:15px}
footer{background:var(--blue);color:#dbe5fb;font-size:15px;padding:24px max(5vw,16px)}footer a{color:#fff}`;

const page = ({ title, desc, canonical, body, jsonld, crumbs }) => `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="vamonomiarma">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${SITE}/portada-sevilla.jpg">
<meta property="og:locale" content="es_ES">
<style>${CSS}</style>
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body>
<header class="top"><a href="/">vamonomiarma <b>· qué hacer en Sevilla</b></a></header>
<div class="tiles"></div>
<main>
${crumbs ? `<nav class="crumbs" aria-label="Migas de pan">${crumbs}</nav>` : ''}
${body}
</main>
<footer><p>vamonomiarma · agenda de conciertos, teatro y planes en Sevilla, actualizada varias veces al día. Horarios y precios pueden cambiar: confirma siempre en la fuente antes de ir.</p>
<p><a href="/">Agenda completa</a> · <a href="/privacidad/">Privacidad y cookies</a>${hasAviso ? ' · <a href="/aviso-legal/">Aviso legal</a>' : ''}</p></footer>
${GOATCOUNTER}
</body>
</html>
`;

const itemLi = e => `<li><a href="/evento/${esc(e.u)}/">${esc(e.t)}</a><span class="meta">${esc(fmtShort(e.d))}${e.f ? ' – ' + esc(fmtShort(e.f)) : ''} · ${esc(e.l)}${e.b ? ' (' + esc(e.b) + ')' : ''} · ${esc(e.p)}</span></li>`;

// ---------- páginas de evento ----------
const urls = [{ loc: SITE + '/', freq: 'hourly', pri: '1.0' }];
for (const e of eventos) {
  const canonical = `${SITE}/evento/${e.u}/`;
  const vk = venueOf(e);
  const b = buyLink(e);
  const fecha = e.f ? `Del ${fmtDate(e.d)} al ${fmtDate(e.f)}` : fmtDate(e.d);
  const agotado = /agotad/i.test(e.n || '');
  const venta = agotado ? 'Agotadas total o parcialmente: mira la nota y la fuente' : e.v ? (e.v === 'ya' ? 'Entradas ya a la venta' : `Salen a la venta el ${fmtDate(e.v)}${e.vh ? ' a las ' + e.vh : ''}`) : '';
  const related = eventos.filter(x => x !== e && x.c === e.c).sort(byDate).slice(0, 8);
  const sameVenue = vk ? venues.get(vk).items.filter(x => x !== e).sort(byDate).slice(0, 8) : [];
  const desc = `${e.t} en Sevilla: ${e.f ? 'del ' + fmtShort(e.d) + ' al ' + fmtShort(e.f) : fmtDate(e.d)}${/^\d/.test(e.h || '') ? ', ' + e.h : ''}, ${e.l}. Precio: ${e.p}.${venta ? ' ' + venta + '.' : ''}`.slice(0, 300);
  const jsonld = {
    '@context': 'https://schema.org', '@type': 'Event', name: e.t, startDate: isoStart(e),
    ...(e.f ? { endDate: e.f } : {}),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: { '@type': 'Place', name: e.l, address: { '@type': 'PostalAddress', addressLocality: 'Sevilla', addressRegion: 'Andalucía', addressCountry: 'ES' } },
    image: [`${SITE}/portada-sevilla.jpg`],
    ...(e.n ? { description: e.n } : {}),
    ...(b || isFree(e) ? { offers: { '@type': 'Offer', url: b ? b.href : canonical, ...(isFree(e) ? { price: 0, priceCurrency: 'EUR' } : {}), ...(agotado ? {} : { availability: 'https://schema.org/InStock' }) } } : {}),
  };
  const body = `<span class="tag">${esc(e.c)}</span>
<h1>${esc(e.t)}</h1>
<div class="card"><dl>
<dt>Cuándo</dt><dd>${esc(fecha)}</dd>
<dt>Hora</dt><dd>${esc(e.h || 'Consultar')}</dd>
<dt>Dónde</dt><dd>${vk ? `<a href="/lugar/${esc(vk)}/">${esc(e.l)}</a>` : esc(e.l)}, Sevilla</dd>
${e.b ? `<dt>Barrio</dt><dd>${esc(e.b)}</dd>` : ''}
<dt>Precio</dt><dd>${esc(e.p)}</dd>
${venta ? `<dt>Entradas</dt><dd>${esc(venta)}</dd>` : ''}
</dl></div>
${e.n ? `<p>${esc(e.n)}</p>` : ''}
<p>${b ? `<a class="btn" href="${esc(b.href)}" target="_blank" rel="${b.aff ? 'sponsored ' : ''}noopener">Comprar entradas</a>` : ''}<a class="btn alt" href="${esc(e.s)}" target="_blank" rel="noopener">${b ? 'Ver la fuente' : 'Ver la fuente y las entradas'}</a></p>
${b && b.aff ? '<p class="note">Enlace de afiliado a la venta oficial: si compras a través de él podemos recibir una pequeña comisión, sin coste extra para ti.</p>' : ''}
<p class="note">Datos actualizados el ${esc(fmtDate(actualizado))}. Horarios y precios pueden cambiar: confírmalos en la fuente antes de ir.</p>
${sameVenue.length ? `<h2>Más planes en ${esc(venues.get(vk).name)}</h2><ul class="list">${sameVenue.map(itemLi).join('')}</ul>` : ''}
${related.length ? `<h2>Más planes de ${esc(e.c)} en Sevilla</h2><ul class="list">${related.map(itemLi).join('')}</ul>` : ''}
<p><a class="btn alt" href="/">Ver toda la agenda de Sevilla</a></p>`;
  write(`evento/${e.u}/index.html`, page({
    title: `${e.t} en Sevilla · ${fmtShort(e.d)}${e.f ? '–' + fmtShort(e.f) : ''} · entradas y horario`,
    desc, canonical, body, jsonld,
    crumbs: `<a href="/">Agenda de Sevilla</a> › ${vk ? `<a href="/lugar/${esc(vk)}/">${esc(venues.get(vk).name)}</a> › ` : ''}${esc(e.t)}`,
  }));
  urls.push({ loc: canonical, freq: 'daily', pri: '0.8' });
}

// ---------- páginas de lugar ----------
for (const [k, v] of venueList) {
  const canonical = `${SITE}/lugar/${k}/`;
  const items = [...v.items].sort(byDate);
  const body = `<h1>Conciertos y planes en ${esc(v.name)} (Sevilla)</h1>
<p>Próximos eventos en ${esc(v.name)}: fechas, horarios, precios y cuándo salen a la venta las entradas. ${items.length} planes en la agenda.</p>
<ul class="list">${items.map(itemLi).join('')}</ul>
<p><a class="btn alt" href="/">Ver toda la agenda de Sevilla</a></p>`;
  write(`lugar/${k}/index.html`, page({
    title: `${v.name}: conciertos, agenda y entradas · Sevilla`,
    desc: `Agenda de ${v.name} en Sevilla: próximos conciertos y espectáculos, fechas, horarios, precios y venta de entradas.`,
    canonical, body,
    crumbs: `<a href="/">Agenda de Sevilla</a> › ${esc(v.name)}`,
  }));
  urls.push({ loc: canonical, freq: 'daily', pri: '0.7' });
}

// ---------- páginas legales ----------
const contacto = legal.email ? `<a href="mailto:${esc(legal.email)}">${esc(legal.email)}</a>` : 'el formulario o las redes indicadas en la web';
write('privacidad/index.html', page({
  title: 'Privacidad y cookies · vamonomiarma',
  desc: 'Cómo trata vamonomiarma.com tus datos, qué guarda en tu navegador y cómo funcionan los enlaces de afiliado.',
  canonical: `${SITE}/privacidad/`,
  body: `<h1>Privacidad y cookies</h1>
${legal.nombre ? `<p><strong>Responsable:</strong> ${esc(legal.nombre)}${legal.nif ? ', NIF ' + esc(legal.nif) : ''}. Contacto: ${contacto}.</p>` : ''}
<h2>Qué datos recogemos</h2>
<p>vamonomiarma.com no tiene registro de usuarios, formularios ni publicidad, y no crea perfiles de los visitantes.</p>
<h2>Estadísticas de visitas</h2>
<p>Para saber cuántas personas visitan la web y qué páginas interesan más, usamos <a href="https://www.goatcounter.com/" rel="noopener">GoatCounter</a>, un contador de visitas que no usa cookies, no guarda tu dirección IP completa ni crea perfiles, y no permite identificarte. Solo registra datos agregados, como la página vista, la web desde la que llegas, el tipo de dispositivo y el país. Al no usar cookies ni identificadores, no requiere tu consentimiento.</p>
<h2>Qué guarda la web en tu navegador</h2>
<p>Solo los filtros que eliges en la agenda (por ejemplo, «Próximos 7 días» o «Conciertos»), para recordarlos en tu próxima visita. Se guardan en el almacenamiento local de tu propio navegador, no se envían a ningún servidor y puedes borrarlos cuando quieras desde los ajustes del navegador. Al ser imprescindibles para una función que tú pides, no requieren consentimiento.</p>
<h2>Alojamiento</h2>
<p>La web se aloja en GitHub Pages (GitHub, Inc.). Como cualquier servidor web, GitHub puede registrar datos técnicos de la conexión, como la dirección IP, por motivos de seguridad. Puedes consultar su política de privacidad en <a href="https://docs.github.com/es/site-policy/privacy-policies/github-general-privacy-statement" rel="noopener">docs.github.com</a>.</p>
<h2>Enlaces de afiliado</h2>
<p>Algunos botones de «Comprar entradas» son enlaces de afiliado de Awin para Entradas.com. Si pulsas uno, Awin y Entradas.com pueden usar sus propias cookies para saber que llegaste desde aquí; si compras, podemos recibir una pequeña comisión, sin coste extra para ti. Esas cookies son de esas empresas, se rigen por sus políticas y solo se crean si pulsas el enlace. Siempre enlazamos a la venta oficial, nunca a reventa.</p>
<h2>Enlaces a otras webs</h2>
<p>Cada evento enlaza a su fuente (webs de salas, agendas y medios). Al salir de vamonomiarma.com se aplican las políticas de esas webs.</p>
<p class="note">Última revisión: ${esc(fmtDate(actualizado))}.</p>`,
}));
urls.push({ loc: `${SITE}/privacidad/`, freq: 'monthly', pri: '0.2' });
if (hasAviso) {
  write('aviso-legal/index.html', page({
    title: 'Aviso legal · vamonomiarma',
    desc: 'Aviso legal de vamonomiarma.com.',
    canonical: `${SITE}/aviso-legal/`,
    body: `<h1>Aviso legal</h1>
<p>En cumplimiento de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico (LSSI), se informa de los datos del titular de este sitio web:</p>
<div class="card"><dl>
<dt>Titular</dt><dd>${esc(legal.nombre)}</dd>
<dt>NIF</dt><dd>${esc(legal.nif)}</dd>
${legal.domicilio ? `<dt>Domicilio</dt><dd>${esc(legal.domicilio)}</dd>` : ''}
<dt>Correo</dt><dd>${contacto}</dd>
<dt>Sitio web</dt><dd>vamonomiarma.com</dd>
</dl></div>
<h2>Objeto</h2>
<p>vamonomiarma.com es una agenda informativa de conciertos, espectáculos y planes en Sevilla. La información se recopila de fuentes públicas, que se enlazan en cada evento. Fechas, horarios y precios pueden cambiar sin previo aviso: confírmalos siempre en la fuente o en la venta oficial.</p>
<h2>Responsabilidad</h2>
<p>El titular no organiza los eventos ni vende entradas, y no se hace responsable de cambios, cancelaciones o errores en la información de terceros. Los enlaces a otras webs se ofrecen como referencia; el titular no controla su contenido.</p>
<h2>Enlaces de afiliado</h2>
<p>Algunos enlaces de compra son de afiliado: si compras a través de ellos, el titular puede recibir una comisión sin coste adicional para ti.</p>
<h2>Propiedad intelectual</h2>
<p>El diseño y los textos propios de la web pertenecen al titular. Los nombres de artistas, recintos y marcas pertenecen a sus respectivos dueños.</p>`,
  }));
  urls.push({ loc: `${SITE}/aviso-legal/`, freq: 'monthly', pri: '0.2' });
}

// ---------- datos con slug para la portada ----------
let pos = 0;
parts.forEach((p, i) => {
  const chunk = eventos.slice(pos, pos + sizes[i]); pos += sizes[i];
  write(`datos-${i + 1}.js`, `window.DATOS_${i + 1} = ${JSON.stringify({ actualizado, eventos: chunk })};\n`);
});

// ---------- portada ----------
let index = read('index.html');
const rep = (from, to, label) => { if (index.includes(from)) index = index.split(from).join(to); else console.warn('Aviso: no encontrado en index.html:', label); };
rep('<h3>${esc(e.t)}</h3>', '<h3>${e.u ? `<a class="evlink" href="/evento/${esc(e.u)}/">${esc(e.t)}</a>` : esc(e.t)}</h3>', 'títulos de eventos');
rep('</head>', `<link rel="canonical" href="${SITE}/">
<meta property="og:type" content="website"><meta property="og:site_name" content="vamonomiarma"><meta property="og:title" content="vamonomiarma · Qué hacer en Sevilla"><meta property="og:url" content="${SITE}/"><meta property="og:image" content="${SITE}/portada-sevilla.jpg"><meta property="og:locale" content="es_ES">
<style>.evlink{text-decoration:none}.evlink:hover{text-decoration:underline}#indice{max-width:1240px;margin:0 auto;padding:0 max(5vw,16px) 28px}#indice summary{cursor:pointer;font-weight:700;padding:10px 0}#indice ul{columns:2 320px;padding-left:18px;font-size:15px}#indice li{break-inside:avoid;margin:2px 0}.legal-links a{color:#fff}</style>
</head>`, 'head');
const indexList = [...eventos].sort(byDate).map(e => `<li><a href="/evento/${esc(e.u)}/">${esc(e.t)}</a> · ${esc(fmtShort(e.d))}</li>`).join('');
const venueLinks = venueList.map(([k, v]) => `<li><a href="/lugar/${esc(k)}/">${esc(v.name)}</a> (${v.items.length})</li>`).join('');
rep('<div class="tiles"></div>\n<footer', `<section id="indice"><details><summary>Todos los planes de la agenda (${eventos.length})</summary><ul>${indexList}</ul></details><details><summary>Agenda por salas y recintos (${venueList.length})</summary><ul>${venueLinks}</ul></details></section>
<div class="tiles"></div>
<footer`, 'índice antes del pie');
rep('</footer>', ` <p class="legal-links" style="max-width:1240px;margin:20px auto 0"><a href="/privacidad/">Privacidad y cookies</a>${hasAviso ? ' · <a href="/aviso-legal/">Aviso legal</a>' : ''}</p>
</footer>`, 'pie');
rep('ni carga servicios de terceros.', 'y solo usa un contador de visitas anónimo y sin cookies (GoatCounter).', 'texto de privacidad del pie');
rep('</body>', `${GOATCOUNTER}\n</body>`, 'contador de visitas');
write('index.html', index);

// ---------- archivos estáticos ----------
for (const f of ['portada-sevilla.jpg', 'CNAME', 'robots.txt']) if (exists(f)) fs.copyFileSync(path.join(root, f), path.join(OUT, f));
write('404.html', page({ title: 'Página no encontrada · vamonomiarma', desc: 'Esta página no existe o el evento ya ha pasado.', canonical: `${SITE}/`, body: '<h1>Este plan ya no está en la agenda</h1><p>Puede que el evento ya haya pasado o que la dirección no sea correcta.</p><p><a class="btn" href="/">Ver la agenda de Sevilla</a></p>' }));

// ---------- sitemap ----------
const today = new Date().toISOString().slice(0, 10);
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${esc(u.loc)}</loc><lastmod>${today}</lastmod><changefreq>${u.freq}</changefreq><priority>${u.pri}</priority></url>`).join('\n')}
</urlset>
`);
console.log(`OK: ${eventos.length} eventos, ${venueList.length} lugares, ${urls.length} URLs en el sitemap, aviso legal: ${hasAviso ? 'sí' : 'no'}`);
