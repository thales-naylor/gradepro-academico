# GradePro — Planejador Acadêmico Multi-Curso, Balanceador de Semestres & Integração com IA

Aplicação web 100% frontend para planejamento curricular, controle de pré-requisitos, balanceamento automático de semestres futuros (considerando dificuldade `0.5–5.0 ★`, viabilidade de horários, estágio e meta de formatura) e integração direta com IAs como **AGY** e **Gemini**.

> **Fork público** evoluído a partir de [`LisboaLf/gradepro-academico`](https://github.com/LisboaLf/gradepro-academico), com arquitetura de dados normalizada por universidade para suportar todos os cursos da UFRJ sem duplicação de disciplinas.

---

## Funcionalidades Principais

### 1. Fluxograma & Progresso
- **Visão macro do curso:** períodos dinâmicos, destaque de **Caminho Crítico**, índice *Destrava X* e destaque de pré/co-requisitos ao passar o mouse.
- **Calibração rápida de dificuldades (`0.5` a `5.0 ★`):** seletor de meia-estrela (clique na metade esquerda/direita da estrela) com tabela rápida **Calibrar ★** e suporte a **dificuldade específica por turma/professor** (com herança automática da dificuldade geral da disciplina).
- **Configurador manual de pré-requisitos:** editor dedicado em 2 colunas (**Pré-requisitos**) para corrigir requisitos desatualizados em 1 clique, com aviso de ciclos.

### 2. Planejador & Grade Unificados
Tela única integrada em 3 colunas + barra superior retrátil:
- **Barra Horizontal de Semestres (expansível/recolhível):** compacta por padrão para priorizar a grade; quando expandida, permite arrastar matérias entre semestres, simular *Trancar/Reprovar* em cascata e conferir alertas de pré-requisito/carga.
- **Auto-Balanceador Transparente e Editável (coluna esquerda + modal Avançado):**
  - Prioriza **equilíbrio de dificuldade (`★`)** e **máximo de matérias simultâneas**, respeitando o **teto institucional de 32 créditos (UFRJ)** com alerta suave configurável (padrão `26 cr`).
  - **Viabilidade de horários:** evita choques entre turmas ativas e atribui automaticamente a melhor turma em cada semestre.
  - **Proteção contra semestre pesado:** limiar e teto de matérias difíceis juntas + **pares explícitos "Não cursar juntas"**.
  - **Priorização inteligente:** Caminho Crítico primeiro + **baixa prioridade para matérias que não prendem nada (`Destrava 0`)**.
  - **Condensação de dias (viés):** `Off` / `Moderado` / `Forte` para concentrar aulas em menos dias da semana.
  - **Curva de carga (Estágio):** `Uniforme`, `Leve no fim` ou `Estágio ++` (concentra matérias pesadas nos próximos períodos para aliviar a reta final).
  - **Meta de data de formatura:** calcula o mínimo possível e flexibiliza regras suaves progressivamente (sem quebrar pré-requisitos nem o teto de 32 cr) para cumprir a data escolhida, informando exatamente o que foi flexibilizado.
- **Grade Semanal + Manipulação (centro e direita):** grade visual com detecção de choques, bloqueios pessoais, exportação `.ics` (Google Calendar/Outlook), troca rápida de turmas e otimizador local Branch-and-Bound.

### 3. Central de IA & Importação em Lote (AGY / Gemini / SIGA)
Acessível pela **barra lateral retrátil** (aberta por padrão no desktop, recolhível com animação suave):
- **Exportar Dossiê p/ IA (`.md`):** gera um resumo completo (concluídas, cursando, pendentes com `★` e pré-requisitos, turmas ativas, bloqueios e todos os critérios de balanceamento) pronto para colar no AGY/Gemini.
- **Importar Plano da IA (`gradepro-ai-plan`):** importa o JSON devolvido pela IA como um **novo cenário** sem sobrescrever seus planos atuais.
- **Estimar / Importar Dificuldades (`gradepro-difficulties`):** gera prompt para a IA estimar notas `0.5–5.0 ★` (inclusive a partir de avaliações de veteranos/professores) e aplica tudo em 1 clique.
- **Importação em Lote (SIGA):** aceita tanto `{ courses, classOffers }` quanto o formato normalizado `{ subjects, curriculum, offers }`, com parser automático de horários em texto (`"schedule": "TER 10-12, QUI 10-12, QUI 13-15 (Prática)"`).

---

## Arquitetura de Dados Desacoplada (Multi-Curso / Multi-Universidade)

Para suportar múltiplos cursos da UFRJ (e outras universidades) sem duplicar disciplinas compartilhadas (como `MAC118`, `FIT112`, `MAE125`), os dados ficam normalizados em `src/data/universities/<universidade>/`:

```text
src/data/universities/
├── types.ts                  # Tipagem do modelo normalizado
├── resolver.ts               # resolveCurriculum(universityId, courseId, term)
└── ufrj/
    ├── university.json       # Metadados da UFRJ, período vigente e índice de cursos
    ├── subjects.json         # Catálogo universal de disciplinas indexado por código
    ├── offers/
    │   └── 2026-2.json       # Ofertas universais do período, deduplicadas por (courseCode, name)
    └── curricula/
        └── ufrj-eel.json     # Grade de Eng. Eletrônica e de Computação (apenas referências + pré-reqs)
```

### Como adicionar um novo curso ou novo período de ofertas
1. **Novo curso da UFRJ:**
   - Adicione eventuais disciplinas ainda ausentes em `src/data/universities/ufrj/subjects.json`.
   - Crie `src/data/universities/ufrj/curricula/<courseId>.json` referenciando apenas os códigos (`courseCode`, `recommendedPeriod`, `category`, `prerequisites`, `corequisites`).
   - Registre o curso na lista `courses` em `src/data/universities/ufrj/university.json`.
   - O `resolver.ts` descobre o novo curso automaticamente via `import.meta.glob`, sem precisar editar código TypeScript.
2. **Novas turmas/ofertas de um período (ex.: `2027-1`):**
   - Adicione `src/data/universities/ufrj/offers/2027-1.json` no formato `{ id, courseCode, name, professor, difficultyOverride, schedule }` e atualize `currentTerm` em `university.json`.

---

## Memória Separada do Usuário & Migração Segura

Os dados pessoais do aluno ficam isolados do catálogo no `localStorage` (um perfil independente por curso):
- `gradepro:user-profile:v2` (e sufixo `:<catalogId>` para cursos adicionais) — progresso, dificuldades (`0.5–5.0 ★`), edições manuais de pré-requisitos, turmas/professores personalizados, cenários e configurações.
- `gradepro:user-profile:backup:v2` — cópia automática de recuperação contra corrupção acidental.
- Migrações automáticas preservam perfis legados (incluindo IDs antigos `mural-*` e `ufrj-eng-eletronica`) sem perda de progresso, professores ou estrelas customizadas.

---

## Rodando Localmente

Pré-requisito: **Node.js 20+** (ou LTS).

```bash
npm install
npm run dev
```

No Windows, você também pode abrir diretamente com um clique usando `Abrir-GradePro.bat` (servidor local em `http://localhost:4173`) ou gerar um HTML portátil único com `Gerar-HTML-Compartilhavel.bat`.

### Testes e Build

```bash
npm test
npm run build
```

---

## Deploy Online (GitHub Pages)

O workflow `.github/workflows/deploy-pages.yml` executa `npm test`, compila com `npm run build` e publica automaticamente no **GitHub Pages** a cada push na branch `main` (basta ativar **Settings → Pages → Source: GitHub Actions**).
