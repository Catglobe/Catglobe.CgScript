namespace Catglobe.CgScript.EditorSupport.Monaco.AspNet;

/// <summary>
/// Path constants for the CgScript + QSL Monaco editor static web asset bundle.
/// Add the stylesheet at <see cref="StylesheetPath"/> and import the ES module at
/// <see cref="EditorPath"/>. The editor module resolves its language workers relative
/// to itself, so the generated files must stay in the same directory.
/// </summary>
public static class CgScriptMonacoAssets
{
    /// <summary>
    /// Path of the directory containing the generated Monaco static web assets.
    /// </summary>
    public const string BasePath = "/_content/Catglobe.CgScript.EditorSupport.Monaco.AspNet/";

    /// <summary>
    /// Path of the stylesheet that must be included before the editor is mounted.
    /// It contains Monaco's editor styles; add host-specific container or fullscreen
    /// styles in the consuming application.
    /// </summary>
    public const string StylesheetPath = BasePath + "monaco-editor.css";

    /// <summary>
    /// Path of the ES module that exports <c>create(element, options)</c>. The interface
    /// locale is read from Monaco's <c>globalThis._VSCODE_NLS_LANGUAGE</c> global and
    /// falls back to the page language (<c>document.documentElement.lang</c>). Set the
    /// global before importing this module to override the page language.
    /// </summary>
    public const string EditorPath = BasePath + "monaco-editor.js";
}
