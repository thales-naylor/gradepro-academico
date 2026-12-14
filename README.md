# GradePro — Planejador Acadêmico Multi-Curso, Balanceador de Semestres & Integração com IA

Aplicação web 100% frontend para planejamento curricular, controle de pré-requisitos, balanceamento automático de semestres futuros (considerando dificuldade `0.5–5.0 ★`, viabilidade de horários, estágio e meta de formatura) e integração direta com IAs como **AGY** e **Gemini**.

> **Fork público** evoluído a partir de [`LisboaLf/gradepro-academico`](https://github.com/LisboaLf/gradepro-academico), com arquitetura de dados normalizada por universidade para suportar todos os cursos da UFRJ sem duplicação de disciplinas.

---

## Funcionalidades Principais

### 1. Fluxograma & Progresso
- **Visão macro do curso:** períodos dinâmicos, destaque de **Caminho Crítico**, índice *Destrava X* e foco calmo de pré/co-requisitos (pausa de 0,5s no mouse ou **botão direito / alfinete** para travar o foco sem pulo vertical).
- **Calibração rápida de dificuldades (`0.5` a `5.0 ★`):** seletor de meia-estrela com tabela rápida **Calibrar ★** e suporte a **dificuldade específica por turma/professor**.
- **Configurador manual de pré-requisitos:** editor dedicado em 2 colunas (**Pré-requisitos**) para corrigir requisitos desatualizados em 1 clique.

### 2. Plano de Semestres (Fluxograma Interativo & Auto-Balanceador Parcial)
- **Visual familiar de Fluxograma (ou Grid):** colunas lado a lado com cards grandes das matérias, fáceis de **arrastar entre períodos**, **fixar matéria (`📌`)** ou **travar período inteiro (`🔒`)**.
- **Detector de impacto na formatura em tempo real:** mesmo planejando só 1 ou 2 períodos à frente, o app informa se suas escolhas atrasam a formatura em `+1` ou mais semestres e aponta qual matéria crítica ficou de fora.
- **Auto-Balanceador Parcial (Modo Rápido + Ajustes Avançados):**
  - Escopos: **Respeitar fixos**, **Só daqui pra frente**, **Só períodos selecionados** ou **Recomeçar do zero** — atualizando o cenário atual com **Desfazer** imediato (ou salvando como novo cenário).
  - Equilíbrio por dificuldade (`★`) + máx. matérias + teto real de **32 créditos (UFRJ)**, viabilidade de horários e respeito a bloqueios, curva de carga para estágio, pares proibidos, condensação de dias e meta de formatura.

### 3. Grade Horária & Bloqueios Visuais
- **Foco em 1 período por vez:** calendário semanal amplo + seleção limpa de turmas, com otimizador local sob demanda (`Otimizar horários`) e exportação `.ics`.
- **Horários Proibidos (Global & Multi-período):** seção dedicada abaixo da grade com seleção visual **arrastando o mouse direto na grade** (`1h` / `30m`), motivo opcional e aplicação em todos os períodos ou períodos selecionados (integrado ao Auto-Balanceador, Otimizador e Dossiê p/ IA).

### 4. Catálogo Visual de Turmas, Temas & Central de IA
Acessíveis pelo **menu lateral retrátil** (recolhido por padrão para deixar as telas principais limpas):
- **Mapa Semanal de Todas as Turmas:** na página da disciplina, exibe todas as turmas juntas dividindo a célula lado a lado em horários compartilhados (ex.: teórica comum + labs distintos).
- **Cadastro de Turma por Arraste na Grade:** pincel por tipo de aula (`Teórica`, `Prática`, `Lab`), atalho **"Copiar teórica de..."** e colagem rápida de texto do SIGA.
- **4 Temas Visuais × Claro/Escuro:** *Moderno*, *Acadêmico* (editorial/papel & bordô com serifa), *Pastel* (cores leitosas opacas) e *Botânico* (natural fosco).
- **Central de IA (AGY / Gemini / SIGA):** Dossiê `.md`, importação de `gradepro-ai-plan`, calibração de dificuldades (`gradepro-difficulties`) e importação em lote de matérias/ofertas.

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
