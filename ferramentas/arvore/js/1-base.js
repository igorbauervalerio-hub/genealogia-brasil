'use strict';
/* Dados, nomes, níveis e parentesco. Tudo que aparece na tela passa por T() ou nome(). */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const D = JSON.parse($('#dados').textContent);
const PES = new Map(D.pessoas.map(p => [p.pos, p]));
const DOCS = new Map(D.documentos.map(d => [d.slug, d]));
const LUG = new Map(D.lugares.map(l => [l.slug, l]));
const FAM = { titulo: 'Nossa família', ramos: {}, fora: [], nomes_curtos: {}, ...D.familia };
const VIVOS = new Set(D.pessoas.filter(p => p.vivo).map(p => p.pos));
const FORA = new Set(FAM.fora); // posições que a família escolheu não pesquisar: ficam em branco
const ESCONDIDO = 'Pessoa viva';
const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const celular = () => innerWidth < 760;

/* O que a página lembra no aparelho. A aparência vale para todas as árvores. A vista, a pessoa e quem está escondido são só desta:
   duas famílias abertas no mesmo aparelho não trocam de lugar uma com a outra. */
const guarda = (() => {
  const lisa = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), esta = `:${lisa(FAM.titulo)}:${lisa((PES.get(1)?.nome || '').split(' ')[0])}`;
  const chave = k => 'nossa-familia:' + k + (['modo', 'foco', 'esconder'].includes(k) ? esta : '');
  return {
    le(k) { try { return localStorage.getItem(chave(k)); } catch { return null; } },
    poe(k, v) { try { localStorage.setItem(chave(k), v); } catch { /* sem lugar para guardar: segue sem lembrar */ } }
  };
})();

const MODOS = ['familia', 'leque', 'arvore', 'datas', 'mapa'];
const lembra = (k, l, padrao) => l.includes(guarda.le(k)) ? guarda.le(k) : padrao;
const comecoEm = () => celular() ? 'familia' : 'leque'; // no celular a árvore inteira fica miúda: começa pela casa de uma pessoa
const estado = {
  aba: 'arvore',
  modo: lembra('modo', MODOS, comecoEm()),
  tema: lembra('tema', ['auto', 'claro', 'escuro'], 'auto'), origem: lembra('origem', ['bandeira', 'bolinha', 'nao'], 'bandeira'),
  pistas: true, esconder: !!FAM.sem_vivos || guarda.le('esconder') === 'sim', geracoes: 10, sel: null, fechados: new Set(),
  irmaos: guarda.le('irmaos') !== 'nao', irmX: new Set(), irm: null, gente: null, falta: 0 // irmX: os grupos que fogem da regra geral. gente: o parente de lado que está na ficha aberta. falta: a posição vazia, quando a ficha é a de uma pergunta
};

/* Claro, escuro ou igual ao aparelho. A escolha só troca a condição dos blocos "prefers-color-scheme:dark" da folha de estilo, de qualquer arquivo.
   Quem pinta em canvas escuta: document.addEventListener('tema', ...) e lê as cores de novo na hora.
   tema.emClaro(f) roda f com a página clara e volta, tudo na mesma tarefa: ninguém vê a troca. f não pode esperar nada. */
