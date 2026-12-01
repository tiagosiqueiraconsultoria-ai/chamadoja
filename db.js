const path = require('path');
const Database = require('better-sqlite3');

const db = new Database(path.join(__dirname, 'chamadoja.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  senha_hash TEXT NOT NULL,
  perfil TEXT NOT NULL CHECK (perfil IN ('solicitante','tecnico','admin')),
  ativo INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS categorias (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS chamados (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  titulo TEXT NOT NULL,
  descricao TEXT NOT NULL,
  categoria_id INTEGER NOT NULL REFERENCES categorias(id),
  solicitante_id INTEGER NOT NULL REFERENCES usuarios(id),
  tecnico_id INTEGER REFERENCES usuarios(id),
  prioridade TEXT NOT NULL CHECK (prioridade IN ('baixa','media','alta','critica')),
  status TEXT NOT NULL DEFAULT 'aberto'
    CHECK (status IN ('aberto','em_atendimento','resolvido','fechado')),
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  prazo_sla TEXT NOT NULL,
  resolvido_em TEXT,
  fechado_em TEXT
);

CREATE TABLE IF NOT EXISTS comentarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chamado_id INTEGER NOT NULL REFERENCES chamados(id) ON DELETE CASCADE,
  autor_id INTEGER NOT NULL REFERENCES usuarios(id),
  texto TEXT NOT NULL,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_chamados_status ON chamados(status);
CREATE INDEX IF NOT EXISTS idx_chamados_prazo ON chamados(prazo_sla);
`);

// Regra de negócio central: prazo de atendimento por prioridade
const SLA_HORAS = { critica: 4, alta: 24, media: 48, baixa: 72 };

function calcularPrazo(prioridade, dataBase = new Date()) {
  const horas = SLA_HORAS[prioridade] || 48;
  return new Date(dataBase.getTime() + horas * 3600 * 1000)
    .toISOString().slice(0, 19).replace('T', ' ');
}

module.exports = { db, SLA_HORAS, calcularPrazo };