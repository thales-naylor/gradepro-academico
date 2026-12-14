import type {
  AppState,
  ClassOffer,
  Course,
  CourseCatalog,
  CourseCategory,
  CourseStatus,
  DayOfWeek,
  DifficultyLevel,
  PlannedSemester,
  Scenario,
  SlotType,
  TimeSlot,
} from '../../types';

export const UFRJ_ENG_ELETRONICA_ID = 'ufrj-eng-eletronica';

function makeCourse(
  code: string,
  name: string,
  recommendedPeriod: number,
  credits: [number, number, number],
  category: CourseCategory,
  prerequisites: string[] = [],
  corequisites: string[] = [],
  options?: {
    isElectiveSlot?: boolean;
    minCreditsRequired?: number;
    status?: CourseStatus;
    difficulty?: DifficultyLevel;
  }
): Course {
  return {
    id: code,
    code,
    name,
    recommendedPeriod,
    credits: {
      total: credits[0],
      theory: credits[1],
      practice: credits[2],
    },
    category,
    prerequisites,
    corequisites,
    status: options?.status ?? 'pendente',
    difficulty: options?.difficulty ?? 3,
    isElectiveSlot: options?.isElectiveSlot,
    minCreditsRequired: options?.minCreditsRequired,
  };
}

function makeSlot(
  id: string,
  day: DayOfWeek,
  startHour: number,
  startMin: number,
  endHour: number,
  endMin: number,
  type: SlotType = 'Teórica'
): TimeSlot {
  return {
    id,
    day,
    startMinutes: startHour * 60 + startMin,
    endMinutes: endHour * 60 + endMin,
    type,
  };
}

