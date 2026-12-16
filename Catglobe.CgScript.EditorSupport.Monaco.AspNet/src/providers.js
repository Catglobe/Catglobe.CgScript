import { editor, languages, Uri } from 'monaco-editor/esm/vs/editor/edcore.main.js';
import { qslKeywords, typeKeywords } from './language.js';

export const documents = new Map();
export const toPosition = ({ lineNumber, column }) => ({ line: lineNumber - 1, character: column - 1 });
export const toRange = range => ({ start: toPosition({ lineNumber: range.startLineNumber, column: range.startColumn }),
  end: toPosition({ lineNumber: range.endLineNumber, column: range.endColumn }) });
const fromRange = range => ({
  startLineNumber: range.start.line + 1,
  startColumn: range.start.character + 1,
  endLineNumber: range.end.line + 1,
  endColumn: range.end.character + 1
});
const markdown = value => ({ value: typeof value === 'string' ? value :
  value.language ? `\`\`\`${value.language}\n${value.value}\n\`\`\`` : value.value });
const documentation = value => value == null ? undefined : markdown(value);
const asArray = value => value == null ? [] : Array.isArray(value) ? value : [value];
const textEdit = edit => ({ range: fromRange(edit.range), text: edit.newText });
const location = item => item.targetUri ? {
  uri: Uri.parse(item.targetUri),
  range: fromRange(item.targetSelectionRange),
  targetSelectionRange: fromRange(item.targetSelectionRange),
  originSelectionRange: item.originSelectionRange && fromRange(item.originSelectionRange)
} : { uri: Uri.parse(item.uri), range: fromRange(item.range) };
const severity = [0, 8, 4, 2, 1];
const markerTag = [0, 1, 2];
const symbolKinds = 'File Module Namespace Package Class Method Property Field Constructor Enum Interface Function Variable Constant String Number Boolean Array Object Key Null EnumMember Struct Event Operator TypeParameter'.split(' ');
const completionKinds = 'Text Method Function Constructor Field Variable Class Interface Module Property Unit Value Enum Keyword Snippet Color File Reference Folder EnumMember Constant Struct Event Operator TypeParameter'.split(' ');

export function publishDiagnostics(model, diagnostics) {
  const language = model.getLanguageId();
  editor.setModelMarkers(model, language, diagnostics.map(item => ({
    ...fromRange(item.range),
    message: item.message,
    source: item.source ?? language,
    code: item.code == null ? undefined : String(item.code),
    severity: severity[item.severity ?? 1],
    tags: item.tags?.map(tag => markerTag[tag]),
    relatedInformation: item.relatedInformation?.map(info => {
      const target = location(info.location);
      return { resource: target.uri, ...target.range, message: info.message };
    })
  })));
}

async function request(model, method, params, token) {
  const session = documents.get(model);
  if (!session?.capabilities) return null;
  const version = model.getVersionId();
  try {
    const result = await session.rpc.request(`textDocument/${method}`, {
      textDocument: { uri: model.uri.toString() },
      ...params
    }, token);
    return model.isDisposed() || model.getVersionId() !== version ? null : result;
  } catch (error) {
    if (token?.isCancellationRequested || model.isDisposed()) return null;
    session.onError?.(error);
    return null;
  }
}

const at = position => ({ position: toPosition(position) });
const fallbackRange = (model, position) => {
  const word = model.getWordUntilPosition(position);
  return {
    startLineNumber: position.lineNumber, endLineNumber: position.lineNumber,
    startColumn: word.startColumn, endColumn: word.endColumn
  };
};
const workspaceEdit = (changes, model) => ({
  edits: [
    ...Object.entries(changes?.changes ?? {}).map(([uri, edits]) => ({ uri, edits })),
    ...(changes?.documentChanges ?? []).map(change => ({
      uri: change.textDocument.uri,
      edits: change.edits
    }))
  ].flatMap(({ uri, edits }) => edits.map(edit => ({
    resource: Uri.parse(uri),
    versionId: uri === model.uri.toString() ? model.getVersionId() : undefined,
    textEdit: textEdit(edit)
  })))
});

function documentSymbol(item) {
  const range = fromRange(item.range ?? item.location.range);
  return {
    name: item.name,
    detail: item.detail ?? item.containerName ?? '',
    kind: languages.SymbolKind[symbolKinds[item.kind - 1]],
    tags: item.tags ?? [],
    range,
    selectionRange: item.selectionRange ? fromRange(item.selectionRange) : range,
    children: item.children?.map(documentSymbol)
  };
}

