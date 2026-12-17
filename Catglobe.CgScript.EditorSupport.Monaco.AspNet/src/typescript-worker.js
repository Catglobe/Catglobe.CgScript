import { TypeScriptWorker, initialize } from 'monaco-editor/esm/vs/language/typescript/ts.worker.js';
import { scriptDeclarationsSuffix } from './script-declarations.js';

class ScriptWorker extends TypeScriptWorker {
  constructor(context, data) {
    super(context, data);
    this.projects = new Map();
    const sharedService = this.getLanguageService();
    // Monaco sends the model URI as the first argument for file-based requests.
    this._languageService = new Proxy(sharedService, {
      get: (service, key) => (...args) => {
        const file = args[0];
        const declarations = file + scriptDeclarationsSuffix;
        const scoped = typeof file === 'string' && Object.hasOwn(this.getExtraLibs(), declarations);
        return (scoped ? this.serviceFor(file, declarations, context, data) : service)[key](...args);
      }
    });
  }

  getScriptFileNames() {
    return super.getScriptFileNames().filter(file => !file.endsWith(scriptDeclarationsSuffix));
  }

  serviceFor(file, declarations, context, data) {
    let project = this.projects.get(file);
    if (!project) {
      const scopedContext = {
        getMirrorModels: () => context.getMirrorModels().filter(model => model.uri.toString() === file)
      };
      project = new TypeScriptWorker(scopedContext, {
        ...data,
        extraLibs: { [declarations]: this.getExtraLibs()[declarations] }
      });
      this.projects.set(file, project);
    }
    return project.getLanguageService();
  }

  async updateExtraLibs(libraries) {
    await super.updateExtraLibs(libraries);
    for (const [file, project] of this.projects) {
      const declarations = file + scriptDeclarationsSuffix;
      if (Object.hasOwn(libraries, declarations)) {
        await project.updateExtraLibs({ [declarations]: libraries[declarations] });
      } else {
        project.getLanguageService().dispose();
        this.projects.delete(file);
      }
    }
  }
}

self.onmessage = () => initialize((context, data) => new ScriptWorker(context, data));
