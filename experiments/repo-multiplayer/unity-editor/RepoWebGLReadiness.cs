// Place in Assets/Editor in an authorized, separate Unity project.
// Readiness check and local build only. Does not modify game logic, credentials or services.
using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;

public static class RepoWebGLReadiness
{
    [MenuItem("Tools/REPO Web Experiment/Check WebGL readiness")]
    public static void Check()
    {
        var report = new StringBuilder();
        report.AppendLine("WebGL readiness (inventory, not proof of compatibility)");
        report.AppendLine("Unity: " + Application.unityVersion);
        report.AppendLine("WebGL module: " + BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.WebGL, BuildTarget.WebGL));
        var scenes = EditorBuildSettings.scenes.Where(s => s.enabled).ToArray();
        report.AppendLine("Enabled scenes: " + scenes.Length);
        foreach (var s in scenes) report.AppendLine("  " + s.path);
        bool pun = AppDomain.CurrentDomain.GetAssemblies().Any(a => a.GetType("Photon.Pun.PhotonNetwork", false) != null);
        report.AppendLine("PUN type available: " + pun);
        var paths = AssetDatabase.GetAllAssetPaths();
        var bridges = paths.Where(p => p.EndsWith(".jslib", StringComparison.OrdinalIgnoreCase)).ToArray();
        report.AppendLine("JavaScript native bridges: " + bridges.Length);
        foreach (var p in bridges) report.AppendLine("  " + p);
        report.AppendLine("Native/managed plugin compatibility (check each dependency):");
        foreach (var plugin in PluginImporter.GetAllImporters().OrderBy(p => p.assetPath))
        {
            string path = plugin.assetPath;
            bool web = plugin.GetCompatibleWithPlatform(BuildTarget.WebGL);
            report.AppendLine("  " + (web ? "WebGL flag enabled" : "WebGL flag disabled") + " | " + (plugin.isNativePlugin ? "native" : "managed") + " | " + path);
        }
        report.AppendLine("Do not assume a WebGL flag or a .jslib file proves transport compatibility.");
        report.AppendLine("Steam identity/lobby integration must be separately supported and authorized.");
        string output = Path.Combine(Path.GetTempPath(), "repo-webgl-readiness-" + Guid.NewGuid().ToString("N") + ".txt");
        File.WriteAllText(output, report.ToString());
        Debug.Log(report.ToString() + "\nReport: " + output);
    }

    // Deliberately not a menu command: requires an explicit local destination and acknowledgement.
    // Run only against a reviewed authorized project, never against the published solo binary.
    public static void BuildLocal()
    {
        if (Environment.GetEnvironmentVariable("REPO_WEBGL_AUTHORIZED_PROJECT") != "yes")
            throw new InvalidOperationException("Explicit authorization acknowledgement required.");
        string target = Environment.GetEnvironmentVariable("REPO_WEBGL_LOCAL_OUTPUT");
        if (String.IsNullOrWhiteSpace(target) || !Path.IsPathRooted(target))
            throw new InvalidOperationException("Set an absolute local output directory.");
        target = Path.GetFullPath(target);
        string project = Path.GetFullPath(Path.Combine(Application.dataPath, ".."));
        var comparison = Application.platform == RuntimePlatform.WindowsEditor ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
        string projectPrefix = project.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar;
        string targetPrefix = target.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar;
        if (targetPrefix.StartsWith(projectPrefix, comparison) || projectPrefix.StartsWith(targetPrefix, comparison))
            throw new InvalidOperationException("Use a separate output directory outside the project.");
        if (File.Exists(target) || (Directory.Exists(target) && Directory.EnumerateFileSystemEntries(target).Any()))
            throw new InvalidOperationException("Output must be a new or empty directory.");
        if (!BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.WebGL, BuildTarget.WebGL))
            throw new InvalidOperationException("Install WebGL support for this Unity editor.");
        var scenes = EditorBuildSettings.scenes.Where(s => s.enabled).Select(s => s.path).ToArray();
        if (scenes.Length == 0) throw new InvalidOperationException("Configure reviewed build scenes.");
        Check();
        var options = new BuildPlayerOptions {
            scenes = scenes,
            locationPathName = target,
            target = BuildTarget.WebGL,
            options = BuildOptions.Development
        };
        BuildReport report = BuildPipeline.BuildPlayer(options);
        Debug.Log("WebGL result: " + report.summary.result + "; errors: " + report.summary.totalErrors);
        if (report.summary.result != BuildResult.Succeeded) throw new InvalidOperationException("WebGL build failed.");
        Debug.Log("Local output only. No hosting or runtime connection tested.");
    }
}
