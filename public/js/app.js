/* ==========================================================
   ChamadoJá — lógica da aplicação
   ========================================================== */

const SLA_HORAS = { critica: 4, alta: 24, media: 48, baixa: 72 };

const LABEL_STATUS = {
  aberto: 'Aberto',
  em_atendimento: 'Em atendimento',
  resolvido: 'Resolvido',
  fechado: 'Fechado'
};

const LABEL_PRIORIDADE = { critica: 'Crítica', alta: 'Alta', media: 'Média', baixa: 'Baixa' };
const LABEL_PERFIL = { admin: 'Administrador', tecnico: 'Técnico', solicitante: 'Solicitante' };

const VIEWS = {
  painel: { el: 'view-painel', label: 'Painel', perfis: ['tecnico', 'admin'] },
  lista: { el: 'view-lista', label: 'Chamados', perfis: ['solicitante', 'tecnico', 'admin'] },
  novo: { el: 'view-novo', label: 'Novo chamado', perfis: ['solicitante', 'tecnico', 'admin'] }
};

const state = {
  token: localStorage.getItem('cj_token'),
  usuario: null,
  categorias: [],
  chamados: [],
  viewAtual: null,
  filtros: { status: '', prioridade: '', q: '' }
};

if (!state.token) location.replace('/');

/* ---------- Utilidades ---------- */

async function api(caminho, opcoes) {
  const cfg = opcoes || {};
  const headers = Object.assign({ 'Content-Type': 'application/json' }, cfg.headers || {});
  if (state.token) headers.Authorization = 'Bearer ' + state.token;

  const res = await fetch(caminho, {
    method: cfg.method || 'GET',
    headers: headers,
    body: cfg.body ? JSON.stringify(cfg.body) : undefined
  });

  if (res.status === 401) {
    sair();
    throw new Error('Sessão expirada');
  }

  const dados = await res.json().catch(function () { return {}; });
  if (!res.ok) throw new Error(dados.erro || 'Erro na requisição');
  return dados;
}

