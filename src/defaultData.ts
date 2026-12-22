import { AcademicYear, GradebookStructure } from './types';

export const DEFAULT_GRADEBOOK_STRUCTURE: GradebookStructure = {
  term1: {
    id: 'term1',
    name: 'الفصل الأول',
    months: [
      {
        id: 't1_m1',
        name: 'الشهر الأول',
        items: [
          { id: 't1_m1_reading', name: 'Reading', maxScore: 10 },
          { id: 't1_m1_writing', name: 'Writing', maxScore: 10 },
          { id: 't1_m1_listening', name: 'Listening', maxScore: 10 },
          {
            id: 't1_m1_total_sub',
            name: 'Total',
            maxScore: 30,
            isTotal: true,
            formulaSourceIds: ['t1_m1_reading', 't1_m1_writing', 't1_m1_listening'],
          },
          { id: 't1_m1_monthly_exam', name: 'Monthly Exam', maxScore: 70 },
          {
            id: 't1_m1_total100',
            name: 'Total',
            maxScore: 100,
            isTotal: true,
            formulaSourceIds: ['t1_m1_total_sub', 't1_m1_monthly_exam'],
          },
        ],
        headerGroups: [
          {
            id: 't1_m1_hg_oral',
            name: 'الشفهي',
            itemIds: ['t1_m1_reading', 't1_m1_writing', 't1_m1_listening', 't1_m1_total_sub'],
          },
          {
            id: 't1_m1_hg_written',
            name: 'التحريري',
            itemIds: ['t1_m1_monthly_exam', 't1_m1_total100'],
          },
        ],
      },
      {
        id: 't1_m2',
        name: 'الشهر الثاني',
        items: [
          { id: 't1_m2_reading', name: 'Reading', maxScore: 10 },
          { id: 't1_m2_writing', name: 'Writing', maxScore: 10 },
          { id: 't1_m2_listening', name: 'Listening', maxScore: 10 },
          {
            id: 't1_m2_total_sub',
            name: 'Total',
            maxScore: 30,
            isTotal: true,
            formulaSourceIds: ['t1_m2_reading', 't1_m2_writing', 't1_m2_listening'],
          },
          { id: 't1_m2_monthly_exam', name: 'Monthly Exam', maxScore: 70 },
          {
            id: 't1_m2_total100',
            name: 'Total',
            maxScore: 100,
            isTotal: true,
            formulaSourceIds: ['t1_m2_total_sub', 't1_m2_monthly_exam'],
          },
        ],
        headerGroups: [
          {
            id: 't1_m2_hg_oral',
            name: 'الشفهي',
            itemIds: ['t1_m2_reading', 't1_m2_writing', 't1_m2_listening', 't1_m2_total_sub'],
          },
          {
            id: 't1_m2_hg_written',
            name: 'التحريري',
            itemIds: ['t1_m2_monthly_exam', 't1_m2_total100'],
          },
        ],
      },
    ],
    averageFormula: {
      sourceItemIds: ['t1_m1_total100', 't1_m2_total100'],
      divisor: 2,
    },
  },
  midyear: {
    id: 'midyear_exam',
    name: 'نصف السنة',
    maxScore: 100,
  },
  term2: {
    id: 'term2',
    name: 'الفصل الثاني',
    months: [
      {
        id: 't2_m1',
        name: 'الشهر الأول',
        items: [
          { id: 't2_m1_reading', name: 'Reading', maxScore: 10 },
          { id: 't2_m1_writing', name: 'Writing', maxScore: 10 },
          { id: 't2_m1_listening', name: 'Listening', maxScore: 10 },
          {
            id: 't2_m1_total_sub',
            name: 'Total',
            maxScore: 30,
            isTotal: true,
            formulaSourceIds: ['t2_m1_reading', 't2_m1_writing', 't2_m1_listening'],
          },
          { id: 't2_m1_monthly_exam', name: 'Monthly Exam', maxScore: 70 },
          {
            id: 't2_m1_total100',
            name: 'Total',
            maxScore: 100,
            isTotal: true,
            formulaSourceIds: ['t2_m1_total_sub', 't2_m1_monthly_exam'],
          },
        ],
        headerGroups: [
          {
            id: 't2_m1_hg_oral',
            name: 'الشفهي',
            itemIds: ['t2_m1_reading', 't2_m1_writing', 't2_m1_listening', 't2_m1_total_sub'],
          },
          {
            id: 't2_m1_hg_written',
            name: 'التحريري',
            itemIds: ['t2_m1_monthly_exam', 't2_m1_total100'],
          },
        ],
      },
      {
        id: 't2_m2',
        name: 'الشهر الثاني',
        items: [
          { id: 't2_m2_reading', name: 'Reading', maxScore: 10 },
          { id: 't2_m2_writing', name: 'Writing', maxScore: 10 },
          { id: 't2_m2_listening', name: 'Listening', maxScore: 10 },
          {
            id: 't2_m2_total_sub',
            name: 'Total',
            maxScore: 30,
            isTotal: true,
            formulaSourceIds: ['t2_m2_reading', 't2_m2_writing', 't2_m2_listening'],
          },
          { id: 't2_m2_monthly_exam', name: 'Monthly Exam', maxScore: 70 },
          {
            id: 't2_m2_total100',
            name: 'Total',
            maxScore: 100,
            isTotal: true,
            formulaSourceIds: ['t2_m2_total_sub', 't2_m2_monthly_exam'],
          },
        ],
        headerGroups: [
          {
            id: 't2_m2_hg_oral',
            name: 'الشفهي',
            itemIds: ['t2_m2_reading', 't2_m2_writing', 't2_m2_listening', 't2_m2_total_sub'],
          },
          {
            id: 't2_m2_hg_written',
            name: 'التحريري',
            itemIds: ['t2_m2_monthly_exam', 't2_m2_total100'],
          },
        ],
      },
    ],
    averageFormula: {
      sourceItemIds: ['t2_m1_total100', 't2_m2_total100'],
      divisor: 2,
    },
  },
  annualAverage: {
    sourceItemIds: ['term1_avg', 'midyear_exam', 'term2_avg'],
    divisor: 3,
  },
};

export const INITIAL_ACADEMIC_YEARS: AcademicYear[] = [];

export const INITIAL_SAMPLE_GRADES: Record<string, Record<string, number | null>> = {};
