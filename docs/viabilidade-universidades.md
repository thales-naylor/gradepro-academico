# Viabilidade de automatizar grades e turmas — 20 universidades brasileiras

Pesquisa feita em 18/12/2026, nos sites oficiais, sem login.
Pergunta: dá para baixar **em lote**, sem login, (a) as **grades curriculares** e
(b) as **turmas com dia e horário**, e transformar isso no formato do GradePro
(`curricula/*.json` + `offers/<período>.json`)?

## Importadas em 18/12/2026

| Universidade | Cursos | Disciplinas | Turmas c/ horário | Período | Pré-requisitos |
|---|---|---|---|---|---|
| Unicamp | 74 | 7.962 | 3.763 | 2027.1 | Catálogo 2027 (todas as disciplinas); "ou" resolvido pela grade de cada curso |
| USP | 393 | 12.742 | 7.945 | 2027.1 | Da própria grade (só "Requisito"; "fraco"/"indicação de conjunto" ficam de fora) |
| UnB | 156 | 9.061 | 6.074 | 2027.1 | Detalhe público de cada componente (só obrigatórias) |
| UFBA | 116 | 7.424 | 2.391 | 2026.2 | Detalhe público de cada componente (só obrigatórias) |

Limites conhecidos:
- Unicamp: cursos com várias modalidades ficam só com o núcleo comum e a 1a proposta de currículo.
- USP: ~12 mil páginas de turma (`obterTurma`) na primeira execução; depois tudo vem de `.cache/usp`.
- SIGAA: créditos = carga horária / 15; optativas sem pré-requisito; UFBA tem muitas turmas "A definir" (sem horário, ficam de fora).
- Disciplinas só ofertadas no outro semestre aparecem "sem turma" até o próximo sync (ex. períodos pares na USP em 2027.1).

## Escala de dificuldade

| Nota | Significado |
|---|---|
| ✅ Feito | Já integrada no GradePro |
| 1 — Fácil | HTML estático por URL previsível; um script `fetch` resolve |
| 2 — Moderada | Público, mas exige sessão/formulário (JSF `ViewState`), muitos pedidos ou parser de código de horário |
| 3 — Trabalhosa | Dados públicos só em parte (ex.: grade sim, horário não) ou exportação manual por período |
| 4 — Difícil | Nada público encontrado; dependeria de PDFs soltos por unidade ou de envio pelos alunos |
| 5 — Inviável | Atrás de login (SSO/portal do aluno) ou inexistente; só cadastro manual/IA pelo próprio aluno |

**Verificado** = abrimos a página e vimos turmas com dia+horário. **Parcial** = página pública abriu,
mas não extraímos turmas. **Não encontrado** = nada público nas páginas oficiais visitadas.

## Resumo

| # | Universidade | Sistema / fonte | Grades (a) | Turmas com horário (b) | Nota | Status da verificação |
|---|---|---|---|---|---|---|
| 1 | UFF | IdUFF (PDF) + Quadro de Horários | ✅ | ✅ | ✅ Feito | Em produção |
| 2 | PUC-Rio | CCG (HTML) + CSV "Horário das Disciplinas" | ✅ | ✅ (CSV baixado à mão) | ✅ Feito | Em produção |
| 3 | UFRJ | SIGA (repositório de currículos + quadro de turmas) | ✅ | Hoje só Eng. Eletrônica; o SIGA mostra só as turmas de verão até a abertura de 2027.1 (fev.) | ✅ grades / 2 turmas | Aguardando período |
| 4 | Unicamp | DAC: Catálogo + Caderno de Horários | HTML estático | HTML estático, por disciplina | ✅ | Importada (`sync:unicamp`, 2027.1) |
| 5 | USP | JupiterWeb | HTML estático | HTML estático, por disciplina | ✅ | Importada (`sync:usp`, 2027.1) |
| 6 | UnB | SIGAA (público) | HTML (lista de cursos) | Formulário JSF por departamento; **2027.1 já publicado** | ✅ | Importada (`sync:sigaa`, 2027.1) |
| 7 | UFBA | SIGAA (público) | Mesmo modelo | Horário dentro da coluna "Local"; dá para importar 2026.2 já (2027.1 ainda não saiu) | ✅ | Importada (`sync:sigaa`, 2026.2 como base) |
| 8 | UFC | SIGAA (formulário diferente) | Mesmo modelo | Campos extras; a busca simples deu erro no servidor | **3** | Falhou |
| 9 | UFPE | SIGAA (público) | Mesmo modelo | Busca pública volta vazia em qualquer período | **4** | Testado, sem dados |
| 10 | UFSC | CAGR (Cadastro de Turmas) | PDF por curso | Formulário JSF, horário codificado | **2–3** | Parcial |
| 11 | PUC-SP | Site da graduação | HTML por curso | "Grade horária" sem dia/hora | **3** | Parcial |
| 12 | UFRGS | Portal do Aluno | Não encontrado | Não encontrado | **4** | Não encontrado |
| 13 | UERJ | DEP / Aluno Online | Fluxogramas (HTML/PDF) | Não encontrado | **4** | Parcial |
| 14 | UNIFESP | Prograd | Não verificado (403) | Não encontrado | **4** | Falhou |
| 15 | Mackenzie | Site institucional | Não encontrado | Não encontrado | **4** | Não encontrado |
| 16 | UFMG | minhaUFMG (SSO) | Regras gerais apenas | Atrás de login | **5** | Login confirmado |
| 17 | UFPR | SIGA UFPR | Não encontrado | Atrás de login | **5** | Login confirmado |
| 18 | UNESP | Sistemas por câmpus | Não encontrado | Não encontrado | **5** | Não encontrado |
| 19 | UNIP | Site institucional | Páginas de curso (não lidas) | Não encontrado | **5** | Não encontrado |
| 20 | Estácio | Site institucional | "Em breve" | Não encontrado | **5** | Não encontrado |

