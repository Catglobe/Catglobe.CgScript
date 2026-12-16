import * as monaco from 'monaco-editor/esm/vs/editor/edcore.main.js';
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/css/css.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/html/html.contribution.js';
import 'monaco-editor/esm/vs/language/typescript/monaco.contribution.js';
import 'monaco-editor/esm/vs/language/css/monaco.contribution.js';
import 'monaco-editor/esm/vs/language/html/monaco.contribution.js';
import './host.css';
import { javascriptDefaults } from 'monaco-editor/esm/vs/language/typescript/monaco.contribution.js';
import { scriptDeclarationsSuffix } from './script-declarations.js';
import { translate } from './localization.js';
import { registerLanguage, registerQslLanguage } from './language.js';
import { connect } from './rpc.js';
import { documents, enableSemanticTokens, publishDiagnostics, registerProviders } from './providers.js';

const mounted = new WeakMap();
let documentId = 0;

const languageWorkers = new Map([
  ['javascript', './typescript-worker.js'],
  ['typescript', './typescript-worker.js'],
  ['css', './css-worker.js'],
  ['scss', './css-worker.js'],
  ['less', './css-worker.js'],
  ['html', './html-worker.js'],
  ['handlebars', './html-worker.js'],
  ['razor', './html-worker.js']
]);
const loadLanguageMode = {
  javascript: () => import('monaco-editor/esm/vs/language/typescript/tsMode.js'),
  css: () => import('monaco-editor/esm/vs/language/css/cssMode.js'),
  html: () => import('monaco-editor/esm/vs/language/html/htmlMode.js')
};
const editorLabels = {
  cgscript: 'CgScript editor',
  qsl: 'QSL editor',
  javascript: 'JavaScript editor',
  css: 'CSS editor',
  html: 'HTML editor'
};
const previousEnvironment = globalThis.MonacoEnvironment;
globalThis.MonacoEnvironment = {
  ...previousEnvironment,
  getWorker(moduleId, label) {
    const worker = languageWorkers.get(label);
    if (worker) return new Worker(new URL(worker, import.meta.url), { name: label });
    if (label !== 'editorWorkerService' && previousEnvironment?.getWorker) {
      return previousEnvironment.getWorker(moduleId, label);
    }
    return new Worker(new URL('./monaco-worker.js', import.meta.url), { name: 'monaco-editor' });
  }
};

registerLanguage(monaco);
registerQslLanguage(monaco);
registerProviders('cgscript');
registerProviders('qsl');

const cgscriptThemes = {
  vs: { name: "cgscript-light", classColor: "006F73", functionColor: "7A3296" },
  "vs-dark": { name: "cgscript-dark", classColor: "4EC9B0", functionColor: "D2A8FF" },
  "hc-black": { name: "cgscript-high-contrast-dark", classColor: "6FFFE1", functionColor: "E5B5FF" },
  "hc-light": { name: "cgscript-high-contrast-light", classColor: "005A5E", functionColor: "64217C" }
};
const resolveTheme = (theme = "vs") => cgscriptThemes[theme]?.name ?? theme;
for (const [base, { name, classColor, functionColor }] of Object.entries(cgscriptThemes)) {
  monaco.editor.defineTheme(name, {
    base,
    inherit: true,
    rules: [
      { token: "class.defaultLibrary", foreground: classColor },
      { token: "function.defaultLibrary", foreground: functionColor }
    ],
    colors: {}
  });
}

