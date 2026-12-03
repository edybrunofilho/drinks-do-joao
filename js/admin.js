(() => {
  const { $, $$, brl, toast, api, totalLabel, kmLabel, taxaTexto, pedidoTotalLabel, catalogoEstoque, temEstoque, carregarEstoque, salvarEstoque, loadEstoqueLocal } = DJ;
  const STATUSES = ['Recebido', 'Em preparo', 'Saiu para entrega', 'Entregue', 'Cancelado'];
  const PAYS = ['Pendente', 'Pago'];
  const PIN_KEY = 'dj_admin_pin';
  let filter = '';

  function pin() { return sessionStorage.getItem(PIN_KEY) || ''; }

  function pillClass(prefix, value) {
    return prefix + '-' + String(value).replace(/\s+/g, '');
  }

  function showAdmin(on) {
    $('#loginView').hidden = on;
    $('#adminView').hidden = !on;
    $('#sair').hidden = !on;
  }

  async function load() {
    try {
      const data = await api('/api/admin/orders', { pin: pin() });
      showAdmin(true);
      $('#pinWarn').hidden = !data.mustChangePin;
      loadEstoqueAdmin();
      renderFiltros();
      let orders = data.orders || [];
      if (filter) orders = orders.filter((o) => o.status === filter);
      const box = $('#lista');
      if (!orders.length) {
        box.innerHTML = '<p style="color:var(--muted);padding:20px 0">Nenhum pedido por enquanto.</p>';
        return;
      }
      box.innerHTML = orders.map((o) => {
        const c = o.customer || {};
        const itens = (o.items || []).map((it) => {
          const nome = it.detalhes ? `${it.nome} (${it.detalhes})` : it.nome;
          const p = it.preco == null || it.consulte ? 'consulte' : brl(it.preco * (it.quantidade || 1));
          return `${it.quantidade}× ${nome} — ${p}`;
        }).join('<br>');
        let pag = o.paymentMethod || '';
        if (pag === 'Dinheiro' && o.troco) pag += ` (troco para ${o.troco})`;
        const when = o.createdAt ? new Date(o.createdAt).toLocaleString('pt-BR') : '';
        return `<article class="admin-card" data-code="${o.code}">
          <header>
            <h3>${o.code}</h3>
            <div>
              <span class="pill ${pillClass('st', o.status)}">${o.status}</span>
              <span class="pill ${pillClass('pay', o.paymentStatus)}">${o.paymentStatus}</span>
            </div>
          </header>
          <p style="color:var(--muted-2);font-size:12px;margin:6px 0">${when}${o.whatsappSentAt ? ' · WhatsApp enviado' : ' · WhatsApp pendente'}</p>
          <p><strong>${escapeHtml(c.nome || '')}</strong> · ${escapeHtml(c.telefone || '')}<br>
          ${escapeHtml([c.rua, c.numero ? 'nº ' + c.numero : '', c.bairro].filter(Boolean).join(', '))}${c.complemento ? '<br>' + escapeHtml(c.complemento) : ''}</p>
          <p style="margin:8px 0;color:var(--muted)">${itens}</p>
          <p>Taxa: ${taxaTexto(o.entrega)}${o.entrega && o.entrega.distanceKm != null ? ' · ' + kmLabel(o.entrega.distanceKm) : ''}<br>
          Total: ${pedidoTotalLabel(o)} · ${escapeHtml(pag)}</p>
          <div class="admin-actions">
            <label>Andamento
              <select data-field="status">${STATUSES.map((s) => `<option${s===o.status?' selected':''}>${s}</option>`).join('')}</select>
            </label>
            <label>Pagamento
              <select data-field="paymentStatus">${PAYS.map((s) => `<option${s===o.paymentStatus?' selected':''}>${s}</option>`).join('')}</select>
            </label>
          </div>
        </article>`;
      }).join('');
    } catch (e) {
      if (e.status === 401) {
        sessionStorage.removeItem(PIN_KEY);
        showAdmin(false);
        toast('PIN incorreto.');
      } else {
        toast(e.message);
      }
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function renderFiltros() {
    const box = $('#filtros');
    const all = [''].concat(STATUSES);
    box.innerHTML = all.map((s) =>
      `<button type="button" class="pay-opt" data-f="${s}" aria-pressed="${filter===s}">${s || 'Todos'}</button>`
    ).join('');
  }

  $('#filtros').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-f]');
    if (!btn) return;
    filter = btn.dataset.f;
    load();
  });

  $('#lista').addEventListener('change', async (e) => {
    const sel = e.target.closest('select');
    const card = e.target.closest('[data-code]');
    if (!sel || !card) return;
    const field = sel.dataset.field;
    try {
      await api('/api/admin/orders/' + encodeURIComponent(card.dataset.code), {
        method: 'PATCH',
        pin: pin(),
        body: { [field]: sel.value }
      });
      toast('Pedido ' + card.dataset.code + ' atualizado.');
      load();
    } catch (err) {
      toast(err.message);
      load();
    }
  });

  let estoque = {};
  let aba = 'pedidos';

  function showPanel(name) {
    aba = name;
    $('#pedidosPanel').hidden = name !== 'pedidos';
    $('#estoquePanel').hidden = name !== 'estoque';
    $$('#adminTabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.panel === name));
  }

  function renderEstoque() {
    const box = $('#estoqueLista');
    const items = catalogoEstoque();
    const grupos = [];
    items.forEach((it) => {
      if (!grupos.includes(it.grupo)) grupos.push(it.grupo);
    });
    box.innerHTML = grupos.map((g) => {
      const rows = items.filter((it) => it.grupo === g).map((it) => {
        const tem = temEstoque(it.id, estoque);
        return `<div class="estoque-row" data-id="${it.id}">
          <span class="estoque-nome">${it.emoji || ''} ${escapeHtml(it.nome)}</span>
          <div class="estoque-btns">
            <button type="button" class="stock-btn tem${tem ? ' on' : ''}" data-val="1">Tem</button>
            <button type="button" class="stock-btn nao${tem ? '' : ' on'}" data-val="0">Não tem</button>
          </div>
        </div>`;
      }).join('');
      return `<section class="estoque-grupo"><h2>${g}</h2>${rows}</section>`;
    }).join('');
  }

  async function persistEstoque() {
    try {
      await salvarEstoque(estoque, pin());
    } catch (e) {
      toast(e.message === 'Failed to fetch' || e.status == null
        ? 'Salvei neste aparelho, mas o servidor não recebeu. Com o server.js ligado, o cardápio dos clientes também atualiza.'
        : e.message);
    }
  }

  async function setItemEstoque(id, tem) {
    if (tem) delete estoque[id];
    else estoque[id] = false;
    renderEstoque();
    await persistEstoque();
  }

  async function marcarTudo(tem) {
    estoque = {};
    if (!tem) {
      catalogoEstoque().forEach((it) => { estoque[it.id] = false; });
    }
    renderEstoque();
    await persistEstoque();
  }

  $('#adminTabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-panel]');
    if (!btn) return;
    showPanel(btn.dataset.panel);
  });
  $('#estoqueLista').addEventListener('click', (e) => {
    const btn = e.target.closest('.stock-btn');
    const row = e.target.closest('[data-id]');
    if (!btn || !row) return;
    setItemEstoque(row.dataset.id, btn.dataset.val === '1');
  });
  $('#estoqueTudoTem').addEventListener('click', () => marcarTudo(true));
  $('#estoqueTudoNao').addEventListener('click', () => marcarTudo(false));

  async function loadEstoqueAdmin() {
    try {
      estoque = await carregarEstoque();
    } catch (e) {
      estoque = loadEstoqueLocal();
    }
    renderEstoque();
  }

  $('#loginForm').addEventListener('submit', (e) => {
    e.preventDefault();
    sessionStorage.setItem(PIN_KEY, String($('#pin').value || '').trim());
    load();
  });
  $('#sair').addEventListener('click', () => {
    sessionStorage.removeItem(PIN_KEY);
    showAdmin(false);
  });

  if (pin()) load();
})();