## SIGAA: mesmo sistema em várias federais, mas cada instalação muda

UnB, UFPE, UFC, UFBA, UFRN (e, pelo que é público, UFPB, UFPA e dezenas de federais/IFs) usam o
**SIGAA**, que tem a mesma página pública `/sigaa/public/turmas/listar.jsf`. Testamos de ponta a ponta na UnB:

1. `GET /sigaa/public/home.jsf` (cria a sessão `JSESSIONID`);
2. `GET /sigaa/public/turmas/listar.jsf` (lê `javax.faces.ViewState`, a lista de unidades e o nome do botão "Buscar");
3. `POST` com `inputNivel=G`, `inputDepto=<unidade>`, `inputAno`, `inputPeriodo`.

A resposta traz, em HTML, código, nome, turma, professor, carga horária, código de horário (`235T45`),
**dias e horas por extenso** ("Segunda-feira 16:00 às 17:50"), vagas ofertadas/ocupadas e sala. Exemplo real:
`CIC0004 – Algoritmos e Programação de Computadores, turma 03, 2026.2, Seg/Ter/Qui 16:00–17:50, 46 vagas`.

Sem a etapa 1 o servidor responde `302` para a home: é só manter o cookie. Não há CAPTCHA.
As grades ficam em `/sigaa/public/curso/lista.jsf?nivel=G` → "Estruturas Curriculares" de cada curso.

### Teste de 18/12/2026: o SIGAA **não** é igual em todo lugar

Busquei 2026.2 e 2027.1 no departamento de Matemática (UFPE: Centro de Informática) de cada uma:

| Universidade | 2026.2 | 2027.1 | Horário na listagem pública? | Conclusão |
|---|---|---|---|---|
| UnB | sim | **128 turmas** (0 vagas ocupadas: pré-matrícula) | Sim, por extenso + código | Dá para baixar **agora** |
| UFBA | 128 turmas | 1 turma | Sim, dentro de "Local" ("Terça Horários 14:50 às 15:45", hora a hora) | Importar 2026.2 agora; trocar quando sair 2027.1 |
| UFRN | 76 turmas | 67 turmas | **Não**: só código, docente e local | Listagem pública sem horário; precisaria de outra página |
| UFPE | vazio | vazio | — | Busca pública não devolve turmas (testado também 2026.1) |
| UFC | erro | erro | — | Formulário tem campos extras (`selectCurso`, `checkRel`); a busca gerou "Comportamento Inesperado" |

Atenção: no SIGAA da UFC, cada erro dispara um e-mail automático para a TI deles. O robô precisa
replicar exatamente o formulário de cada instalação antes de rodar em lote.

**Conclusão:** um `scripts/fetch-sigaa.mjs` reaproveita o fluxo de sessão + POST, mas cada instalação
precisa de ajuste (campos do formulário, onde fica o horário, se a listagem pública tem horário).
Hoje funcionam de ponta a ponta a **UnB** (2027.1) e a **UFBA** (2026.2, como base até sair 2027.1).

### Quando cada universidade publica o próximo período

