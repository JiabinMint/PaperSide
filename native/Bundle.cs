using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("页外 · PaperSide")]
[assembly: AssemblyProduct("PaperSide")]

internal static class Bundle {
    internal static string Folder { get; private set; }

    [STAThread]
    static int Main(string[] args) {
        try {
            Prepare();
            AppDomain.CurrentDomain.AssemblyResolve += ResolveWebView;
            Reader.Run(args);
            return Environment.ExitCode;
        } catch (Exception ex) {
#if TEST
            Console.Error.WriteLine(ex);
#else
            MessageBox.Show("启动失败。请检查磁盘空间和 WebView2 运行时。\n" + ex.Message,
                "页外 · PaperSide", MessageBoxButtons.OK, MessageBoxIcon.Error);
#endif
            return 1;
        }
    }

    static Assembly ResolveWebView(object sender, ResolveEventArgs args) {
        string name = new AssemblyName(args.Name).Name;
        if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms") return null;
        return Assembly.LoadFrom(Path.Combine(Folder, name + ".dll"));
    }

    static string Hash(Stream stream) {
        using (var sha = SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "");
    }

    // The embedded manifest is authoritative. Repair missing or damaged resources on restart.
    static void Prepare() {
        var self = Assembly.GetExecutingAssembly();
        string id;
        using (var stream = self.GetManifestResourceStream("files")) id = Hash(stream).Substring(0, 20);
#if TEST
        string cache = Path.GetFullPath("tmp/bundle");
#else
        string cache = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "MarginReader", "Bundles");
#endif
        Folder = Path.Combine(cache, id);
        using (var mutex = new Mutex(false, @"Local\PaperSide-" + id)) {
            try {
                if (!mutex.WaitOne(TimeSpan.FromSeconds(60))) throw new TimeoutException("资源准备超时");
            } catch (AbandonedMutexException) { }
            try {
                using (var manifest = new StreamReader(self.GetManifestResourceStream("files")))
                using (var zip = new ZipArchive(self.GetManifestResourceStream("payload"))) {
                    string line;
                    while ((line = manifest.ReadLine()) != null) {
                        string hash = line.Substring(0, 64), name = line.Substring(65);
                        string path = Path.GetFullPath(Path.Combine(Folder, name));
                        if (!path.StartsWith(Folder + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                            throw new InvalidDataException(name);
                        if (File.Exists(path)) {
                            using (var current = File.OpenRead(path))
                                if (Hash(current) == hash) continue;
                        }
                        Directory.CreateDirectory(Path.GetDirectoryName(path));
                        var entry = zip.GetEntry(name) ?? zip.GetEntry(name.Replace('/', '\\'));
                        if (entry == null) throw new InvalidDataException(name);
                        string temp = path + ".part";
                        using (var input = entry.Open())
                        using (var output = File.Create(temp)) {
                            input.CopyTo(output);
                            output.Position = 0;
                            if (Hash(output) != hash) throw new InvalidDataException(name);
                        }
                        if (File.Exists(path)) File.Replace(temp, path, null);
                        else File.Move(temp, path);
                    }
                }
            } finally { mutex.ReleaseMutex(); }
        }
    }
}
