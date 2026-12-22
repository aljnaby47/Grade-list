import {
  AcademicYear,
  ExamDirection,
  ExamNumberingStyle,
  ExamPaper,
  ExamQuestionBlock,
  ExamQuestionExtraKind,
} from '../types';

export const DEFAULT_QUESTION_EXTRAS_ORDER: ExamQuestionExtraKind[] = [
  'passage',
  'intro',
  'wordBox',
  'table',
  'blankSpace',
];

export function getQuestionExtrasOrder(
  q: Pick<ExamQuestionBlock, 'extrasOrder'>
): ExamQuestionExtraKind[] {
  const seen = new Set<ExamQuestionExtraKind>();
  const result: ExamQuestionExtraKind[] = [];
  if (Array.isArray(q.extrasOrder)) {
    for (const k of q.extrasOrder) {
      if (
        (k === 'passage' ||
          k === 'wordBox' ||
          k === 'intro' ||
          k === 'table' ||
          k === 'blankSpace') &&
        !seen.has(k)
      ) {
        seen.add(k);
        result.push(k);
      }
    }
  }
  for (const k of DEFAULT_QUESTION_EXTRAS_ORDER) {
    if (!seen.has(k)) {
      result.push(k);
    }
  }
  return result;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

const EASTERN_ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function toEasternArabicDigits(num: number): string {
  return String(num).replace(/\d/g, (d) => EASTERN_ARABIC_DIGITS[Number(d)]);
}

/**
 * Strips any existing leading numbering prefix (e.g. "1. ", "١- ", "2) ", "A/ ", "أ- ")
 * so items can be stored cleanly and formatted by numberingStyle without double prefixes.
 */
export function stripItemPrefix(text: string): string {
  return text.replace(
    /^(?:[\d\u0660-\u0669]+[.)\-/][ \t]?|[A-Za-z][.)\-/][ \t]?|[أابجدهـوزحطي][.)\-/][ \t]?)/,
    ''
  );
}

export function formatItemPrefix(index: number, style: ExamNumberingStyle = '1.'): string {
  if (style === 'none') return '';
  if (style === 'ar_num') {
    return `${toEasternArabicDigits(index + 1)}- `;
  }
  if (style === 'A/') {
    const letter = String.fromCharCode(65 + (index % 26));
    return `${letter}/ `;
  }
  if (style === 'ar_alpha') {
    const letters = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي'];
    return `${letters[index % letters.length]}- `;
  }
  return `${index + 1}. `;
}

