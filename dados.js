// Regras da aplicação, sem interface: datas, horário, valores e cópia de segurança.
// Valores em cêntimos (inteiros), datas em 'AAAA-MM-DD' e horas em 'HH:MM', sempre na hora local.
export const VAZIO = () => ({ versao: 1, alunas: [], aulas: [], pagamentos: [], ultimaCopia: null });
export const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const dois = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
export const deIso = s => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d); };
export const maisDias = (s, n) => { const d = deIso(s); return iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
export const segunda = s => maisDias(s, -((deIso(s).getDay() + 6) % 7));
// Dias da grelha de um mês 'AAAA-MM': semanas completas, de segunda a domingo.
export function grelhaMes(mes) {
  const dias = [];
  for (let d = segunda(mes + '-01'); d.slice(0, 7) <= mes || dias.length % 7; d = maisDias(d, 1)) dias.push(d);
  return dias;
}
export const minutos = h => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };

// '12,50' → 1250. Devolve null se o texto não for um valor válido.
export function lerEuros(t) {
  const s = String(t).trim().replace(/\s|€/g, '').replace(',', '.');
  return /^\d{1,6}(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null;
}
export const euros = c => (c / 100).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
export const precoAula = (aluna, dur) => Math.round(aluna.preco * dur / 60);

// Aulas entre duas datas: as gravadas mais as repetições semanais ainda sem registo.
export function aulasEntre(e, de, ate) {
  const saida = e.aulas.filter(a => a.data >= de && a.data <= ate).map(a => ({ ...a, chave: a.id }));
  const gravadas = new Set(e.aulas.filter(a => a.horarioId).map(a => a.horarioId + a.horarioData));
  for (const al of e.alunas) for (const h of al.horario) {
    let d = de > h.desde ? de : h.desde;
    d = maisDias(d, (h.dia - deIso(d).getDay() + 7) % 7);
    const fim = h.ate && h.ate < ate ? h.ate : ate;
    for (; d <= fim; d = maisDias(d, 7)) {
      if (gravadas.has(h.id + d)) continue;
      saida.push({ chave: `v:${h.id}:${d}`, id: null, alunaId: al.id, data: d, hora: h.hora, dur: h.dur,
        estado: 'marcada', cobrar: false, valor: precoAula(al, h.dur), temas: [], sumario: '', tpc: '',
        horarioId: h.id, horarioData: d });
    }
  }
  return saida.sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
}

export const passou = (a, agora) => {
  const h = iso(agora);
  return a.data < h || (a.data === h && minutos(a.hora) + a.dur <= agora.getHours() * 60 + agora.getMinutes());
};
export const porConfirmar = (e, agora) =>
  aulasEntre(e, maisDias(iso(agora), -180), iso(agora)).filter(a => a.estado === 'marcada' && passou(a, agora));

export const cobrada = a => a.estado === 'dada' || (a.estado === 'falta' && a.cobrar);
export const soma = l => l.reduce((s, x) => s + x.valor, 0);
// Saldo positivo: há crédito. Negativo: está em dívida.
export const saldo = (e, id) => soma(e.pagamentos.filter(p => p.alunaId === id))
  - soma(e.aulas.filter(a => a.alunaId === id && cobrada(a)));

// Aulas ainda por pagar, contando que os pagamentos cobrem primeiro as mais antigas.
export function aulasPorPagar(e, id) {
  let falta = -saldo(e, id);
  const lista = [];
  for (const a of e.aulas.filter(a => a.alunaId === id && cobrada(a) && a.valor > 0).sort((x, y) => (y.data + y.hora).localeCompare(x.data + x.hora))) {
    if (falta <= 0) break;
    falta -= a.valor; lista.unshift(a);
  }
  return lista; // da mais antiga para a mais recente; a primeira pode já estar paga em parte
}
export const porPagar = (e, id) => { const l = aulasPorPagar(e, id); return { n: l.length, desde: l[0]?.data ?? null }; };

// Férias: aulas ainda marcadas entre duas datas, de uma aluna ou de todas (id vazio).
export const aulasDeFerias = (e, de, ate, id) => aulasEntre(e, de, ate).filter(a => a.estado === 'marcada' && (!id || a.alunaId === id));
export function cancelar(e, aulas) {
  for (const { chave, ...a } of aulas) {
    const gravada = a.id && e.aulas.find(x => x.id === a.id);
    if (gravada) gravada.estado = 'cancelada'; else e.aulas.push({ ...a, id: novoId(), estado: 'cancelada' });
  }
}

// Ano letivo (setembro a agosto) a que pertence um mês 'AAAA-MM'.
export function anoLetivo(mes) {
  const [a, m] = mes.split('-').map(Number), inicio = m >= 9 ? a : a - 1;
  return { nome: `${inicio}/${dois((inicio + 1) % 100)}`, meses: Array.from({ length: 12 }, (_, i) => iso(new Date(inicio, 8 + i, 1)).slice(0, 7)) };
}

export const testesEntre = (e, de, ate) => e.alunas.filter(a => !a.arquivada).flatMap(a => a.testes.filter(t => t.data >= de && t.data <= ate).map(t => ({ ...t, alunaId: a.id })))
  .sort((x, y) => x.data.localeCompare(y.data));

// Muda um horário semanal a partir de novo.desde. As aulas anteriores ficam no horário antigo.
// As já registadas ou desmarcadas dessa data em diante passam para o novo, para não aparecerem outra vez.
export function mudarHorario(e, aluna, h, novo) {
  const antigo = h.id;
  let id = antigo;
  if (novo.desde <= h.desde) Object.assign(h, novo);
  else {
    id = novoId();
    aluna.horario.push({ id, ...novo, ate: h.ate });
    h.ate = maisDias(novo.desde, -1);
  }
  for (const a of e.aulas) if (a.horarioId === antigo && a.horarioData >= novo.desde) {
    a.horarioId = id; a.horarioData = maisDias(segunda(a.horarioData), (novo.dia + 6) % 7);
  }
}

// Matéria dada: { idDoTema: data da primeira aula, ou '' se foi marcada à mão }.
export function materiaDada(e, aluna) {
  const m = {};
  for (const t of aluna.temas) m[t] = '';
  for (const a of e.aulas.filter(a => a.alunaId === aluna.id && a.estado === 'dada').sort((x, y) => y.data.localeCompare(x.data)))
    for (const t of a.temas) m[t] = a.data;
  return m;
}

// Aulas a mostrar no Google Calendar: dos últimos 30 dias às próximas 8 semanas, sem as canceladas.
// A chave de uma aula semanal não muda quando a aula é registada ou remarcada.
export function eventosGoogle(e, hoje) {
  const de = maisDias(hoje, -30), ate = maisDias(hoje, 56);
  const instante = (d, min) => { const x = deIso(d); return new Date(x.getFullYear(), x.getMonth(), x.getDate(), 0, min).getTime(); };
  const nome = new Map(e.alunas.map(a => [a.id, a.nome]));
  return { versao: 1, de: instante(de, 0), ate: instante(maisDias(ate, 1), 0),
    aulas: aulasEntre(e, de, ate).filter(a => a.estado !== 'cancelada').map(a => ({
      chave: a.horarioId ? `h:${a.horarioId}:${a.horarioData}` : `a:${a.id}`,
      titulo: `Explicação: ${nome.get(a.alunaId)}${a.estado === 'falta' ? ' (faltou)' : ''}`,
      inicio: instante(a.data, minutos(a.hora)), fim: instante(a.data, minutos(a.hora) + a.dur) })) };
}

// Valida e reconstrói uma cópia de segurança. Lança erro se algo não estiver certo.
export function lerCopia(texto) {
  const o = JSON.parse(texto);
  const ok = (c, m) => { if (!c) throw new Error(m); };
  const txt = v => typeof v === 'string' ? v : '';
  const id = v => { ok(typeof v === 'string' && /^[\w-]{1,80}$/.test(v), 'identificador inválido'); return v; };
  const data = v => { ok(/^\d{4}-\d\d-\d\d$/.test(v) && iso(deIso(v)) === v, 'data inválida'); return v; };
  const hora = v => { ok(/^([01]\d|2[0-3]):[0-5]\d$/.test(v), 'hora inválida'); return v; };
  const int = (v, min, max) => { ok(Number.isInteger(v) && v >= min && v <= max, 'número inválido'); return v; };
  const temas = v => (Array.isArray(v) ? v : []).map(id);
  ok(o && o.versao === 1 && [o.alunas, o.aulas, o.pagamentos].every(Array.isArray), 'não é uma cópia desta aplicação');
  const e = VAZIO();
  e.alunas = o.alunas.map(a => ({ id: id(a.id), nome: txt(a.nome), programa: ['10', '11', '12', 'sec'].includes(a.programa) ? a.programa : '',
    preco: int(a.preco, 0, 1e8), notas: txt(a.notas), arquivada: a.arquivada === true, temas: temas(a.temas),
    testes: (Array.isArray(a.testes) ? a.testes : []).map(t => ({ id: id(t.id), data: data(t.data), nome: txt(t.nome) })), // não existia até à versão 6
    horario: (a.horario || []).map(h => ({ id: id(h.id), dia: int(h.dia, 0, 6), hora: hora(h.hora), dur: int(h.dur, 5, 600),
      desde: data(h.desde), ate: h.ate ? data(h.ate) : null })) }));
  const existe = new Set(e.alunas.map(a => a.id));
  const aluna = v => { ok(existe.has(v), 'registo sem aluna'); return v; };
  e.aulas = o.aulas.map(a => { ok(['marcada', 'dada', 'falta', 'cancelada'].includes(a.estado), 'estado inválido');
    return { id: id(a.id), alunaId: aluna(a.alunaId), data: data(a.data), hora: hora(a.hora), dur: int(a.dur, 5, 600), estado: a.estado,
      cobrar: a.cobrar === true, valor: int(a.valor, 0, 1e8), temas: temas(a.temas), sumario: txt(a.sumario), tpc: txt(a.tpc),
      horarioId: a.horarioId ? id(a.horarioId) : null, horarioData: a.horarioData ? data(a.horarioData) : null }; });
  e.pagamentos = o.pagamentos.map(p => ({ id: id(p.id), alunaId: aluna(p.alunaId), data: data(p.data), valor: int(p.valor, 1, 1e8),
    metodo: txt(p.metodo), aulaId: p.aulaId ? id(p.aulaId) : null }));
  e.ultimaCopia = o.ultimaCopia ? data(o.ultimaCopia) : null;
  return e;
}
