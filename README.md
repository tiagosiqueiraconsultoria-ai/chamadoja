\# ChamadoJá — Sistema Web de Gestão de Chamados de TI



Sistema web para registro, acompanhamento e priorização de chamados de suporte técnico,

com controle automático de prazo por SLA.



Projeto Integrador — Programação Web

Curso Superior de Tecnologia em Análise e Desenvolvimento de Sistemas

Universidade Santo Amaro (UNISA)



\## Sobre o projeto



Em setores de TI, solicitações chegam por WhatsApp, e-mail e contato verbal, sem registro,

sem prazo e sem histórico. O ChamadoJá centraliza essas demandas: cada chamado recebe uma

prioridade que define automaticamente seu prazo de atendimento, e o gestor acompanha em um

painel quantos chamados estão atrasados e qual o percentual resolvido dentro do prazo.



\## Regra de negócio — SLA



A prioridade define o prazo de atendimento no momento da abertura:



|

&#x20;Prioridade 

|

&#x20;Prazo 

|

|

\------------

|

\-------

|

|

&#x20;Crítica    

|

&#x20;4 horas 

|

|

&#x20;Alta       

|

&#x20;24 horas 

|

|

&#x20;Média      

|

&#x20;48 horas 

|

|

&#x20;Baixa      

|

&#x20;72 horas 

|



Ao marcar o chamado como resolvido, o sistema grava a data e classifica o atendimento como

dentro ou fora do SLA. Chamados em aberto com prazo vencido são sinalizados como atrasados.



\## Tecnologias



\- \*\*Back-end:\*\* Node.js com Express

\- \*\*Banco de dados:\*\* SQLite (arquivo local, sem servidor)

\- \*\*Autenticação:\*\* JWT com senha criptografada via bcrypt

\- \*\*Front-end:\*\* HTML5, CSS3 e JavaScript puro consumindo a API via fetch

\- \*\*API:\*\* REST com endpoints em JSON



\## Arquitetura



O sistema segue o modelo de três camadas:



1\. \*\*Front-end\*\* (`public/`) — interface, validação de formulários e chamadas à API

2\. \*\*Back-end\*\* (`server.js`) — rotas REST, autenticação por token, regras de permissão e SLA

3\. \*\*Banco de dados\*\* (`db.js`) — SQLite com quatro tabelas relacionadas



\## Estrutura de arquivos



&#x20;   helpdesk/

&#x20;   ├── db.js              conexão, criação das tabelas e cálculo do SLA

&#x20;   ├── seed.js            população do banco com dados de demonstração

&#x20;   ├── server.js          API REST e servidor da interface

&#x20;   ├── package.json       dependências e comando de execução

&#x20;   └── public/

&#x20;       ├── index.html     tela de login

&#x20;       ├── app.html       painel, lista e formulário

&#x20;       ├── css/style.css  estilos

&#x20;       └── js/app.js      lógica do front-end



\## Como executar



Pré-requisito: Node.js instalado (versão 18 ou superior).



```bash

npm install

node seed.js

npm start