export function createUfrjEngEletronicaCourses(startBlank = false): Course[] {
  const statusForPeriod = (period: number): CourseStatus => {
    if (startBlank) return 'pendente';
    if (period <= 3) return 'concluida';
    if (period === 4) return 'cursando';
    return 'pendente';
  };

  const raw: Course[] = [
    // 1º Período
    makeCourse('EEL170', 'Computação I', 1, [5, 4, 1], 'obrigatoria'),
    makeCourse('MAC118', 'Cálculo I', 1, [6, 6, 0], 'obrigatoria'),
    makeCourse('FIT112', 'Física I', 1, [4, 4, 0], 'obrigatoria'),
    makeCourse('FIS111', 'Física Experimental I', 1, [1, 0, 1], 'obrigatoria'),
    makeCourse('IQG111', 'Química', 1, [4, 4, 0], 'obrigatoria'),
    makeCourse('OPT-RG1-1', 'Optativa Escolha Restrita Grupo 1 (I)', 1, [2, 2, 0], 'restrita', [], [], {
      isElectiveSlot: true,
    }),

    // 2º Período
    makeCourse('EEL270', 'Computação II', 2, [5, 4, 1], 'obrigatoria', ['EEL170']),
    makeCourse('MAC128', 'Cálculo II', 2, [4, 4, 0], 'obrigatoria', ['MAC118']),
    makeCourse('FIT122', 'Física II', 2, [4, 4, 0], 'obrigatoria', ['MAC118', 'FIT112']),
    makeCourse('FIS121', 'Física Experimental II', 2, [1, 0, 1], 'obrigatoria', ['FIS111', 'FIT112']),
    makeCourse('EEL280', 'Circuitos Lógicos', 2, [5, 4, 1], 'obrigatoria'),
    makeCourse('MAE125', 'Álgebra Linear II', 2, [4, 4, 0], 'obrigatoria'),
    makeCourse('EEH210', 'Engenharia e Meio Ambiente', 2, [2, 2, 0], 'obrigatoria'),

    // 3º Período
    makeCourse('MAC238', 'Cálculo III', 3, [4, 4, 0], 'obrigatoria', ['MAC128']),
    makeCourse('FIM230', 'Física III', 3, [4, 4, 0], 'obrigatoria', ['MAC128', 'FIT122']),
    makeCourse('FIN231', 'Física Experimental III', 3, [1, 0, 1], 'obrigatoria', ['FIT122', 'FIS121']),
    makeCourse('EEL350', 'Sistemas Lineares I', 3, [5, 4, 1], 'obrigatoria', ['MAC128', 'MAE125']),
    makeCourse('EEL356', 'Métodos Matemáticos', 3, [4, 4, 0], 'obrigatoria', ['MAC128', 'MAE125']),
    makeCourse('EEG105', 'Sistemas Projetivos', 3, [4, 3, 1], 'obrigatoria'),

    // 4º Período
    makeCourse('EEL315', 'Eletrônica I', 4, [3, 2, 1], 'obrigatoria'),
    // Física IV atualizada: não exige mais Cálculo III (MAC238), apenas Física III (FIM230)
    makeCourse('FIM240', 'Física IV', 4, [4, 4, 0], 'obrigatoria', ['FIM230']),
    makeCourse('FIN241', 'Física Experimental IV', 4, [1, 0, 1], 'obrigatoria', ['FIM230', 'FIN231']),
    makeCourse('EEL420', 'Circuitos Elétricos I', 4, [5, 4, 1], 'obrigatoria', ['EEL350']),
    makeCourse('EEL480', 'Sistemas Digitais', 4, [5, 4, 1], 'obrigatoria', ['EEL280']),
    makeCourse('EEL470', 'Algoritmos e Estruturas de Dados', 4, [5, 4, 1], 'obrigatoria'),

    // 5º Período
    makeCourse('EEL410', 'Eletrônica II', 5, [5, 4, 1], 'obrigatoria', ['EEL315', 'EEL420']),
    makeCourse('EEL535', 'Teoria Eletromagnética II', 5, [5, 4, 1], 'obrigatoria', ['FIM230', 'FIM240']),
    makeCourse('EEL525', 'Circuitos Elétricos II', 5, [5, 4, 1], 'obrigatoria', ['EEL420']),
    makeCourse('EEL555', 'Sistemas Lineares II', 5, [5, 4, 1], 'obrigatoria', ['EEL350']),
    makeCourse('EEL580', 'Arquitetura de Computadores', 5, [5, 4, 1], 'obrigatoria'),

    // 6º Período
    makeCourse('EEL515', 'Eletrônica III', 6, [5, 4, 1], 'obrigatoria', ['EEL410']),
    makeCourse('EEL660', 'Controle Linear I', 6, [5, 4, 1], 'obrigatoria', ['EEL555']),
    makeCourse('EEL640', 'Comunicações I', 6, [5, 4, 1], 'obrigatoria', ['EEL555'], ['EEL630']),
    makeCourse('EEL630', 'Modelos Probabilísticos', 6, [4, 4, 0], 'obrigatoria', ['EEL356']),
    makeCourse('EEL670', 'Linguagens de Programação', 6, [5, 4, 1], 'obrigatoria'),

    // 7º Período
    makeCourse('EEL615', 'Eletrônica IV', 7, [5, 4, 1], 'obrigatoria', ['EEL515']),
    makeCourse('EELX00', 'Projeto Integrado', 7, [1, 0, 1], 'obrigatoria'),
    makeCourse('EEL760', 'Controle Linear II', 7, [5, 4, 1], 'obrigatoria', ['EEL660']),
    makeCourse('EEL740', 'Comunicações II', 7, [5, 4, 1], 'obrigatoria', ['EEL640']),
    makeCourse('EEL711', 'Processamento de Sinais', 7, [5, 4, 1], 'obrigatoria', ['EEL555']),
    makeCourse('EEL770', 'Sistemas Operacionais', 7, [5, 4, 1], 'obrigatoria'),

    // 8º Período
    makeCourse('EEL710', 'Instrumentação e Técnicas de Medidas', 8, [5, 4, 1], 'obrigatoria', ['EEL615']),
    makeCourse('EEE387', 'Conversão de Energia', 8, [5, 4, 1], 'obrigatoria', ['EEL525']),
    makeCourse('EEWX00', 'Projeto de Graduação', 8, [4, 0, 4], 'obrigatoria'),
    makeCourse('OPT-COND-8', 'Optativas Escolha Condicionada (8º Per.)', 8, [12, 12, 0], 'condicionada', [], [], {
      isElectiveSlot: true,
    }),
    makeCourse('OPT-RG1-8', 'Optativa Escolha Restrita Grupo 1 (II)', 8, [2, 2, 0], 'restrita', [], [], {
      isElectiveSlot: true,
    }),

    // 9º Período
    makeCourse('EEI312', 'Economia', 9, [4, 3, 1], 'obrigatoria'),
    makeCourse('OPT-RG1-9', 'Optativa Escolha Restrita Grupo 1 (III)', 9, [4, 4, 0], 'restrita', [], [], {
      isElectiveSlot: true,
    }),
    makeCourse('OPT-COND-9', 'Optativas Escolha Condicionada (9º Per.)', 9, [12, 12, 0], 'condicionada', [], [], {
      isElectiveSlot: true,
    }),
    makeCourse('OPT-LIV-9', 'Optativa Escolha Livre (I)', 9, [4, 4, 0], 'livre', [], [], {
      isElectiveSlot: true,
    }),

    // 10º Período
    makeCourse('EEWU00', 'Estágio Obrigatório', 10, [2, 0, 2], 'obrigatoria'),
    makeCourse('EEI321', 'Organização das Indústrias', 10, [4, 3, 1], 'obrigatoria'),
    makeCourse('OPT-COND-10', 'Optativas Escolha Condicionada (10º Per.)', 10, [8, 8, 0], 'condicionada', [], [], {
      isElectiveSlot: true,
    }),
    makeCourse('OPT-LIV-10', 'Optativa Escolha Livre (II)', 10, [4, 4, 0], 'livre', [], [], {
      isElectiveSlot: true,
    }),
  ];

  return raw.map((c) => ({
    ...c,
    status: statusForPeriod(c.recommendedPeriod),
  }));
}