function escapar(texto) {
  const mapa = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(texto === null || texto === undefined ? '' : texto)
    .replace(/[&<>"']/g, function (ch) { return mapa[ch]; });
}

function paraData(valor) {
  if (!valor) return null;
  const d = new Date(String(valor).replace(' ', 'T') + 'Z');
  return isNaN(d.getTime()) ? null : d;
}

function fmtData(valor) {
  const d = paraData(valor);
  if (!d) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

function podeAtender() {
  return ['tecnico', 'admin'].indexOf(state.usuario.perfil) !== -1;
}

function sair() {
  localStorage.removeItem('cj_token');
  localStorage.removeItem('cj_usuario');
  location.replace('/');
}

let toastTimer = null;
function toast(mensagem) {
  const el = document.getElementById('toast');
  el.textContent = mensagem;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.hidden = true; }, 2600);
}

/* ---------- Inicialização ---------- */

document.addEventListener('DOMContentLoaded', iniciar);

async function iniciar() {
  document.getElementById('btn-sair').addEventListener('click', sair);
  document.getElementById('modal-fechar').addEventListener('click', fecharModal);
  document.getElementById('modal').addEventListener('click', function (e) {
    if (e.target.id === 'modal') fecharModal();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') fecharModal();
  });

  try {
    state.usuario = await api('/api/auth/me');
  } catch (err) {
    return;
  }

  renderUsuario();
  renderTabs();
  await carregarCategorias();
  ligarEventos();
  irPara(podeAtender() ? 'painel' : 'lista');
}

function renderUsuario() {
  document.getElementById('user-nome').textContent = state.usuario.nome;
  const badge = document.getElementById('user-perfil');
  badge.textContent = LABEL_PERFIL[state.usuario.perfil] || state.usuario.perfil;
}

function renderTabs() {
  const nav = document.getElementById('tabs');
  nav.innerHTML = '';
  Object.keys(VIEWS).forEach(function (chave) {
    const view = VIEWS[chave];
    if (view.perfis.indexOf(state.usuario.perfil) === -1) return;
    const btn = document.createElement('button');
    btn.className = 'tab';
    btn.textContent = view.label;
    btn.dataset.view = chave;
    btn.addEventListener('click', function () { irPara(chave); });
    nav.appendChild(btn);
  });
}

async function carregarCategorias() {
  state.categorias = await api('/api/categorias');
  const select = document.getElementById('novo-categoria');
  select.innerHTML = state.categorias.map(function (c) {
    return '<option value="' + c.id + '">' + escapar(c.nome) + '</option>';
  }).join('');
}

function ligarEventos() {
  document.getElementById('filtro-busca').addEventListener('input', debounce(function () {
    state.filtros.q = document.getElementById('filtro-busca').value.trim();
    carregarChamados();
  }, 350));

  document.getElementById('filtro-status').addEventListener('change', function (e) {
    state.filtros.status = e.target.value;
    carregarChamados();
  });

  document.getElementById('filtro-prioridade').addEventListener('change', function (e) {
    state.filtros.prioridade = e.target.value;
    carregarChamados();
  });

  document.getElementById('novo-prioridade').addEventListener('change', atualizarAvisoSla);
  atualizarAvisoSla();

  document.getElementById('form-novo').addEventListener('submit', abrirChamado);
}

function debounce(fn, ms) {
  let t = null;
  return function () {
    clearTimeout(t);
    t = setTimeout(fn, ms);
  };
}

/* ---------- Navegação ---------- */

function irPara(chave) {
  state.viewAtual = chave;

  Object.keys(VIEWS).forEach(function (k) {
    document.getElementById(VIEWS[k].el).hidden = k !== chave;
  });

  document.querySelectorAll('.tab').forEach(function (tab) {
    tab.classList.toggle('ativo', tab.dataset.view === chave);
  });

  if (chave === 'painel') carregarDashboard();
  if (chave === 'lista') carregarChamados();
  if (chave === 'novo') {
    document.getElementById('msg-novo').hidden = true;
    document.getElementById('form-novo').reset();
    document.getElementById('novo-prioridade').value = 'media';
    atualizarAvisoSla();
  }
}

/* ---------- Painel ---------- */

async function carregarDashboard() {
  let d;
  try {
    d = await api('/api/dashboard');
  } catch (err) {
    toast(err.message);
    return;
  }

  const kpis = [
    { label: 'Total de chamados', valor: d.total, classe: '' },
    { label: 'Em aberto', valor: d.abertos, classe: 'kpi-aberto' },
    { label: 'Atrasados (SLA vencido)', valor: d.atrasados, classe: 'kpi-alerta' },
    { label: 'Resolvidos', valor: d.resolvidos, classe: 'kpi-ok' },
    { label: 'Resolvidos dentro do SLA', valor: d.percentual_sla + '%', classe: 'kpi-ok' },
    { label: 'Tempo médio de resolução', valor: d.tempo_medio_horas + ' h', classe: '' }
  ];

  document.getElementById('kpi-grid').innerHTML = kpis.map(function (k) {
    return '<div class="kpi ' + k.classe + '">' +
      '<span class="kpi-label">' + k.label + '</span>' +
      '<span class="kpi-valor">' + k.valor + '</span>' +
      '</div>';
  }).join('');

  document.getElementById('dash-status').innerHTML =
    barras(d.por_status, LABEL_STATUS, 'status');
  document.getElementById('dash-prio').innerHTML =
    barras(d.por_prioridade, LABEL_PRIORIDADE, 'prio');
}

function barras(dados, labels, tipo) {
  const chaves = Object.keys(labels);
  const valores = chaves.map(function (k) { return dados[k] || 0; });
  const maior = Math.max.apply(null, valores.concat([1]));

  return chaves.map(function (k) {
    const valor = dados[k] || 0;
    const largura = valor === 0 ? 0 : Math.max(8, (valor / maior) * 100);
    return '<div class="barra-linha">' +
      '<span class="barra-label">' + labels[k] + '</span>' +
      '<div class="barra-trilha"><div class="barra-valor barra-' + k + '" style="width:' + largura + '%"></div></div>' +
      '<span class="barra-num">' + valor + '</span>' +
      '</div>';
  }).join('');
}

/* ---------- Lista de chamados ---------- */

async function carregarChamados() {
  const params = new URLSearchParams();
  if (state.filtros.status) params.set('status', state.filtros.status);
  if (state.filtros.prioridade) params.set('prioridade', state.filtros.prioridade);
  if (state.filtros.q) params.set('q', state.filtros.q);

  const query = params.toString();
  let lista;
  try {
    lista = await api('/api/chamados' + (query ? '?' + query : ''));
  } catch (err) {
    toast(err.message);
    return;
  }

  state.chamados = lista;

  const contagem = document.getElementById('lista-contagem');
  contagem.textContent = lista.length === 1
    ? '1 chamado encontrado'
    : lista.length + ' chamados encontrados';

  const container = document.getElementById('lista-chamados');

  if (!lista.length) {
    container.innerHTML = '<div class="vazio-lista">Nenhum chamado encontrado com os filtros atuais.</div>';
    return;
  }

  container.innerHTML = lista.map(cardChamado).join('');

  container.querySelectorAll('.chamado').forEach(function (el) {
    el.addEventListener('click', function () { abrirDetalhe(el.dataset.id); });
  });
}

function cardChamado(c) {
  const atrasado = Number(c.atrasado) === 1;
  return '<article class="chamado" data-id="' + c.id + '">' +
    '<div class="chamado-top">' +
      '<span class="tag status-' + c.status + '">' + LABEL_STATUS[c.status] + '</span>' +
      '<span class="tag prio-' + c.prioridade + '">' + LABEL_PRIORIDADE[c.prioridade] + '</span>' +
      (atrasado ? '<span class="tag sla-fora">SLA vencido</span>' : '') +
    '</div>' +
    '<h3>' + escapar(c.titulo) + '</h3>' +
    '<p class="chamado-desc">' + escapar(c.descricao) + '</p>' +
    '<div class="chamado-meta">' +
      '<span>#' + c.id + '</span>' +
      '<span>' + escapar(c.categoria) + '</span>' +
      '<span>Solicitante: ' + escapar(c.solicitante) + '</span>' +
      '<span>Técnico: ' + escapar(c.tecnico || 'não atribuído') + '</span>' +
      '<span>Aberto em ' + fmtData(c.criado_em) + '</span>' +
      '<span>Prazo ' + fmtData(c.prazo_sla) + '</span>' +
    '</div>' +
    '</article>';
}

/* ---------- Abertura de chamado ---------- */

function atualizarAvisoSla() {
  const prioridade = document.getElementById('novo-prioridade').value;
  const horas = SLA_HORAS[prioridade] || 48;
  document.getElementById('sla-aviso').textContent =
    'Prazo de atendimento para prioridade ' + LABEL_PRIORIDADE[prioridade] +
    ': ' + horas + ' horas a partir da abertura.';
}

async function abrirChamado(e) {
  e.preventDefault();

  const msg = document.getElementById('msg-novo');
  const btn = document.getElementById('btn-abrir');
  msg.hidden = true;
  btn.disabled = true;

  const corpo = {
    titulo: document.getElementById('novo-titulo').value.trim(),
    descricao: document.getElementById('novo-descricao').value.trim(),
    categoria_id: Number(document.getElementById('novo-categoria').value),
    prioridade: document.getElementById('novo-prioridade').value
  };

  try {
    const criado = await api('/api/chamados', { method: 'POST', body: corpo });
    toast('Chamado #' + criado.id + ' aberto com sucesso');
    document.getElementById('form-novo').reset();
    document.getElementById('novo-prioridade').value = 'media';
    atualizarAvisoSla();
    irPara('lista');
  } catch (err) {
    msg.textContent = err.message;
    msg.hidden = false;
  } finally {
    btn.disabled = false;
  }
}

/* ---------- Detalhe do chamado ---------- */

async function abrirDetalhe(id) {
  let c;
  try {
    c = await api('/api/chamados/' + id);
  } catch (err) {
    toast(err.message);
    return;
  }

  document.getElementById('modal-id').textContent = 'Chamado #' + c.id;
  document.getElementById('modal-titulo').textContent = c.titulo;
  document.getElementById('modal-corpo').innerHTML = corpoDetalhe(c);
  document.getElementById('modal').hidden = false;

  ligarEventosDetalhe(c);
}

function fecharModal() {
  document.getElementById('modal').hidden = true;
  document.getElementById('modal-corpo').innerHTML = '';
}

function transicoes(status) {
  const mapa = {
    aberto: ['em_atendimento'],
    em_atendimento: ['resolvido'],
    resolvido: ['fechado'],
    fechado: []
  };
  return mapa[status] || [];
}

function textoSla(c) {
  if (Number(c.dentro_sla) === 1) return { txt: 'Resolvido dentro do SLA', ok: true };
  if (Number(c.dentro_sla) === 0) return { txt: 'Resolvido fora do SLA', ok: false };
  if (Number(c.atrasado) === 1) return { txt: 'Prazo do SLA vencido', ok: false };
  return { txt: 'Em andamento dentro do prazo', ok: true };
}

function corpoDetalhe(c) {
  const sla = textoSla(c);
  const proximos = podeAtender() ? transicoes(c.status) : [];

  const comentarios = c.comentarios.length
    ? c.comentarios.map(function (cm) {
        return '<li><strong>' + escapar(cm.autor) + '</strong>' +
          '<span class="timeline-data">' + fmtData(cm.criado_em) + '</span>' +
          '<p>' + escapar(cm.texto) + '</p></li>';
      }).join('')
    : '<li class="vazio">Nenhum comentário registrado até o momento.</li>';

  const botoes = proximos.map(function (s) {
    return '<button class="btn btn-status" data-status="' + s + '">' +
      'Marcar como ' + LABEL_STATUS[s] + '</button>';
  }).join('');

  return '' +
    '<div class="detalhe-tags">' +
      '<span class="tag status-' + c.status + '">' + LABEL_STATUS[c.status] + '</span>' +
      '<span class="tag prio-' + c.prioridade + '">' + LABEL_PRIORIDADE[c.prioridade] + '</span>' +
      '<span class="tag ' + (sla.ok ? 'sla-ok' : 'sla-fora') + '">' + sla.txt + '</span>' +
    '</div>' +
    '<p class="detalhe-desc">' + escapar(c.descricao) + '</p>' +
    '<dl class="detalhe-grid">' +
      '<div><dt>Categoria</dt><dd>' + escapar(c.categoria) + '</dd></div>' +
      '<div><dt>Solicitante</dt><dd>' + escapar(c.solicitante) + '</dd></div>' +
      '<div><dt>Técnico responsável</dt><dd>' + escapar(c.tecnico || 'não atribuído') + '</dd></div>' +
      '<div><dt>Aberto em</dt><dd>' + fmtData(c.criado_em) + '</dd></div>' +
      '<div><dt>Prazo do SLA</dt><dd>' + fmtData(c.prazo_sla) + ' (' + SLA_HORAS[c.prioridade] + 'h)</dd></div>' +
      '<div><dt>Resolvido em</dt><dd>' + fmtData(c.resolvido_em) + '</dd></div>' +
    '</dl>' +
    (botoes ? '<div class="acoes"><span class="acoes-label">Alterar status do chamado</span>' +
      '<div class="acoes-botoes">' + botoes + '</div></div>' : '') +
    '<h4 class="secao-titulo">Histórico de comentários (' + c.comentarios.length + ')</h4>' +
    '<ul class="timeline">' + comentarios + '</ul>' +
    '<form class="form form-comentario" id="form-comentario">' +
      '<label for="novo-comentario">Adicionar comentário</label>' +
      '<textarea id="novo-comentario" rows="3" placeholder="Registre o andamento do atendimento" required></textarea>' +
      '<button class="btn btn-primary" type="submit">Publicar comentário</button>' +
    '</form>';
}

function ligarEventosDetalhe(c) {
  document.querySelectorAll('.btn-status').forEach(function (btn) {
    btn.addEventListener('click', async function () {
      btn.disabled = true;
      try {
        await api('/api/chamados/' + c.id + '/status', {
          method: 'PATCH',
          body: { status: btn.dataset.status }
        });
        toast('Status atualizado para ' + LABEL_STATUS[btn.dataset.status]);
        await abrirDetalhe(c.id);
        if (state.viewAtual === 'lista') carregarChamados();
        if (state.viewAtual === 'painel') carregarDashboard();
      } catch (err) {
        toast(err.message);
        btn.disabled = false;
      }
    });
  });

  const formComentario = document.getElementById('form-comentario');
  if (formComentario) {
    formComentario.addEventListener('submit', async function (e) {
      e.preventDefault();
      const campo = document.getElementById('novo-comentario');
      const texto = campo.value.trim();
      if (!texto) return;
      try {
        await api('/api/chamados/' + c.id + '/comentarios', {
          method: 'POST',
          body: { texto: texto }
        });
        toast('Comentário publicado');
        await abrirDetalhe(c.id);
      } catch (err) {
        toast(err.message);
      }
    });
  }
}