export function create(element, {
  value = '',
  language = 'cgscript',
  uri = `file:///${language}/editor-${++documentId}.${({ cgscript: 'cgs', javascript: 'js' })[language] ?? language}`,
  lspUrl,
  editorOptions,
  javascriptDeclarations,
  onChange,
  onStatus,
  onDiagnostics,
  onError
} = {}) {
  const container = typeof element === 'string' ? document.querySelector(element) : element;
  if (!(container instanceof HTMLElement)) throw new TypeError('An editor container is required.');
  if (mounted.has(container)) throw new Error('This element already contains a CgScript editor.');

  const model = monaco.editor.createModel(value, language, monaco.Uri.parse(uri));
  let editor;
  try {
    editor = monaco.editor.create(container, {
      automaticLayout: true,
      ariaLabel: translate(editorLabels[language] ?? 'Code editor'),
      minimap: { enabled: false },
      tabSize: 3,
      'semanticHighlighting.enabled': true,
      ...editorOptions,
      theme: resolveTheme(editorOptions?.theme),
      model
    });
  } catch (error) {
    model.dispose();
    throw error;
  }

  const textDocument = { uri: model.uri.toString() };
  const session = { onError };
  documents.set(model, session);
  let disposed = false;
  let retryTimer;
  let retryDelay = 1000;
  let questionVariables;

  function sendQuestionVariables() {
    if (language === 'cgscript' && session.capabilities && questionVariables !== undefined) {
      session.rpc.notify('workspace/didChangeConfiguration', {
        settings: { cgscript: { questionVariables } }
      });
    }
  }

  function updateDiagnostics(diagnostics) {
    publishDiagnostics(model, diagnostics);
    onDiagnostics?.(diagnostics);
  }

  function reconnect() {
    if (disposed || retryTimer !== undefined) return;
    session.capabilities = undefined;
    updateDiagnostics([]);
    onStatus?.('disconnected');
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      void start();
    }, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 30000);
  }

  const subscription = model.onDidChangeContent(() => {
    const text = model.getValue();
    if (session.capabilities) {
      session.rpc.notify('textDocument/didChange', {
        textDocument: { ...textDocument, version: model.getVersionId() },
        contentChanges: [{ text }]
      });
    }
    onChange?.(text);
  });

  async function start() {
    if (!lspUrl) {
      onStatus?.('offline');
      return false;
    }
    onStatus?.('connecting');
    try {
      const rpc = connect(lspUrl, (method, params) => {
        if (method !== 'textDocument/publishDiagnostics' || params.uri !== textDocument.uri || disposed) return;
        if (params.version != null && params.version !== model.getVersionId()) return;
        updateDiagnostics(params.diagnostics);
      }, reconnect);
      session.rpc = rpc;
      await rpc.ready;
      if (disposed) return false;
      const result = await rpc.request('initialize', {
        processId: null,
        capabilities: {
          textDocument: {
            completion: { completionItem: { snippetSupport: true, documentationFormat: ['markdown', 'plaintext'] } },
            hover: { contentFormat: ['markdown', 'plaintext'] },
            signatureHelp: { signatureInformation: { documentationFormat: ['markdown', 'plaintext'],
              parameterInformation: { labelOffsetSupport: true } } },
            rename: { prepareSupport: true },
            documentSymbol: { hierarchicalDocumentSymbolSupport: true },
            codeAction: { codeActionLiteralSupport: { codeActionKind: { valueSet: ['quickfix', 'refactor', 'source'] } } }
          }
        }
      });
      if (disposed) return false;
      rpc.notify('initialized', {});
      rpc.notify('textDocument/didOpen', {
        textDocument: { ...textDocument, version: model.getVersionId(), languageId: language, text: model.getValue() }
      });
      session.capabilities = result.capabilities;
      sendQuestionVariables();
      retryDelay = 1000;
      const semantic = result.capabilities.semanticTokensProvider;
      const legend = semantic?.legend ?? semantic?.Legend;
      if (legend) enableSemanticTokens(language, {
        tokenTypes: legend.tokenTypes ?? legend.TokenTypes,
        tokenModifiers: legend.tokenModifiers ?? legend.TokenModifiers
      });
      onStatus?.('ready');
      return true;
    } catch (error) {
      session.rpc?.close();
      if (!disposed) {
        reconnect();
        onError?.(error);
      }
      return false;
    }
  }

  let declarations;
  let declarationText;
  const declarationPath = model.uri.toString() + scriptDeclarationsSuffix;
  function setJavascriptDeclarations(text) {
    if (disposed || language !== 'javascript' || text === declarationText) return;
    const previous = declarations;
    declarations = text ? javascriptDefaults.addExtraLib(text, declarationPath) : undefined;
    declarationText = text;
    previous?.dispose();
  }
  setJavascriptDeclarations(javascriptDeclarations);

  const handle = {
    setJavascriptDeclarations,
    editor,
    model,
    getValue: () => model.getValue(),
    setValue: text => model.setValue(text),
    setTheme: theme => monaco.editor.setTheme(resolveTheme(theme)),
    async format() {
      if (language === 'cgscript' && !session.capabilities) await handle.ready;
      // Let Monaco finish registering the lazy language contribution before formatting.
      await loadLanguageMode[language]?.();
      if (!disposed) await editor.getAction('editor.action.formatDocument')?.run();
    },
    updateQuestions(variables) {
      questionVariables = variables;
      sendQuestionVariables();
    },
    dispose: () => editor.dispose()
  };
  mounted.set(container, handle);
  editor.onDidDispose(() => {
    disposed = true;
    clearTimeout(retryTimer);
    subscription.dispose();
    declarations?.dispose();
    documents.delete(model);
    mounted.delete(container);
    if (session.capabilities) session.rpc.notify('textDocument/didClose', { textDocument });
    session.rpc?.close();
    model.dispose();
  });
  handle.ready = start();
  return handle;
}