export const CURRENT_OFFERS_SEED_VERSION = 2;

export const LEGACY_SEED_OFFER_IDS: readonly string[] = [
  'offer-eel410-a',
  'offer-eel410-b',
  'offer-eel525-a',
  'offer-eel525-b',
  'offer-eel555-a',
  'offer-eel555-b',
  'offer-eel535-a',
  'offer-eel535-b',
  'offer-eel580-a',
  'offer-eel580-b',
  'offer-eel580-c',
  'offer-eel640-a',
  'offer-eel630-a',
];

export const LEGACY_OFFER_REMAP: Record<string, string> = {
  'offer-eel410-a': 'mural-eel410-el1',
  'offer-eel410-b': 'mural-eel410-el2',
  'offer-eel525-a': 'mural-eel525-unica',
  'offer-eel525-b': 'mural-eel525-unica',
  'offer-eel555-a': 'mural-eel555-unica',
  'offer-eel555-b': 'mural-eel555-unica',
  'offer-eel535-a': 'mural-eel535-unica',
  'offer-eel535-b': 'mural-eel535-unica',
  'offer-eel580-a': 'mural-eel580-unica',
  'offer-eel580-b': 'mural-eel580-unica',
  'offer-eel580-c': 'mural-eel580-unica',
  'offer-eel640-a': 'mural-eel640-unica',
  'offer-eel630-a': 'mural-eel630-unica',
};

function makeOffer(
  id: string,
  courseCode: string,
  name: string,
  blocks: [DayOfWeek, number, number, number, number, SlotType][]
): ClassOffer {
  return {
    id,
    courseCode,
    name,
    active: true,
    slots: blocks.map(([day, sh, sm, eh, em, type], idx) =>
      makeSlot(`${id}-s${idx + 1}`, day, sh, sm, eh, em, type)
    ),
  };
}

