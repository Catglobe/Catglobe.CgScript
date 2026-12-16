export const typeKeywords = ['number', 'array', 'bool', 'string', 'object', 'question'];

export function registerLanguage(monaco) {
  const id = 'cgscript';
  const brackets = [['{', '}'], ['[', ']'], ['(', ')']];
  monaco.languages.register({ id, extensions: ['.cgs'], aliases: ['CgScript'] });
  monaco.languages.setLanguageConfiguration(id, {
    comments: { lineComment: '//', blockComment: ['/*', '*/'] },
    brackets,
    autoClosingPairs: [
      ...brackets.map(([open, close]) => ({ open, close })),
      { open: '"', close: '"', notIn: ['string', 'comment'] },
      { open: "'", close: "'", notIn: ['string', 'comment'] }
    ],
    surroundingPairs: [...brackets, ['"', '"'], ["'", "'"]]
      .map(([open, close]) => ({ open, close })),
    indentationRules: {
      increaseIndentPattern: /\{[^}"']*$/,
      decreaseIndentPattern: /^\s*\}/
    }
  });
  monaco.languages.setMonarchTokensProvider(id, {
    keywords: [...typeKeywords, ...'function if else while for break continue return switch case default try catch throw true false empty where new'.split(' ')],
    tokenizer: {
      root: [
        [/\/\/\/.*$/, 'comment.doc'],
        [/\/\/.*$/, 'comment'],
        [/\/\*/, 'comment', '@comment'],
        [/#(?:if\b|endif\b)/i, 'keyword'],
        [/#\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2}:\d{2})?#/, 'number.date'],
        [/"(?:[^"\\]|\\.)*"?/, 'string'],
        [/'(?:[^'\\]|\\.)*'?/, 'string'],
        [/\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/, 'number'],
        [/[a-zA-Z_][\w]*/, { cases: { '@keywords': 'keyword', '@default': 'identifier' } }],
        [/[{}()[\]]/, '@brackets'],
        [/[;,.:?]/, 'delimiter'],
        [/[=<>!&|+*/%^\-]+/, 'operator']
      ],
      comment: [
        [/[^*]+/, 'comment'],
        [/\*\//, 'comment', '@pop'],
        [/\*/, 'comment']
      ]
    }
  });
}

export const qslKeywords = (
  'QUESTIONNAIRE QUESTION GROUP END PAGE SINGLE MULTI NUMBER OPEN YESNO MATRIX SCALE SCALEGRID DATE TIME DATETIME ' +
  'RANKNO RANKTEXT RANKNUMBER NETNUMBER BRANCH GOTO IF ELSE CALL RETURN REPLACE WITH INCLUDE AND OR NOT'
).split(' ');

export function registerQslLanguage(monaco) {
  const id = 'qsl';
  const brackets = [['[', ']'], ['(', ')']];
  monaco.languages.register({ id, extensions: ['.qsl'], aliases: ['QSL'] });
  monaco.languages.setLanguageConfiguration(id, {
    comments: { lineComment: '//', blockComment: ['/*', '*/'] },
    brackets,
    autoClosingPairs: [
      ...brackets.map(([open, close]) => ({ open, close })),
      { open: '"', close: '"', notIn: ['string', 'comment'] }
    ]
  });
  monaco.languages.setMonarchTokensProvider(id, {
    ignoreCase: true,
    keywords: qslKeywords,
    tokenizer: {
      root: [
        [/\/\/.*$/, 'comment'],
        [/\/\*/, 'comment', '@comment'],
        [/"/, 'string', '@string'],
        [/\b\d+(?:\.\d+)?/, 'number'],
        [/[a-zA-Z_][\w]*/, { cases: { '@keywords': 'keyword', 'true|false': 'constant', '@default': 'identifier' } }],
        [/[\[\]()]/, '@brackets'],
        [/[<>=!:]+/, 'operator']
      ],
      string: [
        [/[^"\\]+/, 'string'],
        [/\\./, 'string.escape'],
        [/"/, 'string', '@pop']
      ],
      comment: [
        [/[^*]+/, 'comment'],
        [/\*\//, 'comment', '@pop'],
        [/\*/, 'comment']
      ]
    }
  });
}