export function createDefaultEnglishExamPaper(currentYear?: AcademicYear): ExamPaper {
  const now = new Date().toISOString();
  const yearText = currentYear?.yearName
    ? currentYear.yearName.replace(/\s*-\s*/g, '/')
    : '2024/2025';

  return {
    id: 'exam_template_english_default',
    title: 'نموذج أسئلة اللغة الإنكليزية (النهائي)',
    subjectType: 'english',
    direction: 'ltr',
    typography: {
      fontSize: 13.5,
      lineHeight: 1.42,
    },
    header: {
      leftTop: 'Forth Preparatory',
      leftBottom: 'First attempt',
      centerTop: 'Final English Examination',
      centerBottom: yearText,
      rightTop: 'Al-Dhaigham Preparatory School',
      rightBottom: 'Time : 2.5 hours',
    },
    questions: [
      {
        id: 'q_unseen_passage',
        sectionTitle: 'Unseen Passage',
        sectionTitleStyle: 'italic_bold',
        questionTitle: 'Q1 / Read the following passage carefully and answer (Five) of the questions below:',
        markText: '(10M)',
        passageText:
          'Most of Earth is covered by water, and it is essential for all life. We find water in oceans, rivers, and lakes. The water cycle keeps water moving—when the sun heats water, it rises as vapor, forms clouds, then falls back as rain or snow. People, animals, and plants all need water to survive. Without food, you can live for weeks, but without water, you can only last a few days. That’s why we must use water carefully to make sure there’s enough for everyone in the future.',
        passageInstruction: 'Now answer (5 only) of the following questions:',
        items: [
          'Most of Earth is covered by land. ( **True** / **False** )',
          'Where can we find water on Earth?',
          'Plants and animals do not need water to grow. ( **True** / **False** )',
          'What is the name of the process that keeps water moving?',
          'How long can a person live without water?',
          'Give the passage a suitable title.',
        ],
        itemsColumns: 1,
        numberingStyle: '1.',
        hasDividerAfter: true,
        pageBreakBefore: false,
      },
      {
        id: 'q_textbook_passages',
        sectionTitle: 'Textbook Passages',
        sectionTitleStyle: 'italic_bold',
        questionTitle: 'Q2 / Answer (5 only ) of the questions below using information from your textbook.',
        markText: '(10 M)',
        items: [
          'What is the name of the **winged bull**?',
          'The museum got its first collection in 1922. ( **True** / **false** )',
          'How many people speak English in Canada ?',
          'All the World Cups have had the participation of Brazil. ( **True** / **False** )',
          'The “ F “ in UNICEF stands for food ( **True** / **False** )',
          'Why was Sandra cold the night she camped there ?',
        ],
        itemsColumns: 1,
        numberingStyle: '1.',
        hasDividerAfter: true,
        pageBreakBefore: false,
      },
      {
        id: 'q_grammar_a',
        sectionTitle: 'Grammar and Functions',
        sectionTitleStyle: 'italic_bold',
        questionTitle: 'Q3 / A / Do as required (5 only)',
        markText: '(10 M)',
        items: [
          'Jack is good , Tom is good . (**Use : both ………and** )',
          'Canada (**have** ) ___________ many large cities . (**correct the verb** )',
          'Ahmed (**work** ) in school last year . (**use: past simple** )',
          'Indian ocean is a good place for scuba diving . ( **Add “ the “ where it necessary** )',
          'Me / lend / you / calculator / your / could / ? ( **put the words in the correct order** )',
          'Our team ( **play** ) football in London at 9:00 . (**use : Future continuous** )',
        ],
        itemsColumns: 1,
        numberingStyle: '1.',
        hasDividerAfter: false,
        pageBreakBefore: false,
      },
      {
        id: 'q_grammar_b',
        sectionTitle: '',
        sectionTitleStyle: 'italic_bold',
        questionTitle: 'Q3 / B / Choose the suitable choice (5 only)',
        markText: '(5 M)',
        items: [
          'There are ( **both** / **too many** ) calories in sweets , soft drinks and cakes .',
          'Students who finished school can get a job ( **or** / **so** ) go to college.',
          '( **too much** / **both** ) fruit and vegetables have a lot of vitamins .',
          'Last month, I visited my aunt in ( **a** / **the** ) United Kingdom.',
          'Last month , I ( **saw** / **see** ) him in the park.',
          'the children were very ( **tiring** / **tired** ) when they got back from the beach .',
        ],
        itemsColumns: 1,
        numberingStyle: '1.',
        hasDividerAfter: true,
        pageBreakBefore: false,
      },
      {
        id: 'q_vocab_a',
        sectionTitle: 'Vocabulary',
        sectionTitleStyle: 'italic_bold',
        questionTitle: 'Q4 /A/ Choose words from the box below that suit the following definition:',
        markText: '(10M)',
        wordBoxItems: ['16', 'Dangerous', 'Fearless', 'impossible', 'all', 'study'],
        items: [
          "They've eaten_____________ the cakes. I didn't have any.",
          'The knock-out stage has _________ countries taking part.',
          'It is ___________________to go swimming alone around here.',
          'Mahmoud is_____________ He is not afraid of anything.',
          'This puzzle is_______________ to finish.',
        ],
        itemsColumns: 1,
        numberingStyle: '1.',
        hasDividerAfter: false,
        pageBreakBefore: false,
      },
      {
        id: 'q_vocab_b',
        sectionTitle: '',
        sectionTitleStyle: 'italic_bold',
        questionTitle: 'Q4/ B /fill the blanked with the messing words.',
        markText: '(5 M )',
        items: [
          'Find , Found – get, _____________',
          'watch . watched – knock, ______',
          'Dead , a live , pure , ______',
          'Quickly x Slowly , Full , ______',
          'Slow , Slowing – Help , ___________',
        ],
        itemsColumns: 2,
        numberingStyle: '1.',
        hasDividerAfter: true,
        pageBreakBefore: false,
      },
      {
        id: 'q_literature',
        sectionTitle: 'Literature Focus',
        sectionTitleStyle: 'bold',
        questionTitle: 'Q5/Answer or complete the following questions about the stories: (5 only)',
        markText: '(10 M)',
        items: [
          'What does Fogg think is impossible?',
          'is the Daily Telegraph 100% certain about its calculations?',
          'smart = _________',
          'Why must they not speak of the map?',
          'died = ____________',
          'the squire can be trusted. ( **True** / **False** )',
        ],
        itemsColumns: 1,
        numberingStyle: '1.',
        hasDividerAfter: true,
        pageBreakBefore: false,
      },
      {
        id: 'q_writing',
        sectionTitle: 'Writing',
        sectionTitleStyle: 'bold',
        questionTitle: 'Q6 / Choose A or B',
        markText: '(10 M)',
        items: [
          "write a paragraph about Possible events in your family's life in the future",
          'write a short story text about something happened at school .',
        ],
        itemsColumns: 1,
        numberingStyle: 'A/',
        hasDividerAfter: false,
        pageBreakBefore: false,
      },
    ],
    footer: {
      teachersHeading: 'Teachers of English :',
      teacherNames: ['Ali Razzaq'],
      closingPhrase: 'Good Luck',
    },
    updatedAt: now,
  };
}

