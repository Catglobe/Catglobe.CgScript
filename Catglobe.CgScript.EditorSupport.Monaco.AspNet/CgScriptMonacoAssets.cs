namespace Catglobe.CgScript.EditorSupport.Monaco.AspNet;

/// <summary>
/// Path constants for the CgScript + QSL Monaco editor static web asset bundle.
/// Add the stylesheet at <see cref="StylesheetPath"/> and load the editor through
/// <see cref="LoaderPath"/>. The loader resolves its language workers and optional
/// bundled locales relative to itself, so the generated files must stay in the same
/// directory.
/// </summary>
public static class CgScriptMonacoAssets
{
    /// <summary>
    /// Path of the directory containing the generated Monaco static web assets.
    /// </summary>
    public const string BasePath = "/_content/Catglobe.CgScript.EditorSupport.Monaco.AspNet/";

    /// <summary>
    /// Path of the ES module that exports <c>loadMonaco(locale)</c>. The loader imports
    /// the editor bundle with the requested English, Danish, or Vietnamese interface
    /// locale and falls back to English for other locales.
    /// </summary>
    public const string LoaderPath = BasePath + "monaco-loader.js";

    /// <summary>
    /// Path of the stylesheet that must be included before the editor is mounted.
    /// </summary>
    public const string StylesheetPath = BasePath + "monaco-editor.css";

    /// <summary>
    /// Path of the ES module that exports <c>create(element, options)</c>. Prefer loading
    /// this through <see cref="LoaderPath"/> so the interface locale is applied.
    /// </summary>
    public const string EditorPath = BasePath + "monaco-editor.js";
}
