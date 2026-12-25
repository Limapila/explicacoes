// Envio das aulas para o Google Calendar, através do script instalado na conta do utilizador.
// O endereço do script funciona como uma palavra-passe: fica só neste aparelho e não vai nas cópias de segurança.
import { eventosGoogle, iso } from './dados.js';

const CHAVE = 'explicacoes-google';
export const google = { url: '', ultima: null, erro: '', emCurso: false, enviado: '' };
try { const g = JSON.parse(localStorage.getItem(CHAVE)); if (g) Object.assign(google, { url: g.url || '', ultima: g.ultima || null, enviado: g.enviado || '' }); } catch { /* sem ligação */ }
const gravar = () => { try { localStorage.setItem(CHAVE, JSON.stringify({ url: google.url, ultima: google.ultima, enviado: google.enviado })); } catch { /* tenta-se na próxima */ } };

export const enderecoValido = u => /^https:\/\/script\.google\.com\/(a\/)?(macros\/)?([\w.-]+\/)*s\/[\w-]{20,}\/exec$/.test(u);
export function ligar(url) { Object.assign(google, { url, ultima: null, erro: '', enviado: '' }); gravar(); }
export function desligar() { ligar(''); }

let obter, aoMudar, relogio, repetir = false;
export function iniciar(f, g) { obter = f; aoMudar = g; }
export function agendar() { if (google.url) { clearTimeout(relogio); relogio = setTimeout(() => sincronizar(), 3000); } }

// Envia o estado completo do período. Repetir não duplica: o script compara antes de escrever.
export async function sincronizar(forcar) {
  if (!google.url) return;
  if (google.emCurso) { repetir = true; return; }
  const e = obter();
  if (!e || !e.alunas.length) return;
  const corpo = JSON.stringify(eventosGoogle(e, iso(new Date()))), url = google.url;
  if (corpo === google.enviado && !forcar) return;
  google.emCurso = true; google.erro = ''; aoMudar();
  let erro = '';
  try {
    const r = await fetch(url, { method: 'POST', body: corpo, credentials: 'omit' });
    const texto = await r.text();
    let o; try { o = JSON.parse(texto); } catch { throw new Error('O endereço não respondeu como esperado. Confirma que o acesso do script é "Qualquer pessoa".'); }
    if (!o.ok) throw new Error('O Google recusou: ' + o.erro);
  } catch (x) {
    erro = x instanceof TypeError ? (navigator.onLine ? 'Não foi possível contactar o Google.' : 'Sem internet. Envia-se quando voltar.') : x.message;
  }
  google.emCurso = false;
  if (url === google.url) {
    google.erro = erro;
    if (!erro) { google.enviado = corpo; google.ultima = Date.now(); gravar(); }
  }
  aoMudar();
  if (repetir) { repetir = false; agendar(); }
}
addEventListener('online', agendar);
