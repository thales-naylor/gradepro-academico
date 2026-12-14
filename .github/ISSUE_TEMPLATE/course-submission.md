---
name: Submeter Novo Curso / Atualização de Grade
about: Envie o JSON de um curso (gerado no GradePro ou com IA) para entrar no catálogo oficial do site.
title: "[Novo Curso] Nome do Curso (UNIVERSIDADE)"
labels: course-submission
assignees: ""
---

### Dados do Curso
- **Curso:** (ex.: Nutrição)
- **Universidade:** (ex.: UFF)
- **Período das turmas (se houver):** (ex.: 2026.2)

### JSON do Curso
Cole abaixo o JSON exportado pelo GradePro (ou gerado pelo prompt padrão de IA), **ou arraste o arquivo `.json` diretamente aqui**:

```json
{
  "name": "Nome do Curso",
  "institution": "SIGLA",
  "totalPeriods": 8,
  "courses": [],
  "classOffers": []
}
```
