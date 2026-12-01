const bcrypt = require('bcryptjs');
const { db, calcularPrazo } = require('./db');

function garantirDados() {
  const existentes = db.prepare('SELECT COUNT(*) AS n FROM usuarios').get().n;
  if (existentes > 0) {
    console.log('[bootstrap] Banco ja possui dados. Nada a fazer.');
    return;
  }

  const inserirUsuario = db.prepare(
    'INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES (?, ?, ?, ?)'
  );

  const pessoas = [
    ['Ana Souza', 'admin@chamadoja.com', 'admin123', 'admin'],
    ['Bruno Lima', 'tecnico@chamadoja.com', 'tecnico123', 'tecnico'],
    ['Carla Mendes', 'tecnico2@chamadoja.com', 'tecnico123', 'tecnico'],
    ['Diego Alves', 'usuario@chamadoja.com', 'usuario123', 'solicitante'],
    ['Elisa Rocha', 'usuario2@chamadoja.com', 'usuario123', 'solicitante']
  ];

  for (const p of pessoas) {
    inserirUsuario.run(p[0], p[1], bcrypt.hashSync(p[2], 10), p[3]);
  }

  const inserirCategoria = db.prepare('INSERT INTO categorias (nome) VALUES (?)');
  for (const c of ['Hardware', 'Software', 'Rede', 'Acesso e Senhas', 'Impressora']) {
    inserirCategoria.run(c);
  }

  const idUsuario = (email) =>
    db.prepare('SELECT id FROM usuarios WHERE email = ?').get(email).id;
  const idCategoria = (nome) =>
    db.prepare('SELECT id FROM categorias WHERE nome = ?').get(nome).id;

  const agora = Date.now();
  const dt = (h) =>
    new Date(agora + h * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ');

  const chamados = [
    { titulo: 'Computador da recepcao nao liga', descricao: 'Ao apertar o botao de power, nenhum LED acende. Tomada testada e funcionando.', categoria: 'Hardware', solicitante: 'usuario@chamadoja.com', tecnico: 'tecnico@chamadoja.com', prioridade: 'critica', status: 'resolvido', criadoH: -48, resolvidoH: -45 },
    { titulo: 'Sistema de vendas travando ao emitir nota', descricao: 'A tela congela ao clicar em emitir NF e precisa ser fechada pelo gerenciador de tarefas.', categoria: 'Software', solicitante: 'usuario2@chamadoja.com', tecnico: 'tecnico2@chamadoja.com', prioridade: 'alta', status: 'em_atendimento', criadoH: -30, resolvidoH: null },
    { titulo: 'Setor financeiro sem acesso a internet', descricao: 'Todos os computadores do setor apresentam pagina indisponivel desde as 8h.', categoria: 'Rede', solicitante: 'usuario@chamadoja.com', tecnico: null, prioridade: 'critica', status: 'aberto', criadoH: -5, resolvidoH: null },
    { titulo: 'Redefinicao de senha do e-mail corporativo', descricao: 'Usuario esqueceu a senha apos as ferias e nao consegue acessar a caixa.', categoria: 'Acesso e Senhas', solicitante: 'usuario2@chamadoja.com', tecnico: 'tecnico@chamadoja.com', prioridade: 'baixa', status: 'resolvido', criadoH: -60, resolvidoH: -50 },
    { titulo: 'Impressora fiscal sem resposta', descricao: 'Fila de impressao acumulada e impressora nao responde aos comandos.', categoria: 'Impressora', solicitante: 'usuario@chamadoja.com', tecnico: null, prioridade: 'media', status: 'aberto', criadoH: -10, resolvidoH: null },
    { titulo: 'Notebook apresenta lentidao ao abrir planilhas', descricao: 'Planilhas grandes levam mais de dois minutos para abrir.', categoria: 'Hardware', solicitante: 'usuario2@chamadoja.com', tecnico: 'tecnico2@chamadoja.com', prioridade: 'baixa', status: 'fechado', criadoH: -96, resolvidoH: -80 },
    { titulo: 'Instalacao de software de gestao no setor comercial', descricao: 'Necessario instalar a versao atualizada do sistema de gestao em 4 maquinas.', categoria: 'Software', solicitante: 'usuario@chamadoja.com', tecnico: 'tecnico@chamadoja.com', prioridade: 'media', status: 'em_atendimento', criadoH: -20, resolvidoH: null },
    { titulo: 'Wi-Fi caindo na sala 3', descricao: 'Conexao oscila a cada 10 minutos, afetando reunioes.', categoria: 'Rede', solicitante: 'usuario2@chamadoja.com', tecnico: null, prioridade: 'alta', status: 'aberto', criadoH: -12, resolvidoH: null }
  ];

  const inserirChamado = db.prepare(`
    INSERT INTO chamados
    (titulo, descricao, categoria_id, solicitante_id, tecnico_id, prioridade, status, criado_em, prazo_sla, resolvido_em, fechado_em)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const c of chamados) {
    const prazo = calcularPrazo(c.prioridade, new Date(agora + c.criadoH * 3600 * 1000));
    inserirChamado.run(
      c.titulo, c.descricao, idCategoria(c.categoria), idUsuario(c.solicitante),
      c.tecnico ? idUsuario(c.tecnico) : null, c.prioridade, c.status,
      dt(c.criadoH), prazo,
      c.resolvidoH !== null ? dt(c.resolvidoH) : null,
      c.status === 'fechado' ? dt(c.resolvidoH + 2) : null
    );
  }

  const inserirComentario = db.prepare(
    'INSERT INTO comentarios (chamado_id, autor_id, texto, criado_em) VALUES (?, ?, ?, ?)'
  );
  inserirComentario.run(1, idUsuario('tecnico@chamadoja.com'), 'Fonte substituida e equipamento testado. Chamado encerrado.', dt(-45));
  inserirComentario.run(2, idUsuario('tecnico2@chamadoja.com'), 'Solicitada atualizacao do modulo fiscal junto ao fornecedor.', dt(-26));
  inserirComentario.run(3, idUsuario('usuario@chamadoja.com'), 'Switch do setor apresenta luz vermelha.', dt(-4));

  console.log('[bootstrap] Dados de demonstracao criados.');
}

module.exports = { garantirDados };