Igual à UFRJ, que por enquanto só mostra as turmas de verão: cada universidade abre a oferta numa data diferente.
O script deve guardar o período lido e não substituir o arquivo atual por uma oferta vazia ou parcial
(ex.: UFBA 2027.1 com 1 turma).

**Período anterior serve como base.** Se o próximo período ainda não saiu, importar o último período completo
(ex.: UFBA 2026.2) já é útil: horários e professores costumam se repetir, e o app marca o período
(`currentTerm`) para o aluno saber de qual semestre são as turmas. Limite: disciplinas oferecidas só uma vez por
ano aparecem no semestre "errado" (como Serviço Social na PUC-Rio, que só abre períodos pares no 2º semestre).
Na UFRJ nem isso existe hoje, porque o SIGA só mostra as turmas de verão.

## Detalhes por universidade

### Unicamp — nota 1
- **Turmas:** `dac.unicamp.br/portal/caderno-de-horarios/<ano>/<período>/S/G/<instituto>/<disciplina>`,
  ex. `.../2027/1/S/G/IC/MC102`. HTML estático: turma, vagas, matriculados, **"Segunda 14:00 - 16:00 CB03"**,
  docentes e **reserva de vagas por curso** (útil para filtrar o que cada curso pode puxar).
  O índice por instituto lista as disciplinas. Já tem 2027/1.
- **Grades:** `dac.unicamp.br/sistemas/catalogos/grad/catalogo<ano>/cursos/<código>g/curriculo.html` (estático).
- **Esforço:** ~1 dia. São muitos pedidos (uma página por disciplina), então precisa de cache e intervalo entre pedidos.

### USP — nota 2
- **Turmas:** `uspdigital.usp.br/jupiterweb/obterTurma?sgldis=MAC0110`: HTML estático com turma, período,
  "ter 08:00 09:40", professor, vagas e inscritos. Já mostra 2027.
- **Grades:** `jupCursoLista?codcg=<unidade>&tipo=N` lista cursos; `listarGradeCurricular?codcg=…&codcur=…&codhab=…`
  traz disciplinas, créditos e requisitos (`codhab=0` funcionou; `codhab=1` veio vazio).
- **Cuidados:** codificação latin1; volume enorme (milhares de disciplinas); uma requisição por disciplina.
  O projeto MatrUSP já raspa o JupiterWeb (referência de formato).

### UnB, UFBA, UFC, UFPE (SIGAA)
- Ver o teste acima: UnB nota 2 (pronta), UFBA nota 2 (esperar 2027.1), UFC nota 3 (formulário próprio), UFPE nota 4 (listagem vazia).
- **Cuidados:** um POST por departamento × período; o código de horário SIGAA (`235T45` = dias 2,3,5, turno T, aulas 4–5) também aparece por extenso na UnB.

### UFSC — nota 2–3
- **Turmas:** `cagr.sistemas.ufsc.br/modules/comunidade/cadastroTurmas/` é público (JSF/RichFaces), com
  ~5.400 turmas por consulta. O horário vem codificado (`2.1330-3 / CCS-J006` = segunda, 13:30, 3 aulas, sala).
  O projeto MatrUFSC já raspa essa página.
- **Grades:** `cagr.sistemas.ufsc.br/relatorios/curriculoCurso?curso=<id>` devolve **PDF** (JasperReports),
  parecido com o caso UFF: dá para reaproveitar a ideia do parser por coordenadas.

### PUC-SP — nota 3
- Páginas por curso (`pucsp.br/graduacao/<curso>`) com **Matriz Curricular** e "Grade Horária"
  (disciplina, professor e carga por período/turno, atualizada em 17/12/2026), mas **sem dia e hora**.
- Grades: viável. Turmas com horário: não públicas.

### UFRJ — grades feitas, turmas nota 3
- Grades já vêm do repositório público do SIGA (`npm run sync:ufrj`).
- Turmas em lote não foram verificadas nesta pesquisa; hoje só temos as de Eng. Eletrônica, cadastradas à mão.

### UFRGS, UERJ, UNIFESP, Mackenzie — nota 4
- **UFRGS:** a orientação aos alunos é "Matrícula → Horários e vagas por grupo de matrícula", dentro do portal. Não achamos versão pública.
- **UERJ:** o DEP publica fluxogramas e um acervo de currículos (pedido por e-mail); o Aluno Online não mostra conteúdo sem login.
- **UNIFESP:** a página da Prograd devolveu 403; a universidade é descentralizada por câmpus.
- **Mackenzie:** páginas institucionais muito grandes, sem grade/horário nas partes lidas.

