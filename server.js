const express = require('express');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { db, SLA_HORAS, calcularPrazo } = require('./db');
const { garantirDados } = require('./bootstrap');

const app = express();
const PORT = process.env.PORT || 3000;
const SECRET = process.env.JWT_SECRET || 'chamadoja-secret';

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function autenticar(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ erro: 'Token nao informado' });
  try {
    req.usuario = jwt.verify(token, SECRET);
    return next();
  } catch (e) {
    return res.status(401).json({ erro: 'Token invalido ou expirado' });
  }
}

function exigirPerfil(...perfis) {
  return (req, res, next) => {
    if (!perfis.includes(req.usuario.perfil)) {
      return res.status(403).json({ erro: 'Sem permissao para esta acao' });
    }
    return next();
  };
}

const SELECT_CHAMADO = `
SELECT c.*,
  cat.nome AS categoria,
  sol.nome AS solicitante,
  tec.nome AS tecnico,
  CASE WHEN c.status IN ('aberto','em_atendimento') AND datetime('now') > c.prazo_sla
       THEN 1 ELSE 0 END AS atrasado,
  CASE WHEN c.resolvido_em IS NOT NULL AND c.resolvido_em <= c.prazo_sla THEN 1
       WHEN c.resolvido_em IS NOT NULL THEN 0
       ELSE NULL END AS dentro_sla
FROM chamados c
JOIN categorias cat ON cat.id = c.categoria_id
JOIN usuarios sol ON sol.id = c.solicitante_id
LEFT JOIN usuarios tec ON tec.id = c.tecnico_id
`;

app.post('/api/auth/login', (req, res) => {
  const { email, senha } = req.body || {};
  if (!email || !senha) return res.status(400).json({ erro: 'Informe e-mail e senha' });

  const usuario = db
    .prepare('SELECT * FROM usuarios WHERE email = ? AND ativo = 1')
    .get(String(email).toLowerCase().trim());

  if (!usuario || !bcrypt.compareSync(senha, usuario.senha_hash)) {
    return res.status(401).json({ erro: 'E-mail ou senha invalidos' });
  }

  const payload = { id: usuario.id, nome: usuario.nome, email: usuario.email, perfil: usuario.perfil };
  const token = jwt.sign(payload, SECRET, { expiresIn: '8h' });
  return res.json({ token, usuario: payload });
});

app.get('/api/auth/me', autenticar, (req, res) => res.json(req.usuario));

app.get('/api/categorias', autenticar, (req, res) => {
  res.json(db.prepare('SELECT * FROM categorias ORDER BY nome').all());
});

app.get('/api/chamados', autenticar, (req, res) => {
  const condicoes = [];
  const params = [];

  if (req.usuario.perfil === 'solicitante') {
    condicoes.push('c.solicitante_id = ?');
    params.push(req.usuario.id);
  }
  if (req.query.status) {
    condicoes.push('c.status = ?');
    params.push(req.query.status);
  }
  if (req.query.prioridade) {
    condicoes.push('c.prioridade = ?');
    params.push(req.query.prioridade);
  }
  if (req.query.q) {
    condicoes.push('(c.titulo LIKE ? OR c.descricao LIKE ?)');
    params.push(`%${req.query.q}%`, `%${req.query.q}%`);
  }

  const sql = SELECT_CHAMADO +
    (condicoes.length ? ' WHERE ' + condicoes.join(' AND ') : '') +
    ' ORDER BY c.criado_em DESC';

  res.json(db.prepare(sql).all(...params));
});

app.get('/api/chamados/:id', autenticar, (req, res) => {
  const chamado = db.prepare(SELECT_CHAMADO + ' WHERE c.id = ?').get(req.params.id);
  if (!chamado) return res.status(404).json({ erro: 'Chamado nao encontrado' });
  if (req.usuario.perfil === 'solicitante' && chamado.solicitante_id !== req.usuario.id) {
    return res.status(403).json({ erro: 'Sem permissao para este chamado' });
  }

  const comentarios = db.prepare(`
    SELECT cm.*, u.nome AS autor
    FROM comentarios cm JOIN usuarios u ON u.id = cm.autor_id
    WHERE cm.chamado_id = ? ORDER BY cm.criado_em
  `).all(req.params.id);

  return res.json({ ...chamado, comentarios });
});