export function createBlankExamPaper(
  direction: ExamDirection,
  currentYear?: AcademicYear
): ExamPaper {
  const now = new Date().toISOString();
  const yearText = currentYear?.yearName
    ? currentYear.yearName.replace(/\s*-\s*/g, '/')
    : '2025/2026';

  if (direction === 'ltr') {
    return {
      id: makeId('exam'),
      title: `New English Exam (${yearText})`,
      subjectType: 'english',
      direction: 'ltr',
      typography: {
        fontSize: 13.5,
        lineHeight: 1.42,
      },
      header: {
        leftTop: 'Second Intermediate',
        leftBottom: 'First attempt',
        centerTop: 'Final English Examination',
        centerBottom: yearText,
        rightTop: currentYear?.schoolName || 'Al-Dhaigham School',
        rightBottom: 'Time : 2 hours',
      },
      questions: [],
      footer: {
        teachersHeading: 'Teachers of English :',
        teacherNames: [currentYear?.teacherName || 'Teacher Name'],
        closingPhrase: 'Good Luck',
      },
      updatedAt: now,
    };
  }

  return {
    id: makeId('exam'),
    title: `أسئلة امتحان جديدة (${yearText})`,
    subjectType: 'general',
    direction: 'rtl',
    typography: {
      fontSize: 13.5,
      lineHeight: 1.5,
    },
    header: {
      leftTop: 'الصف الثاني المتوسط',
      leftBottom: 'الدور الأول',
      centerTop: currentYear?.subjectName
        ? `أسئلة امتحان مادة ${currentYear.subjectName}`
        : 'أسئلة الامتحان النهائي',
      centerBottom: yearText,
      rightTop: currentYear?.schoolName || 'إدارة المدرسة',
      rightBottom: 'الوقت : ساعتان',
    },
    questions: [
      {
        id: makeId('q'),
        sectionTitle: '',
        sectionTitleStyle: 'bold',
        questionTitle: 'س1 / أجب عما يأتي :',
        markText: '(10 درجات)',
        items: ['اكتب الفقرة الأولى هنا...', 'اكتب الفقرة الثانية هنا...'],
        itemsColumns: 1,
        numberingStyle: '1.',
        hasDividerAfter: true,
        pageBreakBefore: false,
      },
      {
        id: makeId('q'),
        sectionTitle: '',
        sectionTitleStyle: 'bold',
        questionTitle: 'س2 / اختر الإجابة الصحيحة مما بين الأقواس :',
        markText: '(10 درجات)',
        items: ['الفقرة الأولى...', 'الفقرة الثانية...'],
        itemsColumns: 1,
        numberingStyle: '1.',
        hasDividerAfter: false,
        pageBreakBefore: false,
      },
    ],
    footer: {
      teachersHeading: 'مدرسو المادة :',
      teacherNames: [currentYear?.teacherName || 'اسم المدرس'],
      closingPhrase: 'مع تمنياتي لكم بالنجاح والموفقية',
    },
    updatedAt: now,
  };
}