export function createUfrjEngEletronicaClassOffers(): ClassOffer[] {
  return [
    // ==================== 1º Período ====================
    makeOffer('mural-mac118-unica', 'MAC118', 'Turma Única', [
      ['SEG', 15, 0, 17, 0, 'Teórica'],
      ['QUA', 15, 0, 17, 0, 'Teórica'],
      ['SEX', 15, 0, 17, 0, 'Teórica'],
    ]),
    makeOffer('mural-eel170-el1', 'EEL170', 'EL1', [
      ['TER', 15, 0, 17, 0, 'Teórica'],
      ['QUI', 15, 0, 17, 0, 'Teórica'],
      ['QUI', 8, 0, 10, 0, 'Prática'],
    ]),
    makeOffer('mural-eel170-el2', 'EEL170', 'EL2', [
      ['TER', 15, 0, 17, 0, 'Teórica'],
      ['QUI', 15, 0, 17, 0, 'Teórica'],
      ['QUI', 10, 0, 12, 0, 'Prática'],
    ]),
    makeOffer('mural-fit112-unica', 'FIT112', 'Turma Única', [
      ['QUA', 13, 0, 15, 0, 'Teórica'],
      ['SEX', 13, 0, 15, 0, 'Teórica'],
    ]),
    makeOffer('mural-fis111-el1-el2', 'FIS111', 'EL1/EL2', [
      ['QUA', 8, 0, 10, 0, 'Prática'],
    ]),
    makeOffer('mural-fis111-el3', 'FIS111', 'EL3', [
      ['SEX', 8, 0, 10, 0, 'Prática'],
    ]),
    makeOffer('mural-iqg111-unica', 'IQG111', 'Turma Única', [
      ['TER', 13, 0, 15, 0, 'Teórica'],
      ['QUI', 13, 0, 15, 0, 'Teórica'],
    ]),

    // ==================== 2º Período ====================
    makeOffer('mural-mac128-unica', 'MAC128', 'Turma Única', [
      ['QUA', 8, 0, 10, 0, 'Teórica'],
      ['SEX', 8, 0, 10, 0, 'Teórica'],
    ]),
    makeOffer('mural-mae125-unica', 'MAE125', 'Turma Única', [
      ['TER', 10, 0, 12, 0, 'Teórica'],
      ['QUI', 10, 0, 12, 0, 'Teórica'],
    ]),
    makeOffer('mural-fit122-unica', 'FIT122', 'Turma Única', [
      ['QUA', 10, 0, 12, 0, 'Teórica'],
      ['SEX', 10, 0, 12, 0, 'Teórica'],
    ]),
    makeOffer('mural-fis121-el1-el2', 'FIS121', 'EL1/EL2', [
      ['QUA', 15, 0, 17, 0, 'Prática'],
    ]),
    makeOffer('mural-eel280-el1', 'EEL280', 'EL1', [
      ['SEG', 8, 0, 10, 0, 'Teórica'],
      ['QUI', 8, 0, 10, 0, 'Teórica'],
      ['SEG', 13, 0, 15, 0, 'Prática'],
    ]),
    makeOffer('mural-eel280-el2', 'EEL280', 'EL2', [
      ['SEG', 8, 0, 10, 0, 'Teórica'],
      ['QUI', 8, 0, 10, 0, 'Teórica'],
      ['SEG', 15, 0, 17, 0, 'Prática'],
    ]),
    makeOffer('mural-eel270-el1', 'EEL270', 'EL1', [
      ['SEG', 10, 0, 12, 0, 'Teórica'],
      ['TER', 8, 0, 10, 0, 'Teórica'],
      ['TER', 13, 0, 15, 0, 'Prática'],
    ]),
    makeOffer('mural-eel270-el2', 'EEL270', 'EL2', [
      ['SEG', 10, 0, 12, 0, 'Teórica'],
      ['TER', 8, 0, 10, 0, 'Teórica'],
      ['TER', 15, 0, 17, 0, 'Prática'],
    ]),
    makeOffer('mural-eeh210-poli2', 'EEH210', 'POLI 2', [
      ['QUI', 17, 0, 19, 0, 'Teórica'],
      ['SEX', 17, 0, 19, 0, 'Teórica'],
    ]),

    // ==================== 3º Período ====================
    makeOffer('mural-mac238-unica', 'MAC238', 'Turma Única', [
      ['TER', 15, 0, 17, 0, 'Teórica'],
      ['QUI', 15, 0, 17, 0, 'Teórica'],
    ]),
    makeOffer('mural-fim230-unica', 'FIM230', 'Turma Única', [
      ['QUA', 15, 0, 17, 0, 'Teórica'],
      ['SEX', 15, 0, 17, 0, 'Teórica'],
    ]),
    makeOffer('mural-fin231-el1-el2', 'FIN231', 'EL1/EL2', [
      ['SEX', 10, 0, 12, 0, 'Prática'],
    ]),
    makeOffer('mural-eel356-unica', 'EEL356', 'Turma Única', [
      ['TER', 13, 0, 15, 0, 'Teórica'],
      ['QUI', 13, 0, 15, 0, 'Teórica'],
    ]),
    makeOffer('mural-eel350-unica', 'EEL350', 'Turma Única', [
      ['QUA', 12, 0, 13, 0, 'Prática'],
      ['QUA', 13, 0, 15, 0, 'Teórica'],
      ['SEX', 13, 0, 15, 0, 'Teórica'],
    ]),
    makeOffer('mural-eeg105-unica', 'EEG105', 'Turma Única', [
      ['TER', 8, 0, 10, 0, 'Teórica'],
      ['QUI', 8, 0, 10, 0, 'Teórica'],
    ]),

    // ==================== 4º Período ====================
    makeOffer('mural-eel470-unica', 'EEL470', 'Turma Única', [
      ['TER', 15, 0, 17, 0, 'Teórica'],
      ['QUI', 15, 0, 17, 0, 'Teórica'],
      ['QUI', 17, 0, 18, 0, 'Prática'],
    ]),
    makeOffer('mural-eel420-unica', 'EEL420', 'Turma Única', [
      ['TER', 10, 0, 12, 0, 'Teórica'],
      ['TER', 12, 0, 13, 0, 'Prática'],
      ['QUI', 10, 0, 12, 0, 'Teórica'],
    ]),
    makeOffer('mural-eel315-el1', 'EEL315', 'EL1', [
      ['QUA', 10, 0, 12, 0, 'Teórica'],
      ['QUA', 13, 0, 15, 0, 'Prática'],
    ]),
    makeOffer('mural-eel315-el2', 'EEL315', 'EL2', [
      ['QUA', 10, 0, 12, 0, 'Teórica'],
      ['QUA', 15, 0, 17, 0, 'Prática'],
    ]),
    makeOffer('mural-fim240-unica', 'FIM240', 'Turma Única', [
      ['QUA', 8, 0, 10, 0, 'Teórica'],
      ['SEX', 8, 0, 10, 0, 'Teórica'],
    ]),
    makeOffer('mural-fin241-el1-el2', 'FIN241', 'EL1/EL2', [
      ['QUI', 13, 0, 15, 0, 'Prática'],
    ]),
    makeOffer('mural-eel480-el1', 'EEL480', 'EL1', [
      ['TER', 8, 0, 10, 0, 'Teórica'],
      ['QUI', 8, 0, 10, 0, 'Teórica'],
      ['SEX', 13, 0, 15, 0, 'Prática'],
    ]),
    makeOffer('mural-eel480-el2', 'EEL480', 'EL2', [
      ['TER', 8, 0, 10, 0, 'Teórica'],
      ['QUI', 8, 0, 10, 0, 'Teórica'],
      ['SEX', 15, 0, 17, 0, 'Prática'],
    ]),

    // ==================== 5º Período ====================
    makeOffer('mural-eel580-unica', 'EEL580', 'Turma Única', [
      ['TER', 13, 0, 15, 0, 'Teórica'],
      ['QUI', 12, 0, 13, 0, 'Prática'],
      ['QUI', 13, 0, 15, 0, 'Teórica'],
    ]),
    makeOffer('mural-eel525-unica', 'EEL525', 'Turma Única', [
      ['QUA', 12, 0, 13, 0, 'Prática'],
      ['QUA', 13, 0, 15, 0, 'Teórica'],
      ['SEX', 13, 0, 15, 0, 'Teórica'],
    ]),
    makeOffer('mural-eel410-el1', 'EEL410', 'EL1', [
      ['TER', 8, 0, 10, 0, 'Prática'],
      ['TER', 15, 0, 17, 0, 'Teórica'],
      ['QUI', 15, 0, 17, 0, 'Teórica'],
    ]),
    makeOffer('mural-eel410-el2', 'EEL410', 'EL2', [
      ['TER', 10, 0, 12, 0, 'Prática'],
      ['TER', 15, 0, 17, 0, 'Teórica'],
      ['QUI', 15, 0, 17, 0, 'Teórica'],
    ]),
    makeOffer('mural-eel555-unica', 'EEL555', 'Turma Única', [
      ['SEG', 15, 0, 17, 0, 'Teórica'],
      ['SEG', 17, 0, 18, 0, 'Prática'],
      ['SEX', 15, 0, 17, 0, 'Teórica'],
    ]),
    makeOffer('mural-eel535-unica', 'EEL535', 'Turma Única', [
      ['SEG', 13, 0, 15, 0, 'Teórica'],
      ['QUA', 15, 0, 17, 0, 'Teórica'],
      ['QUA', 17, 0, 18, 0, 'Prática'],
    ]),

    // ==================== 6º Período ====================
    makeOffer('mural-eel640-unica', 'EEL640', 'Turma Única', [
      ['SEG', 10, 0, 12, 0, 'Teórica'],
      ['SEG', 12, 0, 13, 0, 'Prática'],
      ['QUA', 8, 0, 10, 0, 'Teórica'],
    ]),
    makeOffer('mural-eel660-unica', 'EEL660', 'Turma Única', [
      ['TER', 10, 0, 12, 0, 'Teórica'],
      ['TER', 12, 0, 13, 0, 'Prática'],
      ['QUI', 10, 0, 12, 0, 'Teórica'],
    ]),
    makeOffer('mural-eel515-el1', 'EEL515', 'EL1', [
      ['TER', 8, 0, 10, 0, 'Teórica'],
      ['QUI', 8, 0, 10, 0, 'Teórica'],
      ['QUI', 13, 0, 15, 0, 'Prática'],
    ]),
    makeOffer('mural-eel515-el2', 'EEL515', 'EL2', [
      ['TER', 8, 0, 10, 0, 'Teórica'],
      ['QUI', 8, 0, 10, 0, 'Teórica'],
      ['QUI', 15, 0, 17, 0, 'Prática'],
    ]),
    makeOffer('mural-eel670-unica', 'EEL670', 'Turma Única', [
      ['SEG', 8, 0, 10, 0, 'Teórica'],
      ['SEX', 8, 0, 10, 0, 'Teórica'],
      ['SEX', 13, 0, 15, 0, 'Prática'],
    ]),
    makeOffer('mural-eel630-unica', 'EEL630', 'Turma Única', [
      ['QUA', 10, 0, 12, 0, 'Teórica'],
      ['SEX', 10, 0, 12, 0, 'Teórica'],
    ]),

    // ==================== 7º Período ====================
    makeOffer('mural-eel740-unica', 'EEL740', 'Turma Única', [
      ['SEG', 15, 0, 17, 0, 'Teórica'],
      ['QUA', 15, 0, 17, 0, 'Teórica'],
      ['QUA', 17, 0, 18, 0, 'Prática'],
    ]),
    makeOffer('mural-eel760-unica', 'EEL760', 'Turma Única', [
      ['SEG', 12, 0, 13, 0, 'Prática'],
      ['SEG', 13, 0, 15, 0, 'Teórica'],
      ['SEX', 15, 0, 17, 0, 'Teórica'],
    ]),
    makeOffer('mural-eel615-el1', 'EEL615', 'EL1', [
      ['TER', 13, 0, 15, 0, 'Teórica'],
      ['QUI', 8, 0, 10, 0, 'Prática'],
      ['QUI', 13, 0, 15, 0, 'Teórica'],
    ]),
    makeOffer('mural-eel615-el2', 'EEL615', 'EL2', [
      ['TER', 13, 0, 15, 0, 'Teórica'],
      ['QUI', 10, 0, 12, 0, 'Prática'],
      ['QUI', 13, 0, 15, 0, 'Teórica'],
    ]),
    makeOffer('mural-eel711-unica', 'EEL711', 'Turma Única', [
      ['QUA', 13, 0, 15, 0, 'Teórica'],
      ['SEX', 12, 0, 13, 0, 'Prática'],
      ['SEX', 13, 0, 15, 0, 'Teórica'],
    ]),
    makeOffer('mural-eelx00-unica', 'EELX00', 'Turma Única', [
      ['QUA', 10, 0, 12, 0, 'Prática'],
    ]),
    makeOffer('mural-eel770-unica', 'EEL770', 'Turma Única', [
      ['TER', 15, 0, 17, 0, 'Teórica'],
      ['TER', 17, 0, 18, 0, 'Prática'],
      ['QUI', 15, 0, 17, 0, 'Teórica'],
    ]),

    // ==================== 8º ao 10º Período (Obrigatórias) ====================
    makeOffer('mural-eee387-unica', 'EEE387', 'Turma Única', [
      ['SEG', 10, 0, 12, 0, 'Teórica'],
      ['QUA', 10, 0, 12, 0, 'Teórica'],
      ['QUA', 12, 0, 13, 0, 'Prática'],
    ]),
    makeOffer('mural-eel710-unica', 'EEL710', 'Turma Única', [
      ['TER', 10, 0, 12, 0, 'Teórica'],
      ['TER', 12, 0, 13, 0, 'Prática'],
      ['SEX', 10, 0, 12, 0, 'Teórica'],
    ]),
    makeOffer('mural-eei312-unica', 'EEI312', 'Turma Única', [
      ['SEG', 13, 0, 15, 0, 'Teórica'],
      ['QUA', 13, 0, 15, 0, 'Teórica'],
    ]),
    makeOffer('mural-eei321-unica', 'EEI321', 'Turma Única', [
      ['TER', 8, 0, 10, 0, 'Teórica'],
      ['QUI', 8, 0, 10, 0, 'Teórica'],
    ]),
  ];
}

