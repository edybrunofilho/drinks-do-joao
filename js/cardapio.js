/* Página principal: cardápio, montagem do açaí, pedido e envio no WhatsApp. */
(() => {
  const { $, $$, norm, brl, toast, api, savePending, loadPending, clearPending, whatsappUrl, totalLabel, kmLabel, taxaTexto, pedidoTotalLabel, temEstoque, carregarEstoque } = DJ;

  const cart = []; // { key, id, nome, quantidade, preco, detalhes, consulte }
  let pagamento = 'Pix';
  let entregaAtual = null;
  let entregaTimer = null;
  let ruasData = { ruas: [], bairros: [] };
  let ruaEscolhida = '';
  let acaiQty = 1;
  let acaiTam = ACAI_TAMANHOS[0] && ACAI_TAMANHOS[0].id;
  let acaiBase = ACAI_BASES[0] && ACAI_BASES[0].id;
  const acaiAcomp = new Set();
  let whatsappOpened = false;
  let blockLeave = false;
  let estoque = {};

  function cartCount() {
    return cart.reduce((n, i) => n + i.quantidade, 0);
  }
  function cartTotals() {
    let sub = 0, hasConsulte = false;
    cart.forEach((i) => {
      if (i.preco == null || i.consulte) hasConsulte = true;
      else sub += i.preco * i.quantidade;
    });
    return { sub, hasConsulte };
  }

  function addOrBump(item) {
    const stockId = item.stockId || item.id;
    if (stockId && !temEstoque(stockId, estoque)) {
      toast('Este item está em falta.');
      return;
    }
    const found = cart.find((c) => c.key === item.key);
    if (found) found.quantidade = Math.min(99, found.quantidade + (item.quantidade || 1));
    else cart.push(Object.assign({ quantidade: 1, consulte: item.preco == null }, item));
    renderAll();
  }
  function setQty(key, qty) {
    qty = Math.max(0, Math.min(99, qty));
    const i = cart.findIndex((c) => c.key === key);
    if (i < 0) return;
    if (qty === 0) cart.splice(i, 1);
    else cart[i].quantidade = qty;
    renderAll();
  }

  function renderTabs() {
    const nav = $('#tabs');
    const cats = ['Açaí', 'Drinks'];
    nav.innerHTML = cats.map((c, i) =>
      `<button class="tab${i === 0 ? ' active' : ''}" type="button" data-cat="${c}">${c}</button>`
    ).join('');
    nav.onclick = (e) => {
      const btn = e.target.closest('.tab');
      if (!btn) return;
      const sec = document.getElementById('sec-' + btn.dataset.cat);
      if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  }

  function qtyHTML(key, q) {
    return `<div class="qty-wrap" data-key="${key}">
      <button class="qty-btn" type="button" data-delta="-1" aria-label="Diminuir">−</button>
      <span class="qty-num">${q}</span>
      <button class="qty-btn" type="button" data-delta="1" aria-label="Aumentar">+</button>
    </div>`;
  }

  function escAttr(s) {
    return String(s || '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function thumbHTML(foto, alt, emoji) {
    if (foto) {
      return `<div class="thumb has-photo"><img src="${escAttr(foto)}" alt="${escAttr(alt || '')}" loading="lazy" width="800" height="600"></div>`;
    }
    return `<div class="thumb" aria-hidden="true">${emoji || '🍹'}</div>`;
  }

  function drinkCard(item) {
    const key = 'drink:' + item.id;
    const inCart = cart.find((c) => c.key === key);
    const q = inCart ? inCart.quantidade : 0;
    const priced = item.preco != null;
    const falta = !temEstoque(item.id, estoque);
    const btn = falta
      ? `<button class="add-btn" type="button" disabled>Em falta</button>`
      : (q > 0 ? qtyHTML(key, q) : `<button class="add-btn" type="button" data-add="${item.id}">Adicionar</button>`);
    return `<article class="card${falta ? ' em-falta' : ''}" data-id="${item.id}">
      ${thumbHTML(item.foto, item.nome, item.emoji)}
      <div class="card-body">
        <div class="card-top">
          <h3>${item.nome}</h3>
          <span>
            ${item.promocao && !falta ? '<span class="badge">Promoção</span>' : ''}
            ${falta ? '<span class="badge falta">Em falta</span>' : ''}
          </span>
        </div>
        <p class="desc">${item.descricao}</p>
        <div class="card-foot">
          <div class="price${priced ? '' : ' consulte'}">${priced ? brl(item.preco) : 'consulte'}</div>
          ${btn}
        </div>
      </div>
    </article>`;
  }

  function renderBuilder() {
    const tamHtml = ACAI_TAMANHOS.map((t) => {
      const falta = !temEstoque(t.id, estoque);
      const foto = t.foto ? `<img class="choice-thumb" src="${escAttr(t.foto)}" alt="" loading="lazy" width="80" height="60">` : '';
      return `
      <button type="button" class="choice${t.foto ? ' has-photo' : ''}${acaiTam === t.id ? ' on' : ''}${falta ? ' em-falta' : ''}" data-tam="${t.id}" ${falta ? 'disabled' : ''}>
        ${foto}
        <span class="left">
          <strong>${t.emoji || ''} ${t.nome}</strong>
          <small>${falta ? 'Em falta' : (t.descricao || '')}</small>
        </span>
        <span>${falta ? '<span class="badge falta">Em falta</span>' : `<span class="price">${t.preco == null ? 'consulte' : brl(t.preco)}</span>`}</span>
      </button>`;
    }).join('');

    const baseHtml = ACAI_BASES.map((b) => `
      <button type="button" class="choice${acaiBase === b.id ? ' on' : ''}" data-base="${b.id}">
        <span class="left">
          <strong>${b.nome}</strong>
          <small>${b.descricao || ''}</small>
        </span>
      </button>`).join('');

    const acompHtml = ACAI_ACOMPANHAMENTOS.map((a) => {
      const falta = !temEstoque(a.id, estoque);
      return `
      <label class="chk${falta ? ' em-falta' : ''}">
        <input type="checkbox" data-acomp="${a.id}" ${acaiAcomp.has(a.id) && !falta ? 'checked' : ''} ${falta ? 'disabled' : ''}/>
        <span class="meta">
          <strong>${a.emoji || ''} ${a.nome}</strong>
          ${falta ? '<small>Em falta</small>' : (a.extra ? `<small>${a.extra}</small>` : '')}
        </span>
        <span class="p">${falta ? '<span class="badge falta">Em falta</span>' : (a.preco == null ? 'consulte' : brl(a.preco))}</span>
      </label>`;
    }).join('');

    const tam = ACAI_TAMANHOS.find((t) => t.id === acaiTam);
    const base = ACAI_BASES.find((b) => b.id === acaiBase);
    const acompList = ACAI_ACOMPANHAMENTOS.filter((a) => acaiAcomp.has(a.id));
    const hasConsulteAcomp = acompList.some((a) => a.preco == null);
    let precoTxt = tam && tam.preco != null ? brl(tam.preco * acaiQty) : 'consulte';
    if (hasConsulteAcomp) precoTxt += ' + acompanhamentos a consultar';

    return `<div class="builder" id="acaiBuilder">
      <div class="builder-photo">
        <img src="img/acai-copo.jpg" alt="Açaí no copo" loading="lazy" width="800" height="600">
      </div>
      <h3 class="step">1. Tamanho</h3>
      <div class="choices">${tamHtml}</div>
      <h3 class="step">2. Base</h3>
      <div class="choices">${baseHtml}</div>
      <h3 class="step">3. Acompanhamentos</h3>
      <p class="builder-note">Marque o que quiser no seu açaí. O preço de cada acompanhamento é sob consulta e fica combinado no pedido.</p>
      <div class="checks">${acompHtml}</div>
      <div class="builder-foot">
        <div>
          <div class="builder-note">Quantidade</div>
          ${qtyHTML('acai-builder', acaiQty)}
        </div>
        <div style="flex:1;min-width:160px;text-align:right">
          <div class="price">${precoTxt}</div>
          ${!temEstoque(acaiTam, estoque)
            ? '<button class="add-btn" type="button" id="addAcai" style="margin-top:8px" disabled>Em falta</button>'
            : '<button class="add-btn" type="button" id="addAcai" style="margin-top:8px">Adicionar açaí ao pedido</button>'}
        </div>
      </div>
    </div>`;
  }

  function renderMenu() {
    const q = norm($('#search').value);
    const drinks = MENU.filter((i) => {
      if (i.categoria !== 'Drinks') return false;
      if (!q) return true;
      return norm(i.nome).includes(q) || norm((i.descricao || '').replace(/<[^>]+>/g, '')).includes(q) || 'drinks'.includes(q);
    });
    const acaiMatch = !q || ['acai', 'açai', 'copo', 'acompanh', 'monte', 'granola', 'nutella']
      .some((w) => norm(q).length && (norm('açaí acompanhamentos monte o seu').includes(q) ||
        ACAI_ACOMPANHAMENTOS.some((a) => norm(a.nome).includes(q)) ||
        ACAI_TAMANHOS.some((t) => norm(t.nome).includes(q)) ||
        'acai'.includes(q) || q.includes('acai')));

    // simpler acai search
    const showAcai = !q ||
      norm('acai açaí copo granola acompanhamentos monte nutella banana morango kiwi').includes(q) ||
      ACAI_ACOMPANHAMENTOS.some((a) => norm(a.nome).includes(q)) ||
      ACAI_TAMANHOS.some((t) => norm(t.nome).includes(q)) ||
      q.includes('acai') || q.includes('açai') || q.includes('açai') || q === 'a';

    const showA = !q ||
      norm('açaí no copo granola acompanhamentos nutella leite banana morango kiwi confeito').includes(q) ||
      ACAI_ACOMPANHAMENTOS.some((a) => norm(a.nome).includes(q)) ||
      ACAI_TAMANHOS.some((t) => norm(t.nome).includes(q));

    let html = '';
    if (showA) {
      html += `<section class="section" id="sec-Açaí">
        <div class="section-title">
          <h2>Açaí</h2>
          <span>Monte o seu</span>
        </div>
        ${renderBuilder()}
      </section>`;
    }
    if (drinks.length) {
      html += `<section class="section" id="sec-Drinks">
        <div class="section-title">
          <h2>Drinks</h2>
          <span>${drinks.length} ${drinks.length === 1 ? 'item' : 'itens'}</span>
        </div>
        <div class="grid">${drinks.map(drinkCard).join('')}</div>
      </section>`;
    }
    $('#menu').innerHTML = html;
    const empty = !showA && !drinks.length;
    $('#emptySearch').style.display = empty ? 'block' : 'none';
  }

  function bindBuilderEvents() {
    // delegated on menu
  }

  function renderCart() {
    const list = $('#cartList');
    if (!cart.length) {
      list.innerHTML = '<div class="cart-empty">Seu pedido ainda está vazio.<br>Monte um açaí ou escolha um drink 🍇</div>';
    } else {
      list.innerHTML = cart.map((it) => {
        const line = it.preco == null || it.consulte ? 'consulte' : brl(it.preco * it.quantidade);
        return `<div class="cart-item">
          <div>
            <h3>${it.nome}</h3>
            ${it.detalhes ? `<div class="det">${it.detalhes}</div>` : ''}
            ${qtyHTML(it.key, it.quantidade)}
          </div>
          <div class="line-price">${line}</div>
        </div>`;
      }).join('');
    }
    const { sub, hasConsulte } = cartTotals();
    const taxa = taxaTexto(entregaAtual);
    const dist = entregaAtual && entregaAtual.distanceKm != null
      ? ' · ' + kmLabel(entregaAtual.distanceKm)
      : '';
    $('#totals').innerHTML = `
      <div class="row"><span>Itens</span><span>${brl(sub)}</span></div>
      <div class="row"><span>Taxa de entrega${dist}</span><span>${taxa}</span></div>
      <div class="row total"><span>Total</span><span>${totalLabel(sub, hasConsulte, entregaAtual)}</span></div>`;
    renderEntregaBox();
    $('#confirmOrder').disabled = cart.length === 0;
    $('#orderFields').style.display = cart.length ? 'grid' : 'none';
    const n = cartCount();
    const el = $('#cartCount');
    el.textContent = n;
    el.classList.toggle('show', n > 0);
    renderPay();
    renderTroco();
  }

  function renderPay() {
    const box = $('#payOpts');
    if (!box.dataset.bound) {
      box.dataset.bound = '1';
      box.addEventListener('click', (e) => {
        const btn = e.target.closest('.pay-opt');
        if (!btn) return;
        pagamento = btn.dataset.pay;
        renderPay();
        renderTroco();
      });
    }
    const opts = ['Pix', 'Cartão na entrega', 'Dinheiro'];
    box.innerHTML = opts.map((p) =>
      `<button class="pay-opt" type="button" data-pay="${p}" aria-pressed="${p === pagamento}">${p}</button>`
    ).join('');
  }

  function renderTroco() {
    const wrap = $('#trocoWrap');
    if (!wrap) return;
    wrap.style.display = pagamento === 'Dinheiro' ? 'grid' : 'none';
  }

  function renderAll() {
    renderMenu();
    renderCart();
  }

  function openCart() {
    $('#overlay').hidden = false;
    requestAnimationFrame(() => {
      $('#overlay').classList.add('open');
      $('#drawer').classList.add('open');
    });
    $('#drawer').setAttribute('aria-hidden', 'false');
  }
  function closeCart(force) {
    if (blockLeave && !force) return;
    $('#overlay').classList.remove('open');
    $('#drawer').classList.remove('open');
    $('#drawer').setAttribute('aria-hidden', 'true');
    setTimeout(() => { $('#overlay').hidden = true; }, 280);
  }

  /* Streets combobox */
  async function loadRuas() {
    try {
      const res = await fetch('ruas.json');
      ruasData = await res.json();
    } catch (e) {
      console.warn('Não foi possível carregar ruas.json', e);
    }
    const b = $('#bairro');
    if (b && (ruasData.bairros || []).length) {
      const dl = document.getElementById('bairroList');
      if (dl) dl.innerHTML = ruasData.bairros.map((x) => `<option value="${escapeHtml(x)}"></option>`).join('');
    }
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  const STREET_PREFIX = /^(rua|r|av|avenida|travessa|tr|alameda|praca|estrada|rodovia|beco|viela|via|largo|acesso|corredor)\s+/;
  function nameKey(nome) {
    return norm(nome).replace(STREET_PREFIX, '');
  }
  function filterRuas(q) {
    const nq = norm(q).replace(STREET_PREFIX, '');
    if (nq.length < 2) return [];
    const starts = [], mid = [];
    for (const r of ruasData.ruas || []) {
      const full = norm(r.nome);
      const nk = nameKey(r.nome);
      if (nk.startsWith(nq) || full.startsWith(nq)) starts.push(r);
      else if (nk.includes(nq) || full.includes(nq)) mid.push(r);
      if (starts.length >= 30) break;
    }
    return starts.concat(mid).slice(0, 30);
  }
  function bindCombo() {
    const input = $('#rua');
    const list = $('#ruaList');
    if (!input) return;
    let idx = -1;
    const close = () => { list.hidden = true; idx = -1; };
    const open = (items, q) => {
      if (!items.length) {
        list.innerHTML = `<div class="muted">Nenhuma rua encontrada. Você pode usar o nome que digitou.</div>`;
        list.hidden = false;
        return;
      }
      list.innerHTML = items.map((r, i) => {
        const extra = r.bairro || (r.bairros ? r.bairros.join(', ') : '');
        return `<button type="button" data-i="${i}" class="${i === idx ? 'active' : ''}">${escapeHtml(r.nome)}${extra ? `<div class="muted">${escapeHtml(extra)}</div>` : ''}</button>`;
      }).join('');
      list.hidden = false;
      list._items = items;
    };
    input.addEventListener('input', () => {
      ruaEscolhida = '';
      open(filterRuas(input.value), input.value);
    });
    input.addEventListener('focus', () => {
      if (input.value.length >= 2) open(filterRuas(input.value), input.value);
    });
    input.addEventListener('keydown', (e) => {
      const items = list._items || [];
      if (e.key === 'ArrowDown') { e.preventDefault(); idx = Math.min(items.length - 1, idx + 1); open(items); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(0, idx - 1); open(items); }
      else if (e.key === 'Enter' && idx >= 0 && items[idx]) { e.preventDefault(); escolherRua(items[idx]); close(); }
      else if (e.key === 'Escape') close();
    });
    list.addEventListener('mousedown', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const items = list._items || [];
      if (items[btn.dataset.i]) escolherRua(items[btn.dataset.i]);
      close();
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#ruaCombo')) close();
    });
  }
  function escolherRua(r) {
    $('#rua').value = r.nome;
    ruaEscolhida = r.nome;
    if (r.bairro && !$('#bairro').value) $('#bairro').value = r.bairro;
    calcularEntrega(r.nome);
  }

  function renderEntregaBox() {
    const box = $('#entregaBox');
    if (!box) return;
    if (!($('#rua').value || '').trim()) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    box.classList.toggle('fora', !!(entregaAtual && entregaAtual.foraDaArea));
    if (!entregaAtual) {
      box.innerHTML = 'Calculando a distância e a taxa de entrega…';
      return;
    }
    if (entregaAtual.error) {
      box.innerHTML = escapeHtml(entregaAtual.error);
      return;
    }
    const metodo = entregaAtual.metodo === 'osrm' ? 'pela rota de carro' : 'estimada (linha reta com correção)';
    let html = '';
    if (entregaAtual.foraDaArea) {
      html += '<strong>Fora da área de entrega, combine pelo WhatsApp.</strong>';
      if (entregaAtual.distanceKm != null) {
        html += ' Distância aproximada: ' + kmLabel(entregaAtual.distanceKm) + '.';
      }
    } else {
      html += 'Cerca de <span class="km">' + kmLabel(entregaAtual.distanceKm) + '</span> ' + metodo + '. ';
      html += 'Taxa de entrega: <span class="km">' + taxaTexto(entregaAtual) + '</span>.';
    }
    html += '<div class="nota-taxa">Estimativa pela rua. O número do endereço não altera o cálculo.</div>';
    box.innerHTML = html;
  }

  async function calcularEntrega(nome) {
    nome = (nome || $('#rua').value || '').trim();
    if (!nome) {
      entregaAtual = null;
      renderCart();
      return;
    }
    entregaAtual = null;
    renderEntregaBox();
    try {
      const data = await api('/api/entrega?rua=' + encodeURIComponent(nome));
      // ignore if the street changed while waiting
      if (($('#rua').value || '').trim() && norm($('#rua').value) !== norm(nome) && norm(nome) !== norm(ruaEscolhida)) {
        return;
      }
      entregaAtual = data;
    } catch (e) {
      entregaAtual = { error: e.message || 'Não consegui calcular a taxa agora.' };
    }
    renderCart();
  }

  function agendarCalculoRua() {
    clearTimeout(entregaTimer);
    entregaTimer = setTimeout(() => calcularEntrega($('#rua').value), 400);
  }

  function collectCustomer() {
    return {
      nome: $('#nome').value.trim(),
      telefone: $('#telefone').value.trim(),
      rua: $('#rua').value.trim(),
      numero: $('#numero').value.trim(),
      bairro: $('#bairro').value.trim(),
      complemento: $('#complemento').value.trim(),
    };
  }

  function validateForm() {
    if (!cart.length) return 'Escolha pelo menos um item.';
    const c = collectCustomer();
    if (!c.nome) return 'Preencha o seu nome.';
    if (!c.telefone) return 'Preencha o telefone.';
    if (!c.rua) return 'Escolha ou digite a rua.';
    if (!c.numero) return 'Preencha o número do endereço.';
    if (pagamento === 'Dinheiro' && $('#troco').value.trim() === '') {
      // troco is optional if they have exact change — don't force it
    }
    return null;
  }

  function itemsPayload() {
    return cart.map((it) => ({
      id: it.id,
      nome: it.nome,
      quantidade: it.quantidade,
      preco: it.preco,
      detalhes: it.detalhes || '',
      consulte: it.preco == null || it.consulte
    }));
  }

  async function confirmarPedido() {
    const err = validateForm();
    if (err) { toast(err); return; }
    const semEstoque = cart.some((it) => it.stockId && !temEstoque(it.stockId, estoque));
    if (semEstoque) { toast('Tire do pedido os itens que estão em falta.'); return; }
    const btn = $('#confirmOrder');
    btn.disabled = true;
    const { sub, hasConsulte } = cartTotals();
    const body = {
      items: itemsPayload(),
      customer: collectCustomer(),
      paymentMethod: pagamento,
      troco: pagamento === 'Dinheiro' ? $('#troco').value.trim() : ''
    };
    try {
      const order = await api('/api/orders', { method: 'POST', body });
      const pending = Object.assign({}, order, { whatsappOpened: false });
      savePending(pending);
      whatsappOpened = false;
      mostrarTelaEnvio(pending);
      closeCart(true);
    } catch (e) {
      toast(e.message === 'Failed to fetch' || e.status == null
        ? 'Não consegui gravar o pedido. Deixe o servidor ligado (node server.js) e tente de novo.'
        : e.message);
    } finally {
      btn.disabled = cart.length === 0;
    }
  }

  function mostrarTelaEnvio(order) {
    blockLeave = !order.whatsappOpened;
    whatsappOpened = Boolean(order.whatsappOpened);
    const el = $('#sendScreen');
    const c = order.customer || {};
    const itens = (order.items || []).map((it) => {
      const nome = it.detalhes ? `${it.nome} (${it.detalhes})` : it.nome;
      const preco = it.preco == null || it.consulte ? 'consulte' : brl(it.preco * (it.quantidade || 1));
      return `${it.quantidade}× ${nome} — ${preco}`;
    }).join('<br>');
    let pag = order.paymentMethod || '';
    if (pag === 'Dinheiro' && order.troco) pag += ` (troco para ${order.troco})`;
    $('#sendAlert').textContent = whatsappOpened
      ? 'Pedido pronto. Se ainda não mandou, toque em Enviar de novo ou em Já enviei.'
      : 'Falta enviar seu pedido no WhatsApp';
    $('#sendCode').textContent = order.code;
    $('#sendSummary').innerHTML = `
      <p><strong>Itens</strong><br>${itens}</p>
      <p><strong>Taxa de entrega:</strong> ${taxaTexto(order.entrega)}${order.entrega && order.entrega.distanceKm != null ? ' · ' + kmLabel(order.entrega.distanceKm) : ''}</p>
      <p><strong>Total:</strong> ${pedidoTotalLabel(order)}</p>
      <p><strong>Nome:</strong> ${escapeHtml(c.nome || '')}<br>
         <strong>Telefone:</strong> ${escapeHtml(c.telefone || '')}<br>
         <strong>Endereço:</strong> ${escapeHtml([c.rua, c.numero ? 'nº ' + c.numero : '', c.bairro].filter(Boolean).join(', '))}${c.complemento ? '<br><strong>Complemento:</strong> ' + escapeHtml(c.complemento) : ''}</p>
      <p><strong>Pagamento:</strong> ${escapeHtml(pag)}</p>`;
    $('#btnJaEnviei').hidden = !whatsappOpened;
    $('#btnReabrir').hidden = !whatsappOpened;
    el.classList.add('open');
    if (location.hash !== '#enviar') {
      history.pushState({ send: true, code: order.code }, '', location.pathname + '#enviar');
    }
  }

  function abrirWhatsApp() {
    const order = loadPending();
    if (!order) return;
    const url = whatsappUrl(order);
    window.open(url, '_blank', 'noopener');
    order.whatsappOpened = true;
    whatsappOpened = true;
    blockLeave = false;
    savePending(order);
    $('#sendAlert').textContent = 'Se o WhatsApp abriu, toque em Já enviei quando terminar.';
    $('#btnJaEnviei').hidden = false;
    $('#btnReabrir').hidden = false;
    api('/api/orders/' + encodeURIComponent(order.code) + '/enviado', { method: 'POST' }).catch(() => {});
  }

  function jaEnviei() {
    const order = loadPending();
    if (!order || !order.whatsappOpened) {
      toast('Primeiro toque em Enviar pedido para abrir o WhatsApp.');
      return;
    }
    const code = order.code;
    clearPending();
    blockLeave = false;
    $('#sendScreen').classList.remove('open');
    cart.splice(0, cart.length);
    renderAll();
    toast('Pedido ' + code + ' enviado. Você pode acompanhar pelo código.');
    setTimeout(() => { location.href = 'acompanhar.html?codigo=' + encodeURIComponent(code); }, 600);
  }

  function maybeRestoreSend() {
    const p = loadPending();
    if (p && p.code) mostrarTelaEnvio(p);
  }

  // events
  document.addEventListener('click', (e) => {
    const add = e.target.closest('[data-add]');
    if (add) {
      if (add.disabled) return;
      const item = MENU.find((m) => m.id === add.dataset.add);
      if (item && temEstoque(item.id, estoque)) addOrBump({ key: 'drink:' + item.id, id: item.id, nome: item.nome, preco: item.preco, quantidade: 1, stockId: item.id });
      else if (item) toast('Este item está em falta.');
      return;
    }
    const qb = e.target.closest('.qty-btn');
    if (qb) {
      const wrap = qb.closest('[data-key]');
      const key = wrap && wrap.dataset.key;
      if (key === 'acai-builder') {
        acaiQty = Math.max(1, Math.min(99, acaiQty + Number(qb.dataset.delta)));
        renderMenu();
      } else if (key) {
        const cur = cart.find((c) => c.key === key);
        setQty(key, (cur ? cur.quantidade : 0) + Number(qb.dataset.delta));
      }
      return;
    }
    const tam = e.target.closest('[data-tam]');
    if (tam) { acaiTam = tam.dataset.tam; renderMenu(); return; }
    const base = e.target.closest('[data-base]');
    if (base) { acaiBase = base.dataset.base; renderMenu(); return; }
  });

  document.addEventListener('change', (e) => {
    const a = e.target.closest('[data-acomp]');
    if (!a) return;
    if (a.disabled || !temEstoque(a.dataset.acomp, estoque)) {
      a.checked = false;
      acaiAcomp.delete(a.dataset.acomp);
      toast('Este acompanhamento está em falta.');
      renderMenu();
      return;
    }
    if (a.checked) acaiAcomp.add(a.dataset.acomp);
    else acaiAcomp.delete(a.dataset.acomp);
    renderMenu();
  });

  function addAcaiToCart() {
    const tam = ACAI_TAMANHOS.find((t) => t.id === acaiTam);
    const base = ACAI_BASES.find((b) => b.id === acaiBase);
    if (!tam || !base) return;
    if (!temEstoque(tam.id, estoque)) { toast('Este açaí está em falta.'); return; }
    [...acaiAcomp].forEach((id) => { if (!temEstoque(id, estoque)) acaiAcomp.delete(id); });
    const acomp = ACAI_ACOMPANHAMENTOS.filter((a) => acaiAcomp.has(a.id));
    const detParts = [base.nome].concat(acomp.map((a) => a.nome));
    const detalhes = detParts.join(', ') + (acomp.length ? '' : '');
    const consulte = tam.preco == null || acomp.some((a) => a.preco == null);
    // unique key so two different toppings stay separate lines
    const key = 'acai:' + tam.id + ':' + base.id + ':' + acomp.map((a) => a.id).sort().join('+');
    addOrBump({
      key,
      id: 'acai-' + tam.id,
      nome: tam.nome,
      preco: tam.preco,
      quantidade: acaiQty,
      detalhes: 'Base: ' + detalhes,
      consulte,
      stockId: tam.id
    });
    toast(tam.nome + ' adicionado ao pedido');
    openCart();
  }

  $('#search').addEventListener('input', renderMenu);
  $('#openCart').addEventListener('click', openCart);
  $('#closeCart').addEventListener('click', closeCart);
  $('#overlay').addEventListener('click', closeCart);
  $('#confirmOrder').addEventListener('click', confirmarPedido);
  $('#btnEnviarWa').addEventListener('click', abrirWhatsApp);
  $('#btnReabrir').addEventListener('click', abrirWhatsApp);
  $('#btnJaEnviei').addEventListener('click', jaEnviei);
  document.addEventListener('click', (e) => {
    if (e.target.id === 'addAcai' || e.target.closest('#addAcai')) addAcaiToCart();
  });

  window.addEventListener('beforeunload', (e) => {
    if (blockLeave && loadPending() && !loadPending().whatsappOpened) {
      e.preventDefault();
      e.returnValue = 'Falta enviar seu pedido no WhatsApp';
    }
  });
  window.addEventListener('popstate', () => {
    const p = loadPending();
    if (p && !p.whatsappOpened) {
      mostrarTelaEnvio(p);
      toast('Falta enviar seu pedido no WhatsApp');
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const p = loadPending();
      if (p && !p.whatsappOpened) {
        e.preventDefault();
        toast('Falta enviar seu pedido no WhatsApp');
        return;
      }
      closeCart();
    }
  });

  const io = new IntersectionObserver((entries) => {
    const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (!vis) return;
    const cat = vis.target.id.replace('sec-', '');
    $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.cat === cat));
  }, { rootMargin: '-40% 0px -50% 0px', threshold: [0.1, 0.3, 0.6] });

  renderTabs();
  renderAll();
  bindCombo();
  loadRuas();
  maybeRestoreSend();
  carregarEstoque().then((st) => {
    estoque = st || {};
    [...acaiAcomp].forEach((id) => { if (!temEstoque(id, estoque)) acaiAcomp.delete(id); });
    renderAll();
  });
  const ruaInput = $('#rua');
  if (ruaInput) {
    ruaInput.addEventListener('blur', () => {
      const v = ruaInput.value.trim();
      if (v) calcularEntrega(v);
    });
  }
  // observe after first render (and on later renders if sections exist)
  const obs = () => {
    ['Açaí', 'Drinks'].forEach((c) => {
      const el = document.getElementById('sec-' + c);
      if (el && !el._obs) { io.observe(el); el._obs = true; }
    });
  };
  obs();
  const mo = new MutationObserver(obs);
  mo.observe($('#menu'), { childList: true });
})();