### UFMG, UFPR, UNESP, UNIP, Estácio — nota 5
- **UFMG:** oferta e matrícula ficam no minhaUFMG (SSO). As unidades publicam PDFs soltos (ex.: horário de Biomedicina 2026.1).
- **UFPR:** o SIGA exige login (e o site da Prograd teve erro de certificado TLS).
- **UNESP:** cada câmpus tem o próprio sistema; o portal central carrega tudo por JavaScript.
- **UNIP / Estácio:** são as maiores em número de alunos, mas muito EAD. Horário depende do polo e fica na área do aluno;
  a Estácio mostra "Em breve" na grade curricular.
- **Caminho possível:** fluxo atual de cadastro com IA + submissão de curso por issue (`register-course`).

## Ordem recomendada

1. **Unicamp:** HTML estático, mais simples e com dados mais ricos (reserva por curso).
2. **SIGAA: UnB (2027.1) e UFBA (2026.2 como base)**; UFC e UFPE só com ajuste próprio.
3. **USP:** maior em prestígio e volume; precisa de cache bom.
4. **UFSC:** JSF + PDF; reaproveita a experiência da UFF.
5. **PUC-SP e UFRJ (turmas):** só grades, ou exportação manual como na PUC-Rio.
6. **Demais (notas 4–5):** deixar para cadastro com IA ou envio pela comunidade.

## Notas técnicas para os scripts

- **Padrão do repo:** `fetch-<uni>.mjs` (baixa para `.cache/<uni>`) + `build-<uni>-data.mjs` (gera JSON), sem dependências externas.
- **Boa conduta:** User-Agent identificado (`GradePro-Academico-Sync/1.0`), 1–6 pedidos em paralelo, intervalo entre pedidos e cache local.
  Só páginas públicas; nunca contornar login ou CAPTCHA.
- **Peso:** turmas de universidades grandes passam de 400 KB (a PUC-Rio deu 430 KB). Devem ser carregadas sob demanda, como PUC e UFF.
- **Escopo das turmas:** o app agora deixa puxar qualquer disciplina da universidade ("Outros cursos"),
  então vale importar **todas** as turmas do período, não só as das grades.

## Fontes consultadas

- Unicamp: <https://www.dac.unicamp.br/portal/caderno-de-horarios/2027/1/S/G/IC/MC102>, <https://www.dac.unicamp.br/portal/graduacao/catalogos-de-cursos>
- USP: <https://uspdigital.usp.br/jupiterweb/obterTurma?sgldis=MAC0110>, <https://uspdigital.usp.br/jupiterweb/jupCursoLista?codcg=45&tipo=N>, [guia JupiterWeb (FAU)](https://fau.usp.br/wp-content/uploads/2025/02/JUPITERWEB_DisciplinasUSP.pdf)
- SIGAA: <https://sigaa.unb.br/sigaa/public/turmas/listar.jsf>, <https://sigaa.ufpe.br/sigaa/public/turmas/listar.jsf>, <https://si3.ufc.br/sigaa/public/turmas/listar.jsf>, <https://sigaa.ufba.br/sigaa/public/turmas/listar.jsf>, <https://sigaa.ufrn.br/sigaa/public/turmas/listar.jsf>, <https://sigaa.unb.br/sigaa/public/curso/lista.jsf?nivel=G&aba=p-ensino>
- UFSC: <https://cagr.sistemas.ufsc.br/modules/comunidade/cadastroTurmas/>, <https://cagr.sistemas.ufsc.br/relatorios/curriculoCurso?curso=208>
- UFMG: <https://sistemas.ufmg.br/>, <https://www.ufmg.br/prograd/oferta/mapa>, [cronograma de oferta 2027](https://www.ufmg.br/drca/wp-content/uploads/2026/12/Cronograma-de-Oferta-e-Matricula-2027.pdf)
- UFRGS: <https://www.ufrgs.br/ufrgs/ensino/graduacao>, <https://www.ufrgs.br/ime/matricula-veteranos/>
- UFPR: <https://siga.ufpr.br/> · UNESP: <https://www2.unesp.br/portal> · UNIFESP: <https://www.unifesp.br/reitoria/prograd/>
- UERJ: <https://www.dep.uerj.br/acervo_curriculos.php> · PUC-SP: <https://www.pucsp.br/graduacao/administracao>
- Mackenzie: <https://www.mackenzie.br/graduacao> · UNIP: <https://www.unip.br/cursos/graduacao/index.aspx> · Estácio: <https://estacio.br/cursos/graduacao/administracao>