export function createUfrjEngEletronicaScenarios(courses: Course[], startBlank = false): Scenario[] {
  if (startBlank) {
    return [
      {
        id: 'scenario-main',
        name: 'Plano Principal',
        semesters: [
          {
            id: 'sem-1',
            label: '2027.1 (1º Período)',
            termCode: '2027.1',
            periodNumber: 1,
            selectedCourses: [],
            blockedSlots: [],
          },
        ],
      },
    ];
  }

  const terms: { termCode: string; periodNumber: number }[] = [
    { termCode: '2027.1', periodNumber: 5 },
    { termCode: '2027.2', periodNumber: 6 },
    { termCode: '2028.1', periodNumber: 7 },
    { termCode: '2028.2', periodNumber: 8 },
    { termCode: '2029.1', periodNumber: 9 },
    { termCode: '2029.2', periodNumber: 10 },
  ];

  const defaultOfferFor2027_1: Record<string, string> = {
    EEL410: 'mural-eel410-el1',
    EEL525: 'mural-eel525-unica',
    EEL555: 'mural-eel555-unica',
    EEL535: 'mural-eel535-unica',
    EEL580: 'mural-eel580-unica',
  };

  const mainSemesters: PlannedSemester[] = terms.map((t) => ({
    id: `sem-main-${t.periodNumber}`,
    label: `${t.termCode} (${t.periodNumber}º Período)`,
    termCode: t.termCode,
    periodNumber: t.periodNumber,
    selectedCourses: courses
      .filter((c) => c.recommendedPeriod === t.periodNumber)
      .map((c) => ({
        courseCode: c.code,
        classOfferId: t.termCode === '2027.1' ? defaultOfferFor2027_1[c.code] ?? null : null,
      })),
    blockedSlots: [],
  }));

  const internshipSemesters: PlannedSemester[] = [
    {
      id: 'sem-est-5',
      label: '2027.1 (5º Período)',
      termCode: '2027.1',
      periodNumber: 5,
      selectedCourses: [
        { courseCode: 'EEL410', classOfferId: 'mural-eel410-el1' },
        { courseCode: 'EEL525', classOfferId: 'mural-eel525-unica' },
        { courseCode: 'EEL580', classOfferId: 'mural-eel580-unica' },
      ],
      blockedSlots: [
        { id: 'blk-est-seg', day: 'SEG', startMinutes: 8 * 60, endMinutes: 12 * 60, label: 'Estágio (Manhã)' },
        { id: 'blk-est-qua', day: 'QUA', startMinutes: 8 * 60, endMinutes: 12 * 60, label: 'Estágio (Manhã)' },
        { id: 'blk-est-sex', day: 'SEX', startMinutes: 8 * 60, endMinutes: 12 * 60, label: 'Estágio (Manhã)' },
      ],
    },
    {
      id: 'sem-est-6',
      label: '2027.2 (6º Período)',
      termCode: '2027.2',
      periodNumber: 6,
      selectedCourses: [
        { courseCode: 'EEL535', classOfferId: null },
        { courseCode: 'EEL555', classOfferId: null },
        { courseCode: 'EEL515', classOfferId: null },
        { courseCode: 'EEL670', classOfferId: null },
      ],
      blockedSlots: [],
    },
    {
      id: 'sem-est-7',
      label: '2028.1 (7º Período)',
      termCode: '2028.1',
      periodNumber: 7,
      selectedCourses: [
        { courseCode: 'EEL660', classOfferId: null },
        { courseCode: 'EEL630', classOfferId: null },
        { courseCode: 'EEL640', classOfferId: null },
        { courseCode: 'EEL615', classOfferId: null },
      ],
      blockedSlots: [],
    },
    {
      id: 'sem-est-8',
      label: '2028.2 (8º Período)',
      termCode: '2028.2',
      periodNumber: 8,
      selectedCourses: [
        { courseCode: 'EELX00', classOfferId: null },
        { courseCode: 'EEL760', classOfferId: null },
        { courseCode: 'EEL740', classOfferId: null },
        { courseCode: 'EEL711', classOfferId: null },
        { courseCode: 'EEL770', classOfferId: null },
      ],
      blockedSlots: [],
    },
    {
      id: 'sem-est-9',
      label: '2029.1 (9º Período)',
      termCode: '2029.1',
      periodNumber: 9,
      selectedCourses: [
        { courseCode: 'EEL710', classOfferId: null },
        { courseCode: 'EEE387', classOfferId: null },
        { courseCode: 'OPT-COND-8', classOfferId: null },
        { courseCode: 'OPT-RG1-8', classOfferId: null },
      ],
      blockedSlots: [],
    },
    {
      id: 'sem-est-10',
      label: '2029.2 (10º Período)',
      termCode: '2029.2',
      periodNumber: 10,
      selectedCourses: [
        { courseCode: 'EEI312', classOfferId: null },
        { courseCode: 'OPT-RG1-9', classOfferId: null },
        { courseCode: 'OPT-COND-9', classOfferId: null },
        { courseCode: 'OPT-LIV-9', classOfferId: null },
      ],
      blockedSlots: [],
    },
    {
      id: 'sem-est-11',
      label: '2030.1 (11º Período)',
      termCode: '2030.1',
      periodNumber: 11,
      selectedCourses: [
        { courseCode: 'EEWX00', classOfferId: null },
        { courseCode: 'EEWU00', classOfferId: null },
        { courseCode: 'EEI321', classOfferId: null },
        { courseCode: 'OPT-COND-10', classOfferId: null },
        { courseCode: 'OPT-LIV-10', classOfferId: null },
      ],
      blockedSlots: [],
    },
  ];

  return [
    {
      id: 'scenario-main',
      name: 'Plano Principal',
      semesters: mainSemesters,
    },
    {
      id: 'scenario-internship',
      name: 'Plano com Estágio',
      semesters: internshipSemesters,
    },
  ];
}