const tema = (() => {
  const RX = /\(prefers-color-scheme:\s*dark\)/, blocos = [], aparelho = matchMedia('(prefers-color-scheme: dark)'), metas = $$('meta[name=theme-color]');
  const cata = l => { for (const r of l) { if (r.media && RX.test(r.media.mediaText)) blocos.push([r.media, r.media.mediaText]); if (r.cssRules) cata(r.cssRules); } };
  for (const s of document.styleSheets) cata(s.cssRules);
  const escuro = () => estado.tema === 'auto' ? aparelho.matches : estado.tema === 'escuro';
  const aplica = e => { for (const [m, cru] of blocos) m.mediaText = e ? cru.replace(RX, '(min-width: 0px)') : 'not all'; metas.forEach(m => { m.content = e ? '#000000' : '#fbfbfd'; }); };
  const avisa = () => document.dispatchEvent(new Event('tema'));
  aparelho.addEventListener('change', () => { aplica(escuro()); avisa(); });
  aplica(escuro());
  return {
    get escuro() { return escuro(); },
    poe(t) {
      estado.tema = t; guarda.poe('tema', t); const f = () => { aplica(escuro()); avisa(); };
      if (document.startViewTransition && !calmo()) document.startViewTransition(f); else f();
    },
    emClaro(f) {
      if (!this.escuro) return f(); const r = document.documentElement;
      r.classList.add('sem-anda'); aplica(false); avisa(); try { return f(); } finally { aplica(true); avisa(); void r.offsetWidth; r.classList.remove('sem-anda'); }
    }
  };
})();
const icone = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`; // os desenhos estão no modelo.html

const maiuscula = s => s.charAt(0).toUpperCase() + s.slice(1);
const ger = pos => 32 - Math.clz32(pos);
const ePonteiro = pos => { const p = PES.get(pos); return !!(p && p.mesmo_que && PES.has(p.mesmo_que)); };
const acimaDePonteiro = pos => { for (let q = pos >> 1; q >= 1; q >>= 1) if (ePonteiro(q)) return true; return false; };
const MAXG = Math.max(1, ...[...PES.keys()].filter(q => !FORA.has(q) && !acimaDePonteiro(q)).map(ger));
const ramo = pos => ger(pos) < 3 ? 0 : pos >> (ger(pos) - 3);
const eMulher = pos => { const p = PES.get(pos); return p && p.sexo ? p.sexo === 'F' : pos % 2 === 1; };
/* Um ramo por avô ou avó. O nome vem do familia.json ou dos sobrenomes. */
const RAMOS = Object.fromEntries([[4, 'avô, pai do pai'], [5, 'avó, mãe do pai'], [6, 'avô, pai da mãe'], [7, 'avó, mãe da mãe']].map(([r, de]) => [r, { nome: FAM.ramos[r]?.nome || maiuscula(de), de }]));
const RAMOS_SIM = [4, 5, 6, 7].filter(r => D.pessoas.some(p => !acimaDePonteiro(p.pos) && ramo(p.pos) === r)); // só os que têm gente
const NIVEIS = {
  provado: { rot: 'Provado', diz: 'Um registro de época, que nós lemos, diz o parentesco ou não deixa outra saída.' },
  certo: { rot: 'Certeza da família', diz: 'É pai, mãe ou avô de alguém vivo, ou está numa certidão de casa. A família conhece, mesmo sem a foto do papel aqui.' },
  provavel: { rot: 'Provável', diz: 'Encaixa e nada desmente, mas nenhum registro diz com todas as letras.' },
  familia: { rot: 'Memória da família', diz: 'A família conta ou já estava numa árvore, e ainda não achamos registro.' },
  pista: { rot: 'Possível, é pista', diz: 'Só uma possibilidade. Não conta como antepassado enquanto não houver prova.' },
  falta: { rot: 'Falta descobrir', diz: 'Ninguém sabe ainda.' }
};
const eNivel = k => Object.hasOwn(NIVEIS, k);
const FORCA = { provado: 4, certo: 4, provavel: 3, familia: 2, pista: 1 };
const nivel = pos => { const p = PES.get(pos); return p && eNivel(p.nivel) ? p.nivel : 'familia'; };
const firme = pos => FORCA[nivel(pos)] === 4;
const ePista = pos => !!PES.get(pos) && nivel(pos) === 'pista';

/* Texto */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const chato = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/* A palavra como se fala, só para comparar: Isolina e Izolina, Resende e Rezende, Manoel e Manuel. A mesma conta do monta.py */
const SONS = [[/ph/g, 'f'], [/th/g, 't'], [/ch(?=r)/g, 'c'], [/^h/, ''], [/y/g, 'i'], [/w/g, 'v'], [/k/g, 'c'], [/z/g, 's'], [/c(?=[ei])/g, 's'], [/g(?=[ei])/g, 'j'], [/(?<=[aeiou])[cp](?=t)/g, ''],
  [/(?<=[aeiou])[gm](?=n)/g, ''], [/(.)\1+/g, '$1'], [/m(?![aeiou])/g, 'n'], [/oe(?=l$)/, 'ue'], [/ae(?=s$)/, 'ai']];
const comoSoa = w => SONS.reduce((s, [r, por]) => s.replace(r, por), chato(String(w ?? '').toLowerCase().replace(/ç/g, 's')).replace(/[^a-z0-9]/g, ''));
const LIMITE = new Date().getFullYear() - 110; // quem nasceu até esse ano já morreu, e papel dessa época não cita gente viva
/* Esconder quem está vivo: troca o nome inteiro, e também o primeiro nome sozinho, quando nenhum falecido tem o mesmo.
   O nome de outra pessoa nunca é cortado no meio, e num papel de mais de 110 anos só sai o nome inteiro de quem a família disse que vive.
   Quem enche a lista é o js/1b-familia.js, que conhece todos os parentes: r é [o que trocar, sexo, é o nome inteiro, foi dito que vive],
   outro(texto, de, até) diz se ali o nome é de outra pessoa, e velhos() dá os textos de papel antigo em que há nome igual ao de um vivo. */
const TROCAS = { r: [], fixos: null, outro: () => false, velhos: () => [] };
const ARTIGO = { a: '', o: '', um: '', uma: '', da: 'de ', do: 'de ', na: 'em ', no: 'em ', pela: 'por ', pelo: 'por ', ao: 'a ', 'à': 'a ' };
const trocaVivos = (t, velho, antes = '') => TROCAS.r.reduce((a, [r, sexo, inteiro, dito]) => {
  if (velho && !dito) return a; let fixos = null;
  return a.replace(r, (tudo, art, nm, i) => {
    const de = i + tudo.length - nm.length, ate = i + tudo.length; fixos ||= TROCAS.fixos ? [...a.matchAll(TROCAS.fixos)].map(m => [m.index, m.index + m[0].length]) : [];
    if (fixos.some(([x, y]) => x <= de && y >= ate && y - x > ate - de) || !inteiro && TROCAS.outro(a, de, ate)) return tudo; // "Joaquim Jequitibá" é o avô falecido, e não o neto vivo que tem mais sobrenomes
    const comeco = !(antes + a.slice(0, i)).trim() || /[.!?:“]\s*$/.test(antes + a.slice(0, i)), g = art?.toLowerCase(), s = (!g ? '' : g === 'a' && sexo === 'M' ? 'a ' : ARTIGO[g]) + 'uma pessoa viva'; // "deu a Paulo" não é artigo
    return !comeco ? s : art ? maiuscula(s) : ESCONDIDO;
  });
}, t);
function escondeVivos(t, antes = '') {
  const novo = trocaVivos(t, false, antes); if (novo === t) return t;
  const l = t.toLowerCase(), v = TROCAS.velhos().find(q => q.length < 12 ? q === l : l.includes(q)); if (!v) return novo; // nome curto só vale se for o texto inteiro
  const i = l.indexOf(v), j = i + v.length, a = t.slice(0, i), b = t.slice(i, j); return escondeVivos(a, antes) + trocaVivos(b, true, antes + a) + escondeVivos(t.slice(j), antes + a + b);
}
const aspas = s => s.replace(/"([^"]*)"/g, '\u201c$1\u201d');
const troca = s => { const t = aspas(String(s ?? '')); return estado.esconder ? escondeVivos(t) : t; };
const T = s => esc(troca(s));
const nomeCru = pos => { const p = PES.get(pos); return p ? [p.titulo, p.nome].filter(Boolean).join(' ') : ''; };
const nome = pos => estado.esconder && VIVOS.has(pos) ? ESCONDIDO : nomeCru(pos);
/* O primeiro nome, ou os dois primeiros quando o primeiro é comum demais */
const curto = nm => { const n = nm.split(' '); return /^(Maria|José|João|Anna|Ana|Antonio|Antônio|Antônia|Joanna|Manoel|Francisco)$/.test(n[0]) && n[1] && !/^d[aeo]s?$/.test(n[1]) ? n[0] + ' ' + n[1] : n[0]; };
const primeiro = pos => estado.esconder && VIVOS.has(pos) ? 'pessoa viva' : curto(PES.get(pos)?.nome || '');
const SEM_NOTICIA = 'sem notícia da morte'; // ninguém disse que vive. Fica protegido do mesmo jeito, mas a página não afirma
const anos = p => !p ? '' : VIVOS.has(p.pos) ? (p.sem_noticia ? SEM_NOTICIA : eMulher(p.pos) ? 'viva' : 'vivo') : (p.anos || '');
const semRaiz = () => estado.esconder && VIVOS.has(1); // o nome de quem está na posição 1 não pode aparecer
const daRaiz = () => semRaiz() ? '' : ' de ' + primeiro(1);
const ateRaiz = () => semRaiz() ? 'o começo da árvore' : primeiro(1);

const GRAU = [['', ''], ['pai', 'mãe'], ['avô', 'avó'], ['bisavô', 'bisavó'], ['trisavô', 'trisavó'], ['tataravô', 'tataravó'], ['pentavô', 'pentavó'], ['hexavô', 'hexavó'], ['heptavô', 'heptavó'], ['octavô', 'octavó'], ['nonavô', 'nonavó']];
const GRUPO = ['', 'pais', 'avós', 'bisavós', 'trisavós', 'tataravós', 'pentavós', 'hexavós', 'heptavós', 'octavós', 'nonavós'];
const grau = pos => pos === 1 ? '' : (GRAU[ger(pos) - 1] || ['antepassado', 'antepassada'])[eMulher(pos) ? 1 : 0];
const lado = pos => ger(pos) < 3 ? '' : (pos >> (ger(pos) - 2)) === 2 ? 'pelo lado do pai' : 'pelo lado da mãe';
function parentesco(pos) {
  if (pos === 1) return 'É daqui que a árvore sobe';
  let s = maiuscula(grau(pos)) + daRaiz();
  if (lado(pos)) s += ', ' + lado(pos);
  const n = ger(pos) - 1;
  if (n > 4) s += `. São ${n} gerações acima`;
  return s;
}

/* O caminho até a pessoa 1 */
const caminho = pos => { const r = []; for (; pos > 1; pos >>= 1) r.push(pos); return r; };
const passoDe = pos => { const p = PES.get(pos); return (p && p.passo) || {}; };
const pendurados = pos => [...PES.keys()].filter(q => !ePista(q) && !acimaDePonteiro(q) && q > pos && (q >> (ger(q) - ger(pos))) === pos).length;

/* Documentos de uma pessoa: os que a citam e os que os fatos dela citam */
function docsDe(pos) {
  const p = PES.get(pos); if (!p || VIVOS.has(pos)) return [];
  const s = new Set();
  for (const d of DOCS.values()) if ((d.papeis || []).some(x => x.pos === pos)) s.add(d.slug);
  for (const k of passoDe(pos).docs || []) if (DOCS.has(k)) s.add(k);
  for (const f of p.fatos || []) for (const k of f.docs || []) if (DOCS.has(k)) s.add(k);
  return [...s].map(k => DOCS.get(k)).sort((a, b) => (a.ano || 9999) - (b.ano || 9999));
}
const ramosDoDoc = d => [...new Set((d.papeis || []).map(x => ramo(x.pos)).filter(Boolean))];
/* Com os vivos escondidos, a foto do papel e o link do original mostrariam o nome que o texto tirou: os dois somem junto.
   É a mesma regra do --sem-vivos. O monta.py avisa em cita_vivo quando o papel de alguém vivo já saiu da lista ou quando ninguém leu o que está na foto. A conta fica guardada até a lista de nomes mudar. */
function citaVivo(d) {
  if (!d || !estado.esconder) return false; if (d.cita_vivo) return true; const memo = citaVivo.memo ||= new WeakMap(), m = memo.get(d); if (m?.r === TROCAS.r) return m.v;
  const papeis = d.papeis || [], v = papeis.some(x => VIVOS.has(x.pos)) || [d.titulo, d.transcricao, d.explicacao, d.data, ...papeis.flatMap(x => [x.nome, x.papel])].some(s => s && troca(s) !== aspas(String(s)));
  memo.set(d, { r: TROCAS.r, v }); return v;
}
const temFoto = d => !!D.fotos[d?.foto], foto = d => temFoto(d) && !citaVivo(d) ? D.fotos[d.foto] : null; // foto: a que pode aparecer agora
const lugarNome = s => LUG.has(s) ? LUG.get(s).nome : '';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
function dataBonita(s) {
  if (!s) return '';
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return `${+m[1] === 1 ? '1º' : +m[1]} de ${MESES[m[2] - 1] || m[2]} de ${m[3]}`;
  m = /^(\d{1,2})\/(\d{4})$/.exec(s);
  if (m && MESES[m[1] - 1]) return `${MESES[m[1] - 1]} de ${m[2]}`;
  return s;
}
function diaMes(s) {
  const m = /^(\d{1,2})\/(\d{1,2})\/\d{4}$/.exec(s || '');
  if (m) return `${+m[1] === 1 ? '1º' : +m[1]} de ${MESES[m[2] - 1] || m[2]}`;
  const n = /^(\d{1,2})\/\d{4}$/.exec(s || '');
  if (n && MESES[n[1] - 1]) return MESES[n[1] - 1];
  return '';
}

/* Implexo: outras posições da árvore que são a mesma pessoa */
const canonDe = pos => { const p = PES.get(pos); return p && p.mesmo_que && PES.has(p.mesmo_que) ? p.mesmo_que : pos; };
function outrosLugares(pos) {
  const c = canonDe(pos);
  return [...PES.keys()].filter(q => q !== pos && !FORA.has(q) && !acimaDePonteiro(q) && canonDe(q) === c).sort((a, b) => a - b);
}

/* Quem aparece: pessoa, pista, casa vazia ou "?" */
function casas(maxG, pistas) {
  const m = new Map();
  const anda = pos => {
    const g = ger(pos);
    if (g > maxG) return;
    if (FORA.has(pos)) { m.set(pos, { pos, tipo: 'vazia' }); return; }
    const p = PES.get(pos), ok = p && (pistas || !ePista(pos));
    if (!ok) { m.set(pos, { pos, tipo: 'falta', nivel: 'falta' }); return; }
    m.set(pos, { pos, tipo: 'pessoa', nivel: pos === 1 ? 'raiz' : nivel(pos) });
    if (p.mesmo_que && PES.has(p.mesmo_que)) return; // a ascendência já está na posição canônica
    if (nivel(pos) === 'pista' && !PES.has(2 * pos) && !PES.has(2 * pos + 1)) return; // não se procura além de uma pista
    anda(2 * pos); anda(2 * pos + 1);
  };
  anda(1);
  return m;
}

/* SVG */
const NS = 'http://www.w3.org/2000/svg';
function S(tag, at = {}, ...f) {
  const e = document.createElementNS(NS, tag);
  for (const k in at) if (at[k] != null) e.setAttribute(k, at[k]);
  for (const x of f) if (x != null) e.append(x);
  return e;
}
const n1 = x => Math.round(x * 10) / 10, n2 = x => Math.round(x * 100) / 100;

/* Medir e quebrar nomes */
const medidor = document.createElement('canvas').getContext('2d');
const memo = new Map(), LETRA = Object.fromEntries(['nome', 'ui'].map(k => [k, getComputedStyle(document.documentElement).getPropertyValue('--' + k).trim()]));
/* Mede em 14 pontos, perto do tamanho em que o nome aparece: a letra do aparelho é mais larga quando é pequena.
   Negrito é nome de gente. Sem negrito pode ser nome leve ou data: sem dizer a letra ('nome' ou 'ui'), vale a mais larga. */
function largura(s, negrito, letra) {
  const k = (negrito ? 'b' : letra || 'n') + s;
  if (!memo.has(k)) {
    const mede = l => { medidor.font = `${negrito ? 600 : 400} 14px ${LETRA[l]}`; return medidor.measureText(s).width / 14; };
    memo.set(k, negrito ? mede('nome') : letra ? mede(letra) : Math.max(mede('nome'), mede('ui')));
  }
  return memo.get(k);
}
function pedacos(s) {
  const r = [];
  for (const w of s.split(/\s+/)) {
    if (r.length && /^(d[aeo]s?|de|e)$/i.test(r[r.length - 1].split(' ').pop())) r[r.length - 1] += ' ' + w; else r.push(w);
  }
  return r;
}
const memoQ = new Map();
/* Melhor jeito de partir o nome em n linhas (a linha mais larga fica a menor possível) */
function quebra(s, n) {
  const k = n + '|' + s; if (memoQ.has(k)) return memoQ.get(k);
  const p = pedacos(s); let melhor = null;
  if (p.length >= n) {
    const tenta = (i, falta, linhas) => {
      if (falta === 1) {
        const l = [...linhas, p.slice(i).join(' ')], w = Math.max(...l.map(x => largura(x, true)));
        if (!melhor || w < melhor.w - 1e-6) melhor = { l, w };
        return;
      }
      for (let j = i + 1; j <= p.length - falta + 1; j++) tenta(j, falta - 1, [...linhas, p.slice(i, j).join(' ')]);
    };
    tenta(0, n, []);
  }
  memoQ.set(k, melhor); return melhor;
}

/* Selo da firmeza. A forma diz o nível, mesmo sem cor: ponto cheio, ponto com anel, meio ponto, anel vazio, anel tracejado e "?".
   seloSVG devolve um <g> com centro em cx, cy e raio r. A cor é a do ramo (.t4 a .t7) em volta dele. */
function seloSVG(n, cx, cy, r) {
  const g = S('g', { class: 'sf sf-' + n }), a = .8 * r, anel = at => S('circle', { class: 'an', cx: n2(cx), cy: n2(cy), r: n2(a), 'stroke-width': n2(.23 * r), ...at }), ponto = q => S('circle', { class: 'ch', cx: n2(cx), cy: n2(cy), r: n2(q * r) });
  if (n === 'certo') g.append(anel(), ponto(.42));
  else if (n === 'provavel') g.append(anel(), S('path', { class: 'ch', d: `M${n2(cx)} ${n2(cy - a)}A${n2(a)} ${n2(a)} 0 0 0 ${n2(cx)} ${n2(cy + a)}z` }));
  else if (n === 'familia') g.append(anel());
  else if (n === 'pista') { const p = 2 * Math.PI * a / 8; g.append(anel({ 'stroke-dasharray': `${n2(p * .56)} ${n2(p * .44)}` })); }
  else if (n === 'falta') g.append(S('path', { class: 'in', 'stroke-width': 1.7, transform: `translate(${n2(cx)} ${n2(cy)}) scale(${n2(r / 6.4)})`, d: 'M-2.4-2.4A2.45 2.45 0 1 1 1.250-.25C.4.25 0 .75 0 1.600M0 4.350h.01' }));
  else g.append(ponto(.78));
  return g;
}
const seloHTML = (n, r, classe, L) => `<svg class="${classe} t${r}" viewBox="0 0 ${L} ${L}" aria-hidden="true">${seloSVG(n, L / 2, L / 2, L * .46).outerHTML}</svg>`;
const selo = (n, r = 0) => seloHTML(n, r, 'selo-f', 16);
const amostra = (n, r = 0) => seloHTML(n, r, 'amostra', 18);
/* A casa em miniatura, com o selo, como na árvore: para a legenda */
const casaPequena = (n, r = 0) => { const s = S('svg', { class: 'casaL t' + r, viewBox: '0 0 30 20', 'aria-hidden': 'true' }); if (n !== 'falta') s.append(S('rect', { x: .8, y: .8, width: 28.4, height: 18.4, rx: 5, class: 'casa n-' + n })); s.append(seloSVG(n, 15, 10, 5.6)); return s.outerHTML; };