export function createNewQuestionBlock(
  _nextIndex: number,
  direction: ExamDirection
): ExamQuestionBlock {
  return {
    id: makeId('q'),
    sectionTitleStyle: direction === 'ltr' ? 'italic_bold' : 'bold',
    questionTitle: '',
    markText: '',
    items: [],
    itemsColumns: 1,
    numberingStyle: '1.',
    hasDividerAfter: true,
    pageBreakBefore: false,
  };
}

export function createStandaloneImageQuestionBlock(
  image: import('../types').ExamQuestionImage,
  hasDividerAfter = false
): ExamQuestionBlock {
  return {
    id: makeId('q'),
    sectionTitle: '',
    sectionTitleStyle: 'bold',
    questionTitle: '',
    markText: '',
    images: [{ ...image, placement: 'after_title' }],
    isImageOnly: true,
    items: [],
    itemsColumns: 1,
    numberingStyle: 'none',
    hasDividerAfter,
    pageBreakBefore: false,
  };
}

export function sanitizeExamPapers(papers: ExamPaper[]): ExamPaper[] {
  return papers.map((paper) => {
    let nextPaper = paper;

    // Remove legacy footer name if present
    const names = paper.footer?.teacherNames || [];
    const hasLegacyName = names.some(
      (n) => n.trim().toLowerCase() === 'ayoob al-hadrawi'
    );
    if (hasLegacyName) {
      const filtered = names.filter(
        (n) => n.trim().toLowerCase() !== 'ayoob al-hadrawi'
      );
      nextPaper = {
        ...nextPaper,
        footer: {
          ...nextPaper.footer,
          teacherNames: filtered,
        },
      };
    }

    // Migrate any legacy inline question images to Word-style free-floating images
    const hasLegacyQuestionImages = nextPaper.questions.some(
      (q) => q.images && q.images.length > 0
    );
    if (hasLegacyQuestionImages) {
      const migratedFloating = [...(nextPaper.floatingImages || [])];
      let offsetY = 200;
      const cleanedQuestions = nextPaper.questions
        .map((q) => {
          if (q.images && q.images.length > 0) {
            for (const im of q.images) {
              const w = Math.max(80, Math.round((721 * (im.widthPercent || 45)) / 100));
              migratedFloating.push({
                id: im.id,
                dataUrl: im.dataUrl,
                naturalWidth: im.naturalWidth,
                naturalHeight: im.naturalHeight,
                pageIndex: 0,
                x: Math.round((793 - w) / 2),
                y: offsetY,
                width: w,
                caption: im.caption || '',
                hasBorder: Boolean(im.hasBorder),
              });
              offsetY += 60;
            }
          }
          const { images: _dropped, ...rest } = q;
          return rest;
        })
        .filter((q) => !q.isImageOnly || q.questionTitle.trim() !== '' || q.items.length > 0);

      nextPaper = {
        ...nextPaper,
        questions:
          cleanedQuestions.length > 0 ? cleanedQuestions : nextPaper.questions,
        floatingImages: migratedFloating,
      };
    }

    // Normalize legacy closed extra fields stored as empty strings without extrasOrder membership
    const hasLegacyEmptyExtras = nextPaper.questions.some(
      (q) =>
        (q.passageText === '' && !(q.extrasOrder || []).includes('passage')) ||
        (q.passageInstruction === '' && !(q.extrasOrder || []).includes('intro'))
    );
    if (hasLegacyEmptyExtras) {
      nextPaper = {
        ...nextPaper,
        questions: nextPaper.questions.map((q) => {
          const nextQ = { ...q };
          if (nextQ.passageText === '' && !(nextQ.extrasOrder || []).includes('passage')) {
            delete nextQ.passageText;
          }
          if (
            nextQ.passageInstruction === '' &&
            !(nextQ.extrasOrder || []).includes('intro')
          ) {
            delete nextQ.passageInstruction;
          }
          return nextQ;
        }),
      };
    }

    return nextPaper;
  });
}