app.post('/api/chamados', autenticar, (req, res) => {
  const { titulo, descricao, categoria_id, prioridade } = req.body || {};

  if (!titulo || !descricao || !categoria_id || !prioridade) {
    return res.status(400).json({ erro: 'Preencha titulo, descricao, categoria e prioridade' });
  }
  if (!SLA_HORAS[prioridade]) {
    return res.status(400).json({ erro: 'Prioridade invalida' });
  }
  const categoria = db.prepare('SELECT id FROM categorias WHERE id = ?').get(categoria_id);
  if (!categoria) return res.status(400).json({ erro: 'Categoria inexistente' });

  const prazo = calcularPrazo(prioridade);

  const info = db.prepare(`
    INSERT INTO chamados (titulo, descricao, categoria_id, solicitante_id, prioridade, prazo_sla)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(titulo.trim(), descricao.trim(), categoria_id, req.usuario.id, prioridade, prazo);

  return res.status(201).json(db.prepare(SELECT_CHAMADO + ' WHERE c.id = ?').get(info.lastInsertRowid));
});

app.patch('/api/chamados/:id/status', autenticar, exigirPerfil('tecnico', 'admin'), (req, res) => {
  const { status } = req.body || {};
  const validos = ['aberto', 'em_atendimento', 'resolvido', 'fechado'];
  if (!validos.includes(status)) return res.status(400).json({ erro: 'Status invalido' });

  const chamado = db.prepare('SELECT * FROM chamados WHERE id = ?').get(req.params.id);
  if (!chamado) return res.status(404).json({ erro: 'Chamado nao encontrado' });

  const campos = ['status = ?'];
  const params = [status];

  if (status === 'em_atendimento' && !chamado.tecnico_id) {
    campos.push('tecnico_id = ?');
    params.push(req.usuario.id);
  }
  if (status === 'resolvido' && !chamado.resolvido_em) {
    campos.push("resolvido_em = datetime('now')");
  }
  if (status === 'fechado') {
    campos.push("fechado_em = datetime('now')");
    if (!chamado.resolvido_em) campos.push("resolvido_em = datetime('now')");
  }

  params.push(req.params.id);
  db.prepare(`UPDATE chamados SET ${campos.join(', ')} WHERE id = ?`).run(...params);

  return res.json(db.prepare(SELECT_CHAMADO + ' WHERE c.id = ?').get(req.params.id));
});

app.post('/api/chamados/:id/comentarios', autenticar, (req, res) => {
  const { texto } = req.body || {};
  if (!texto || !texto.trim()) return res.status(400).json({ erro: 'Escreva um comentario' });

  const chamado = db.prepare('SELECT * FROM chamados WHERE id = ?').get(req.params.id);
  if (!chamado) return res.status(404).json({ erro: 'Chamado nao encontrado' });
  if (req.usuario.perfil === 'solicitante' && chamado.solicitante_id !== req.usuario.id) {
    return res.status(403).json({ erro: 'Sem permissao para este chamado' });
  }

  db.prepare('INSERT INTO comentarios (chamado_id, autor_id, texto) VALUES (?, ?, ?)')
    .run(req.params.id, req.usuario.id, texto.trim());

  return res.status(201).json({ ok: true });
});

app.get('/api/dashboard', autenticar, exigirPerfil('tecnico', 'admin'), (req, res) => {
  const total = db.prepare('SELECT COUNT(*) AS total FROM chamados').get().total;
  const abertos = db.prepare(
    "SELECT COUNT(*) AS total FROM chamados WHERE status IN ('aberto','em_atendimento')"
  ).get().total;
  const atrasados = db.prepare(
    "SELECT COUNT(*) AS total FROM chamados WHERE status IN ('aberto','em_atendimento') AND datetime('now') > prazo_sla"
  ).get().total;
  const resolvidos = db.prepare(
    'SELECT COUNT(*) AS total FROM chamados WHERE resolvido_em IS NOT NULL'
  ).get().total;
  const noPrazo = db.prepare(
    'SELECT COUNT(*) AS total FROM chamados WHERE resolvido_em IS NOT NULL AND resolvido_em <= prazo_sla'
  ).get().total;
  const tempoMedio = db.prepare(`
    SELECT ROUND(AVG((julianday(resolvido_em) - julianday(criado_em)) * 24), 1) AS horas
    FROM chamados WHERE resolvido_em IS NOT NULL
  `).get().horas || 0;

  const porStatus = db.prepare('SELECT status, COUNT(*) AS total FROM chamados GROUP BY status').all();
  const porPrioridade = db.prepare('SELECT prioridade, COUNT(*) AS total FROM chamados GROUP BY prioridade').all();

  res.json({
    total,
    abertos,
    atrasados,
    resolvidos,
    percentual_sla: resolvidos ? Math.round((noPrazo / resolvidos) * 100) : 0,
    tempo_medio_horas: tempoMedio,
    por_status: Object.fromEntries(porStatus.map((r) => [r.status, r.total])),
    por_prioridade: Object.fromEntries(porPrioridade.map((r) => [r.prioridade, r.total]))
  });
});

app.use((req, res) => res.status(404).json({ erro: 'Rota nao encontrada' }));

garantirDados();
app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
});