export function createUfrjEngEletronicaState(startBlank = false): AppState {
  const courses = createUfrjEngEletronicaCourses(startBlank);
  const classOffers = createUfrjEngEletronicaClassOffers();
  const scenarios = createUfrjEngEletronicaScenarios(courses, startBlank);

  return {
    version: 1,
    catalogId: UFRJ_ENG_ELETRONICA_ID,
    offersSeedVersion: CURRENT_OFFERS_SEED_VERSION,
    courses,
    classOffers,
    scenarios,
    activeScenarioId: scenarios[0].id,
    settings: {
      currentPeriod: startBlank ? 1 : 4,
      currentSemesterLabel: '2026.2',
      maxCreditsWarning: 26,
      maxCreditsLimit: 32,
      theme: 'dark',
      showSaturday: false,
    },
  };
}

export function getUfrjEngEletronicaCatalog(): CourseCatalog {
  return {
    id: UFRJ_ENG_ELETRONICA_ID,
    name: 'Engenharia Eletrônica e de Computação',
    shortName: 'Eng. Eletrônica (UFRJ)',
    institution: 'UFRJ',
    totalPeriods: 10,
    description: 'Matriz curricular completa de 10 períodos com 53 turmas do mural.',
    isBuiltIn: true,
    courses: createUfrjEngEletronicaCourses(false),
    classOffers: createUfrjEngEletronicaClassOffers(),
    defaultSettings: {
      currentPeriod: 4,
      currentSemesterLabel: '2026.2',
      maxCreditsWarning: 26,
      maxCreditsLimit: 32,
    },
  };
}