export function registerProviders(language) {
  const isQsl = language === 'qsl';
  languages.registerCompletionItemProvider(language, {
    triggerCharacters: isQsl ? ['['] : ['.', '/', '['],
    async provideCompletionItems(model, position, context, token) {
      const result = await request(model, 'completion', {
        ...at(position), context: { triggerKind: context.triggerKind + 1, triggerCharacter: context.triggerCharacter }
      }, token);
      const items = result?.items ?? asArray(result);
      const range = fallbackRange(model, position);
      const beforeWord = model.getLineContent(position.lineNumber).slice(0, range.startColumn - 1);
      if (context.triggerKind === languages.CompletionTriggerKind.Invoke &&
          (isQsl ? items.length === 0 : /(?:^|[;{}]|\b(?:function|for)\s*\()\s*$/.test(beforeWord))) {
        const prefix = model.getWordUntilPosition(position).word;
        const tokens = editor.tokenize(model.getValue(), language)[position.lineNumber - 1];
        const token = tokens?.findLast(item => item.offset <= position.column - 1);
        if (!/^(?:comment|string)\b/.test(token?.type ?? "")) {
          for (const label of isQsl ? qslKeywords : typeKeywords) {
            if ((isQsl ? label.startsWith(prefix.toUpperCase()) : label.startsWith(prefix)) && !items.some(item => item.label === label)) {
              items.push({ label, kind: completionKinds.indexOf("Keyword") + 1 });
            }
          }
        }
      }
      return {
        incomplete: result?.isIncomplete,
        suggestions: items.map(item => ({
          label: item.labelDetails ? { label: item.label, ...item.labelDetails } : item.label,
          kind: languages.CompletionItemKind[completionKinds[item.kind - 1] ?? 'Text'],
          detail: item.detail,
          documentation: documentation(item.documentation),
          filterText: item.filterText,
          sortText: item.sortText,
          insertText: item.textEdit?.newText ?? item.insertText ?? item.label,
          insertTextRules: item.insertTextFormat === 2 ? languages.CompletionItemInsertTextRule.InsertAsSnippet : undefined,
          range: item.textEdit?.insert ? {
            insert: fromRange(item.textEdit.insert), replace: fromRange(item.textEdit.replace)
          } : item.textEdit?.range ? fromRange(item.textEdit.range) : range,
          tags: item.deprecated ? [languages.CompletionItemTag.Deprecated] : item.tags,
          preselect: item.preselect,
          commitCharacters: item.commitCharacters,
          additionalTextEdits: item.additionalTextEdits?.map(textEdit)
        }))
      };
    }
  });

  languages.registerHoverProvider(language, {
    async provideHover(model, position, token) {
      const result = await request(model, 'hover', at(position), token);
      if (result) return { contents: asArray(result.contents).map(markdown), range: result.range && fromRange(result.range) };
    }
  });

  if (!isQsl) languages.registerSignatureHelpProvider(language, {
    signatureHelpTriggerCharacters: ['(', ',', '['],
    signatureHelpRetriggerCharacters: [','],
    async provideSignatureHelp(model, position, token, context) {
      const result = await request(model, 'signatureHelp', {
        ...at(position),
        context: { triggerKind: context.triggerKind, triggerCharacter: context.triggerCharacter, isRetrigger: context.isRetrigger }
      }, token);
      if (result) return {
        dispose() {},
        value: {
          activeSignature: result.activeSignature ?? 0,
          activeParameter: result.activeParameter ?? 0,
          signatures: result.signatures.map(signature => ({
            ...signature,
            documentation: documentation(signature.documentation),
            parameters: (signature.parameters ?? []).map(parameter => ({
              ...parameter, documentation: documentation(parameter.documentation)
            }))
          }))
        }
      };
    }
  });

  for (const [method, register, provider] of [
    ['definition', 'registerDefinitionProvider', 'provideDefinition'],
    ['declaration', 'registerDeclarationProvider', 'provideDeclaration']
  ]) {
    languages[register](language, {
      async [provider](model, position, token) {
        return asArray(await request(model, method, at(position), token)).map(location);
      }
    });
  }

  languages.registerReferenceProvider(language, {
    async provideReferences(model, position, context, token) {
      return asArray(await request(model, 'references', { ...at(position), context }, token)).map(location);
    }
  });

  languages.registerRenameProvider(language, {
    async resolveRenameLocation(model, position, token) {
      const result = await request(model, 'prepareRename', at(position), token);
      if (!result) return { rejectReason: 'This symbol cannot be renamed.' };
      const range = fromRange(result.range ?? result);
      return { range, text: result.placeholder ?? model.getValueInRange(range) };
    },
    async provideRenameEdits(model, position, newName, token) {
      const result = await request(model, 'rename', { ...at(position), newName }, token);
      return result ? workspaceEdit(result, model) : { edits: [], rejectReason: 'This symbol cannot be renamed.' };
    }
  });

  languages.registerDocumentHighlightProvider(language, {
    async provideDocumentHighlights(model, position, token) {
      return asArray(await request(model, 'documentHighlight', at(position), token))
        .map(item => ({ range: fromRange(item.range), kind: (item.kind ?? 1) - 1 }));
    }
  });

  languages.registerDocumentSymbolProvider(language, {
    async provideDocumentSymbols(model, token) {
      return asArray(await request(model, 'documentSymbol', {}, token)).map(documentSymbol);
    }
  });

  languages.registerFoldingRangeProvider(language, {
    async provideFoldingRanges(model, _context, token) {
      return asArray(await request(model, 'foldingRange', {}, token)).map(item => ({
        start: item.startLine + 1, end: item.endLine + 1,
        kind: { comment: languages.FoldingRangeKind.Comment, imports: languages.FoldingRangeKind.Imports,
          region: languages.FoldingRangeKind.Region }[item.kind]
      }));
    }
  });

  if (!isQsl) languages.registerSelectionRangeProvider(language, {
    async provideSelectionRanges(model, positions, token) {
      const result = await request(model, 'selectionRange', { positions: positions.map(toPosition) }, token);
      return result?.map(item => {
        const ranges = [];
        while (item) {
          ranges.push({ range: fromRange(item.range) });
          item = item.parent;
        }
        return ranges;
      });
    }
  });

  if (!isQsl) languages.registerDocumentFormattingEditProvider(language, {
    async provideDocumentFormattingEdits(model, options, token) {
      return asArray(await request(model, 'formatting', { options }, token)).map(textEdit);
    }
  });

  if (!isQsl) languages.registerCodeActionProvider(language, {
    async provideCodeActions(model, range, context, token) {
      const diagnostics = context.markers.map(marker => ({
        range: toRange(marker), severity: severity.indexOf(marker.severity),
        code: marker.code, source: marker.source, message: marker.message
      }));
      const result = await request(model, 'codeAction', {
        range: toRange(range),
        context: { diagnostics, only: context.only ? [context.only] : undefined, triggerKind: context.trigger }
      }, token);
      const actions = asArray(result).filter(action => action.edit || action.disabled).map(action => ({
        title: action.title, kind: action.kind, isPreferred: action.isPreferred,
        disabled: action.disabled?.reason, diagnostics: context.markers,
        edit: action.edit && workspaceEdit(action.edit, model)
      }));
      return { actions, dispose() {} };
    }
  });
}

const semanticProviders = new Map();
export function enableSemanticTokens(language, legend) {
  const existing = semanticProviders.get(language);
  if (!legend || JSON.stringify(legend) === JSON.stringify(existing?.legend)) return;
  existing?.provider.dispose();
  const classType = legend.tokenTypes.indexOf('class');
  const keywordType = legend.tokenTypes.indexOf('keyword');
  const provider = languages.registerDocumentSemanticTokensProvider(language, {
    getLegend: () => legend,
    async provideDocumentSemanticTokens(model, _lastResultId, token) {
      const result = await request(model, 'semanticTokens/full', {}, token);
      const raw = result?.data ?? result?.Data;
      if (!raw) return;
      const data = Uint32Array.from(raw);
      if (language !== 'cgscript' || classType < 0 || keywordType < 0) return { data };

      // Some language servers report type keywords as classes in semantic tokens.
      let line = 1;
      let column = 0;
      for (let index = 0; index < data.length; index += 5) {
        const deltaLine = data[index];
        line += deltaLine;
        column = (deltaLine === 0 ? column : 0) + data[index + 1];
        if (data[index + 3] === classType) {
          const word = model.getLineContent(line).slice(column, column + data[index + 2]);
          if (typeKeywords.includes(word)) data[index + 3] = keywordType;
        }
      }
      return { data };
    },
    releaseDocumentSemanticTokens() {}
  });
  semanticProviders.set(language, { legend, provider });
}
