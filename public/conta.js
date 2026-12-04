// AUEBA — selo da conta: "👤 apelido · Sair" ou "Entrar".
// Uso: <script type="module" src="/conta.js"></script>. Se a página tiver um elemento #contaSlot,
// o selo entra nele; senão, fica fixo no canto de cima, à direita.
const css = `
.conta-selo { display: inline-flex; align-items: center; gap: 8px; background: #0b1222e6; color: #fff; border: 2px solid #2b3f6b;
  border-radius: 999px; padding: 5px 6px 5px 14px; font: 600 14px "Segoe UI", system-ui, sans-serif; pointer-events: auto; }
.conta-selo.fixo { position: fixed; top: 12px; right: 12px; z-index: 50; }
.conta-selo b { max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.conta-selo button, .conta-selo a { background: #334155; color: #fff; border: 0; border-radius: 999px; padding: 6px 12px;
  font: inherit; cursor: pointer; text-decoration: none; }
.conta-selo button:hover, .conta-selo a:hover { background: #475569; }
.conta-selo a.entrar { background: #ff7a00; }`;

export async function contaAtual() {
  try { const r = await fetch('/api/eu', { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch { return null; }
}
export async function sairDaConta(destino = '/') {
  try { await fetch('/api/sair', { method: 'POST' }); } catch { /* sem conexão */ }
  location.href = destino;
}

// "🏠 Início" em todas as páginas, menos na própria Home
function inicio() {
  if (location.pathname === '/') return [];
  const a = document.createElement('a'); a.href = '/'; a.textContent = '🏠 Início';
  return [a];
}
async function montar() {
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const slot = document.getElementById('contaSlot');
  const selo = document.createElement('div');
  selo.className = 'conta-selo' + (slot ? '' : ' fixo');
  const u = await contaAtual();
  if (u) {
    const nome = document.createElement('b'); nome.textContent = (u.visitante ? '🎭 ' : '👤 ') + u.apelido; nome.title = u.apelido;
    const rk = document.createElement('a'); rk.href = '/ranking'; rk.textContent = '🏆 Ranking';
    const cv = document.createElement('a'); cv.href = '/convites'; cv.textContent = '✉️ Convites';
    const b = document.createElement('button'); b.textContent = 'Sair'; b.onclick = () => sairDaConta('/');
    if (u.visitante) { // sem conta: pode trocar o nome sorteado, não tem ranking nem convites
      const tn = document.createElement('a'); tn.href = '/testar'; tn.textContent = '🎲 Trocar nome';
      selo.append(nome, ...inicio(), tn, b);
    } else selo.append(nome, ...inicio(), rk, cv, b);
  } else {
    const a = document.createElement('a'); a.className = 'entrar'; a.textContent = 'Entrar';
    a.href = '/entrar?volta=' + encodeURIComponent(location.pathname + location.search);
    selo.style.paddingLeft = '6px';
    selo.append(...inicio(), a);
  }
  (slot || document.body).appendChild(selo);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
