using System;
using System.Windows.Forms;
using System.Drawing;
using System.IO;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.VisualBasic.ApplicationServices;

class ReaderSession : WindowsFormsApplicationBase {
    public ReaderSession() {
        IsSingleInstance = true;
        ShutdownStyle = ShutdownMode.AfterAllFormsClose;
        EnableVisualStyles = true;
    }
    protected override void OnCreateMainForm() {
        MainForm = new Reader(CommandLineArgs.ToArray());
    }
    protected override void OnStartupNextInstance(StartupNextInstanceEventArgs e) {
        base.OnStartupNextInstance(e);
        var reader = (Reader)MainForm;
        if(reader.WindowState==FormWindowState.Minimized)reader.WindowState=FormWindowState.Normal;
        e.BringToForeground=true;
        reader.ReceiveFiles(e.CommandLine.ToArray());
    }
}

partial class Reader : Form {
    const string Origin = "https://margin.local/";
    const string Documents = "https://document.margin.local/";
#if !TEST
    static string ResolveRoot() {
        string baseDir = AppDomain.CurrentDomain.BaseDirectory;
        string portableData = Path.Combine(baseDir, "Data");
        string portableFlag = Path.Combine(baseDir, "portable.flag");
        if (Directory.Exists(portableData) || File.Exists(portableFlag)) return portableData;
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MarginReader");
    }
    readonly string root = ResolveRoot();
#endif
    readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill };
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
    readonly Dictionary<string,string> files = new Dictionary<string,string>();
    class TabFile {
        public string Path, Note, Url, Fingerprint;
        public long Size;
        public FileStream Lease;
    }
    class IndexEntry {
        public string path { get; set; }
        public string name { get; set; }
        public long size { get; set; }
        public string fingerprint { get; set; }
        public int noteCount { get; set; }
        public string updatedAt { get; set; }
    }
    class SessionData {
        public List<string> paths { get; set; }
        public string activePath { get; set; }
    }
    class ExportAsset {
        public string file { get; set; }
        public string data { get; set; }
    }
    readonly Dictionary<string,TabFile> tabs = new Dictionary<string,TabFile>();
    readonly List<string> incoming = new List<string>();
    string current, note;
    bool ready, closing, waiting;
    string Recent { get { return Path.Combine(root, "recent.json"); } }
    string Pinned { get { return Path.Combine(root, "pinned.json"); } }
    string IndexFile { get { return Path.Combine(root, "index.json"); } }
    string SessionFile { get { return Path.Combine(root, "session.json"); } }
    string Assets { get { return Path.Combine(Bundle.Folder,"ui"); } }
    // Keep the native resize frame and system menu, without a second title bar.
    protected override CreateParams CreateParams {
        get {
            var cp=base.CreateParams;
            const int WS_CAPTION=0x00C00000;
            cp.Style &= ~WS_CAPTION;
            return cp;
        }
    }
    [StructLayout(LayoutKind.Sequential)]
    struct MinMaxInfo {
        public Point Reserved, MaxSize, MaxPosition, MinTrack, MaxTrack;
    }
    protected override void WndProc(ref Message message){
        base.WndProc(ref message);
        const int WM_GETMINMAXINFO=0x0024;
        if(message.Msg!=WM_GETMINMAXINFO || message.LParam==IntPtr.Zero)return;
        // With WS_CAPTION removed Windows maximizes over the taskbar.
        // Keep its resize border outside the work area on the current monitor.
        var limits=(MinMaxInfo)Marshal.PtrToStructure(message.LParam,typeof(MinMaxInfo));
        var screen=Screen.FromHandle(message.HWnd);
        var work=screen.WorkingArea;
        int dx=Math.Max(0,-limits.MaxPosition.X), dy=Math.Max(0,-limits.MaxPosition.Y);
        limits.MaxPosition=new Point(work.Left-screen.Bounds.Left-dx,work.Top-screen.Bounds.Top-dy);
        limits.MaxSize=new Point(work.Width+2*dx,work.Height+2*dy);
        Marshal.StructureToPtr(limits,message.LParam,false);
    }
    void WindowInfo(){
        if(ready && !closing && !IsDisposed)
            Send(new {action="windowState",maximized=WindowState==FormWindowState.Maximized});
    }
    internal static void Run(string[] args) {
        CoreWebView2Environment.SetLoaderDllFolderPath(Bundle.Folder);
        Application.SetCompatibleTextRenderingDefault(false);
        new ReaderSession().Run(args.Where(p=>p.EndsWith(".pdf",StringComparison.OrdinalIgnoreCase)).Select(Path.GetFullPath).ToArray());
    }
    public Reader(string[] paths, bool detached=false) {
        this.detached=detached;
        incoming.AddRange(paths);
        Text = "页外   ·   Margin";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        Width = 1280; Height = 860; MinimumSize = new Size(840,560);
        WindowState = FormWindowState.Maximized;
#if TEST
        Directory.CreateDirectory("tmp");
        WindowState=FormWindowState.Normal;Width=1180;Height=760;StartPosition=FormStartPosition.Manual;
        Location=new Point(-3000,0);ShowInTaskbar=false;
        if(testMax){Opacity=0;Location=new Point(48,48);WindowState=FormWindowState.Maximized;}
        if(testRecent && !resumeRecent){
            Environment.ExitCode=1;
            Directory.CreateDirectory(root);
            var examples=new[]{"first.pdf","second.pdf"}.Select(f=>Path.Combine(root,f)).ToArray();
            foreach(var path in examples)File.Copy(Path.Combine(Assets,"Margin.pdf"),path,true);
            Atomic(Recent,Encoding.UTF8.GetBytes(json.Serialize(examples)),false);
            SavePaths(Pinned,new string[0]);
        }
        else if(!detached && !testRecent && incoming.Count==0)incoming.Add(Path.Combine(Assets,"Margin.pdf"));
#endif
        BackColor = Color.FromArgb(243,246,247);
        Controls.Add(view);
        Resize += (s,e) => WindowInfo();
        Shown += Start;
        FormClosing += (s,e) => {
            if (!ready || closing) return;
            e.Cancel = true;
            if(!waiting) {waiting=true; Send(new {action="closing"});}
        };
        windows.Add(this);
        FormClosed += (s,e) => {
            WindowClosed();
            foreach(var tab in tabs.Values)tab.Lease.Dispose();
        };
    }
    async void Start(object sender, EventArgs evt) {
        try {
            LoadLocation();
            var env = await CoreWebView2Environment.CreateAsync(null,Path.Combine(root,"Runtime"));
            await view.EnsureCoreWebView2Async(env);
            var w = view.CoreWebView2;
            w.Settings.IsNonClientRegionSupportEnabled=true;
            w.Settings.AreDevToolsEnabled = false;
            w.Settings.AreBrowserAcceleratorKeysEnabled = false;
            w.Settings.IsZoomControlEnabled = false;
            // Let precision touchpads deliver pinch gestures; the reader cancels page zoom.
            w.Settings.IsPinchZoomEnabled = true;
            w.Settings.IsSwipeNavigationEnabled = false;
            w.Settings.IsStatusBarEnabled = false;
            w.Settings.AreDefaultContextMenusEnabled = false;
            w.SetVirtualHostNameToFolderMapping("margin.local", Assets, CoreWebView2HostResourceAccessKind.Deny);
            w.NavigationStarting += (s,e) => { e.Cancel = e.Uri!=Origin+"index.html"; };
            w.NewWindowRequested += (s,e) => { e.Handled=true; };
            w.PermissionRequested += (s,e) => {
                e.State = e.PermissionKind==CoreWebView2PermissionKind.ClipboardRead && e.IsUserInitiated &&
                    e.Uri.StartsWith(Origin) ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
            };
            w.AddWebResourceRequestedFilter(Documents+"*",CoreWebView2WebResourceContext.All);
            w.WebResourceRequested += (s,e) => {
#if TEST
                Report("request "+e.Request.Uri);
#endif
                string path;
                if(!files.TryGetValue(e.Request.Uri,out path)) return;
                try {
                    var f = new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite | FileShare.Delete);
                    e.Response = env.CreateWebResourceResponse(f,200,"OK","Content-Type: application/pdf\r\nAccess-Control-Allow-Origin: https://margin.local\r\nCache-Control: no-store\r\nContent-Length: "+f.Length+"\r\n");
                } catch { e.Response = env.CreateWebResourceResponse(null,404,"Not Found",""); }
            };
            w.ProcessFailed += (s,e) => {
                if(e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited ||
                   e.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited) {
                    ready=false;
                    MessageBox.Show("阅读进程已退出，请重新打开。已保存的笔记仍在本机。");
                    Close();
                }
            };
            w.WebMessageReceived += Message;
            w.Navigate(Origin+"index.html");
#if TEST
            if(!detached) Smoke();
#endif
        } catch(Exception ex) {
#if TEST
            Report(ex.ToString());
#else
            MessageBox.Show("无法启动，请检查 WebView2 运行时和程序目录。\n"+ex.Message);
#endif
            Close();
        }
    }
    void Send(object data) { view.CoreWebView2.PostWebMessageAsJson(json.Serialize(data)); }
    static void Atomic(string path,byte[] bytes, bool backup) {
        string tmp = path+"."+Guid.NewGuid().ToString("N")+".tmp";
        try {
            File.WriteAllBytes(tmp,bytes);
            if(File.Exists(path)) File.Replace(tmp,path,backup?path+".bak":null);
            else File.Move(tmp,path);
        } finally { if(File.Exists(tmp)) File.Delete(tmp); }
    }
    List<string> ReadPaths(string file) {
        return File.Exists(file) ? json.Deserialize<List<string>>(File.ReadAllText(file)) : new List<string>();
    }
    List<string> SafeReadPaths(string file) {
        try { return ReadPaths(file) ?? new List<string>(); }
        catch { return new List<string>(); }
    }
    List<string> History(bool pins=false) {
        try {return ReadPaths(pins?Pinned:Recent).Where(File.Exists).Distinct(StringComparer.OrdinalIgnoreCase).ToList();}
        catch {return new List<string>();}
    }
    void SavePaths(string file,IEnumerable<string> paths) {
        Atomic(file,Encoding.UTF8.GetBytes(json.Serialize(paths.ToArray())),false);
    }
    void Remember(string path) {
        var entries=SafeReadPaths(Recent);
        entries.RemoveAll(p=>String.Equals(p,path,StringComparison.OrdinalIgnoreCase));
        entries.Insert(0,path);
        SavePaths(Recent,entries.Take(10));
    }
    void SetPinned(string path,bool pin) {
        var pins=SafeReadPaths(Pinned);
        if(pin && !History().Contains(path,StringComparer.OrdinalIgnoreCase))return;
        if(!pin && !pins.Contains(path,StringComparer.OrdinalIgnoreCase))return;
        pins.RemoveAll(p=>String.Equals(p,path,StringComparison.OrdinalIgnoreCase));
        if(pin)pins.Insert(0,path);
        else Remember(path);
        SavePaths(Pinned,pins);
        Send(new {action="history",recent=History(),pinned=History(true),pinChanged=path});
    }
    void RemoveRecent(string path) {
        foreach(string file in new[]{Recent,Pinned}){
            var entries=SafeReadPaths(file);
            if(entries.RemoveAll(p=>String.Equals(p,path,StringComparison.OrdinalIgnoreCase))>0)
                SavePaths(file,entries);
        }
        Send(new {action="history",recent=History(),pinned=History(true),removed=path});
    }
    static string KeyFor(string path) {
        using(var sha=SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(path.ToUpperInvariant()))).Replace("-","");
    }
    static string FastFingerprint(string path, out long size) {
        const int Chunk = 65536;
        using(var fs=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite | FileShare.Delete)) {
            size=fs.Length;
            int headLen=(int)Math.Min(Chunk,size);
            byte[] head=new byte[headLen];
            int headRead=0;
            while(headRead<headLen){
                int r=fs.Read(head,headRead,headLen-headRead);
                if(r<=0)break;
                headRead+=r;
            }
            int tailLen=(int)Math.Min(Chunk,size);
            byte[] tail=new byte[tailLen];
            long tailPos=Math.Max(0,size-tailLen);
            fs.Seek(tailPos,SeekOrigin.Begin);
            int tailRead=0;
            while(tailRead<tailLen){
                int r=fs.Read(tail,tailRead,tailLen-tailRead);
                if(r<=0)break;
                tailRead+=r;
            }
            byte[] lenBytes=BitConverter.GetBytes(size);
            byte[] combined=new byte[lenBytes.Length+headRead+tailRead];
            Buffer.BlockCopy(lenBytes,0,combined,0,lenBytes.Length);
            Buffer.BlockCopy(head,0,combined,lenBytes.Length,headRead);
            Buffer.BlockCopy(tail,0,combined,lenBytes.Length+headRead,tailRead);
            using(var sha=SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(combined)).Replace("-","");
        }
    }
    Dictionary<string,IndexEntry> ReadIndex() {
        var result=new Dictionary<string,IndexEntry>(StringComparer.OrdinalIgnoreCase);
        try {
            if(!File.Exists(IndexFile)) return result;
            var raw=json.Deserialize<Dictionary<string,IndexEntry>>(File.ReadAllText(IndexFile));
            if(raw!=null){
                foreach(var kv in raw){
                    if(kv.Value!=null) result[kv.Key]=kv.Value;
                }
            }
        } catch {}
        return result;
    }
    void SaveIndex(Dictionary<string,IndexEntry> index) {
        try {
            Atomic(IndexFile,new UTF8Encoding(false).GetBytes(json.Serialize(index)),false);
        } catch {}
    }
    void UpdateIndex(string key, TabFile tab, int noteCount) {
        try {
            if(string.IsNullOrEmpty(tab.Fingerprint)){
                long size;
                string fp=FastFingerprint(tab.Path,out size);
                tab.Size=size;
                tab.Fingerprint=fp;
            }
            var idx=ReadIndex();
            idx[key]=new IndexEntry {
                path=tab.Path,
                name=Path.GetFileName(tab.Path),
                size=tab.Size,
                fingerprint=tab.Fingerprint,
                noteCount=noteCount,
                updatedAt=DateTime.UtcNow.ToString("o")
            };
            SaveIndex(idx);
        } catch {}
    }
    void ReplacePinnedPath(string oldPath, string newPath) {
        try {
            var pins=SafeReadPaths(Pinned);
            bool changed=false;
            for(int i=0;i<pins.Count;i++){
                if(String.Equals(pins[i],oldPath,StringComparison.OrdinalIgnoreCase)){
                    pins[i]=newPath;
                    changed=true;
                }
            }
            if(changed){
                var dedup=pins.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
                SavePaths(Pinned,dedup);
            }
        } catch {}
    }
    void RestoreSession() {
        try {
            if(!File.Exists(SessionFile)) return;
            var data=json.Deserialize<SessionData>(File.ReadAllText(SessionFile));
            if(data==null || data.paths==null || data.paths.Count==0) return;
            var valid=new List<string>();
            var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach(string raw in data.paths){
                if(string.IsNullOrEmpty(raw)) continue;
                string full;
                try { full=Path.GetFullPath(raw); } catch { continue; }
                if(!full.EndsWith(".pdf",StringComparison.OrdinalIgnoreCase)) continue;
                if(!File.Exists(full)) continue;
                if(seen.Add(full)) valid.Add(full);
            }
            if(valid.Count==0) return;
            string activePath=valid[0];
            if(!string.IsNullOrEmpty(data.activePath)){
                string match=valid.FirstOrDefault(p=>String.Equals(p,data.activePath,StringComparison.OrdinalIgnoreCase));
                if(match!=null) activePath=match;
            }
            sessionPaths=valid;
            var tabInfos=valid.Select(p=>new { key=KeyFor(p), name=Path.GetFileName(p), path=p }).ToArray();
            string activeKey=KeyFor(activePath);
            Send(new { action="restoreSession", tabs=tabInfos, activeKey=activeKey });
            try { Open(activePath,false); }
            catch(Exception ex) { Send(new { action="openError", key=activeKey, message=ex.Message }); }
        } catch {}
    }
    string Ask() {
        using(var d = new OpenFileDialog {Filter="PDF 文档|*.pdf",Title="选择论文"}) {
            return d.ShowDialog(this)==DialogResult.OK ? d.FileName : null;
        }
    }
    public void ReceiveFiles(string[] paths) {
        incoming.AddRange(paths);
        if(!ready)return;
        foreach(string path in incoming.ToArray()){
            try { Open(path,false); }
            catch(Exception ex){Send(new {action="openError",message=ex.Message});}
        }
        incoming.Clear();
    }
    void PickFiles(){
        using(var d=new OpenFileDialog{Filter="PDF 文档|*.pdf",Title="选择论文（可多选）",Multiselect=true}){
            if(d.ShowDialog(this)==DialogResult.OK) ReceiveFiles(d.FileNames);
        }
    }
    void Release(string id){
        TabFile tab;
        if(!tabs.TryGetValue(id,out tab))return;
        tab.Lease.Dispose();files.Remove(tab.Url);tabs.Remove(id);
        if(note==tab.Note){current=null;note=null;Text="页外   ·   Margin";}
    }
    string Supply(string path) {
        string url = Documents+Guid.NewGuid().ToString("N");
        files[url]=path;
        return url;
    }
    void Open(string p,bool reference,bool stage=false) {
        if(string.IsNullOrEmpty(p)) return;
        string path=Path.GetFullPath(p);
        if(!File.Exists(path) || !path.EndsWith(".pdf",StringComparison.OrdinalIgnoreCase)) throw new IOException("找不到这个 PDF 文件。");
        string name=Path.GetFileName(path);
        if(reference) {Send(new {action="ref",url=Supply(path),name});return;}
        string key=KeyFor(path);
        var owner=windows.FirstOrDefault(r=>r!=this && r.tabs.ContainsKey(key));
        if(owner!=null){
            if(stage) throw new IOException("该论文已在其他窗口打开。");
            if(owner.WindowState==FormWindowState.Minimized)owner.WindowState=FormWindowState.Normal;
            owner.Activate();
            owner.Send(new {action="focusTab",key});
            return;
        }
        if(!Directory.Exists(Notes)) throw new IOException("笔记目录不可用，请检查设置 → 数据。");
        string n=Path.Combine(Notes,key+".json");
        if(tabs.ContainsKey(key)){Send(new {action="focusTab",key});return;}
        string migratedFrom=null;
        int migratedNotes=0;
        long cachedSize=0;
        string cachedFp=null;
        if(!File.Exists(n)){
            try {
                long size;
                string fp=FastFingerprint(path,out size);
                cachedSize=size;
                cachedFp=fp;
                var idx=ReadIndex();
                var matches=new List<KeyValuePair<string,IndexEntry>>();
                foreach(var kv in idx){
                    var entry=kv.Value;
                    if(entry==null) continue;
                    if(String.Equals(kv.Key,key,StringComparison.OrdinalIgnoreCase)) continue;
                    if(entry.fingerprint!=fp || entry.size!=size || entry.noteCount<=0) continue;
                    if(string.IsNullOrEmpty(entry.path) || File.Exists(entry.path)) continue;
                    if(!File.Exists(Path.Combine(Notes,kv.Key+".json"))) continue;
                    matches.Add(kv);
                }
                if(matches.Count==1){
                    string oldKey=matches[0].Key;
                    var oldEntry=matches[0].Value;
                    string oldNote=Path.Combine(Notes,oldKey+".json");
                    File.Move(oldNote,n);
                    string oldBak=oldNote+".bak";
                    string newBak=n+".bak";
                    if(File.Exists(oldBak) && !File.Exists(newBak)) File.Move(oldBak,newBak);
                    idx.Remove(oldKey);
                    idx[key]=new IndexEntry {
                        path=path,
                        name=name,
                        size=size,
                        fingerprint=fp,
                        noteCount=oldEntry.noteCount,
                        updatedAt=DateTime.UtcNow.ToString("o")
                    };
                    SaveIndex(idx);
                    ReplacePinnedPath(oldEntry.path,path);
                    migratedFrom=oldKey;
                    migratedNotes=oldEntry.noteCount;
                }
            } catch {}
        }
        string state = File.Exists(n) ? File.ReadAllText(n) : null;
        if(state!=null) json.DeserializeObject(state);
        FileStream next;
        try {next=LockNote(n);}
        catch(IOException) {throw new IOException("这篇论文已在其他窗口编辑，请切换到对应窗口。");}
        string url=Supply(path);
        tabs.Add(key,new TabFile {Path=path,Note=n,Lease=next,Url=url,Size=cachedSize,Fingerprint=cachedFp});
        if(stage)return;
        try { Remember(path); } catch {}
        try{
            if(migratedFrom!=null)
                Send(new {action="open",url,name,key,path,state,recent=History(),pinned=History(true),sample=path==Path.Combine(Assets,"Margin.pdf"),migratedFrom=migratedFrom,migratedNotes=migratedNotes});
            else
                Send(new {action="open",url,name,key,path,state,recent=History(),pinned=History(true),sample=path==Path.Combine(Assets,"Margin.pdf")});
        }
        catch{Release(key);throw;}
    }
    void Message(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
        if(e.Source!=Origin+"index.html") return;
        string action="";
        try {
            var m=json.Deserialize<Dictionary<string,string>>(e.WebMessageAsJson);
            action=m["action"];
#if TEST
            Report(action);
#endif
            switch(action) {
                case "ready":
                    ready=true;
                    ShowLocation();
                    if (!Directory.Exists(Notes)) MessageBox.Show(this,"笔记目录不可用，请连接原磁盘，或在设置 → 数据中更改目录。\n"+Notes,"页外");
                    WindowInfo();
#if TEST
                    Report("frame "+(PointToScreen(Point.Empty).Y-Top)+"px height gap "+(Height-ClientSize.Height)+"px");
#endif
                    Send(new {action="history",recent=History(),pinned=History(true)});
#if !TEST
                    if(!detached && incoming.Count==0) RestoreSession();
#endif
                    UpdateWindows();
                    if(arrival!=null) PrepareArrival();
                    ReceiveFiles(new string[0]); break;
                case "dragTab": StartTabDrag(m["key"],m["multiple"]=="true",m["name"],m["preview"]);break;
                case "moveTab": MoveTab(m);break;
                case "rejectTab": if(arrival!=null && arrival.Key==m["key"]) CancelArrival();break;
                case "choose": PickFiles(); break;
                case "dropFiles":
                    if(e.AdditionalObjects!=null){
                        var dropped=new List<string>();
                        foreach(var obj in e.AdditionalObjects){
                            var file=obj as CoreWebView2File;
                            if(file!=null && file.Path!=null && file.Path.EndsWith(".pdf",StringComparison.OrdinalIgnoreCase))
                                dropped.Add(file.Path);
                        }
                        if(dropped.Count>0) ReceiveFiles(dropped.ToArray());
                    }
                    break;
                case "openPath":
                    if(!string.IsNullOrEmpty(m["path"])) {
                        string requested=Path.GetFullPath(m["path"]);
                        try { Open(requested,false); }
                        catch(Exception ex) { Send(new { action="openError", key=KeyFor(requested), message=ex.Message }); }
                    }
                    break;
                case "saveSession":
                    try {
                        var sPaths=m.ContainsKey("paths") && !string.IsNullOrEmpty(m["paths"])
                            ? (json.Deserialize<List<string>>(m["paths"]) ?? new List<string>())
                            : new List<string>();
                        var cleanPaths=sPaths.Where(p=>!string.IsNullOrEmpty(p)).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
                        string sActive=m.ContainsKey("activePath") ? m["activePath"] : "";
                        SaveWindows(cleanPaths,sActive);
                    } catch {}
                    break;
                case "minimize": WindowState=FormWindowState.Minimized;break;
                case "maximize": WindowState=WindowState==FormWindowState.Maximized?FormWindowState.Normal:FormWindowState.Maximized;break;
                case "requestClose": BeginInvoke(new Action(Close));break;
                case "ref": Open(Ask(),true); break;
                case "recent": if(History().Contains(m["path"]) || History(true).Contains(m["path"])) Open(m["path"],false); break;
                case "pinRecent": SetPinned(m["path"],true); break;
                case "unpinRecent": SetPinned(m["path"],false); break;
                case "removeRecent": RemoveRecent(m["path"]); break;
                case "sample": Open(Path.Combine(Assets,"Margin.pdf"),false); break;
                case "activate":
                    if(arrival!=null && arrival.Key==m["key"]) AcceptArrival();
                    var tab=tabs[m["key"]];
                    current=tab.Path; note=tab.Note; Text=Path.GetFileName(current)+"   ·   页外";
                    if(windows.Count>1) UpdateWindows();break;
                case "release": Release(m["key"]);break;
                case "chooseNotes":
                case "resetNotes":
                    if(windows.Count>1){ShowLocation("请先合并或关闭其他窗口，再切换笔记目录。");break;}
                    try { PickLocation(action=="resetNotes"); }
                    catch(Exception ex) { ShowLocation("未切换目录。"+ex.Message); }
                    break;
                case "folder":
                    if(!Directory.Exists(Notes)){ShowLocation("目录不可用，请检查磁盘连接。");break;}
                    System.Diagnostics.Process.Start("explorer.exe","\""+Notes+"\""); break;
                case "save":
                    if(!tabs.ContainsKey(m["key"]))throw new IOException("笔记与论文不匹配。");
                    var saveTab=tabs[m["key"]];
                    bool backup=!m.ContainsKey("backup") || m["backup"]!="false";
                    int noteCount=0;
                    if(m.ContainsKey("noteCount")) int.TryParse(m["noteCount"],out noteCount);
                    Atomic(saveTab.Note,Encoding.UTF8.GetBytes(m["state"]),backup);
                    UpdateIndex(m["key"],saveTab,noteCount);
                    Send(new {action="saved",rev=m["rev"]}); break;
                case "exportMd":
                    string mdName=m.ContainsKey("name") && !string.IsNullOrEmpty(m["name"]) ? m["name"] : "页外笔记.md";
                    string markdown=m.ContainsKey("markdown") ? (m["markdown"] ?? "") : "";
                    using(var d=new SaveFileDialog {Filter="Markdown 文档|*.md",FileName=mdName,OverwritePrompt=true}) {
                        if(d.ShowDialog(this)!=DialogResult.OK) {Send(new {action="cancel"});break;}
                        if(m.ContainsKey("assets") && !string.IsNullOrEmpty(m["assets"])){
                            var items=json.Deserialize<List<ExportAsset>>(m["assets"]);
                            if(items!=null && items.Count>0){
                                string dir=Path.GetDirectoryName(d.FileName);
                                string stem=Path.GetFileNameWithoutExtension(d.FileName);
                                string assetDir=Path.Combine(dir,stem+".assets");
                                string oldDir=Uri.EscapeDataString(Path.GetFileNameWithoutExtension(mdName)).Replace("(","%28").Replace(")","%29");
                                string newDir=Uri.EscapeDataString(stem).Replace("(","%28").Replace(")","%29");
                                markdown=markdown.Replace("![图]("+oldDir+".assets/","![图]("+newDir+".assets/");
                                bool created=false;
                                char[] invalid=Path.GetInvalidFileNameChars();
                                foreach(var item in items){
                                    if(item==null || string.IsNullOrEmpty(item.file) || string.IsNullOrEmpty(item.data)) continue;
                                    if(Path.GetFileName(item.file)!=item.file || item.file.IndexOfAny(invalid)>=0 || item.file=="." || item.file=="..") continue;
                                    if(!created){ Directory.CreateDirectory(assetDir); created=true; }
                                    Atomic(Path.Combine(assetDir,item.file),Convert.FromBase64String(item.data),false);
                                }
                            }
                        }
                        Atomic(d.FileName,new UTF8Encoding(false).GetBytes(markdown),false);
                        Send(new {action="exported",path=d.FileName});
                    }
                    break;
                case "export":
                    if(note==null || Path.GetFileNameWithoutExtension(note)!=m["key"]) throw new IOException("请先选中要导出的论文。");
#if TEST
                    Atomic("tmp/native-export.pdf",Convert.FromBase64String(m["data"]),false);
                    exported=true;
                    Send(new {action="exported",path="native-export.pdf"});
#else
                    using(var d=new SaveFileDialog {Filter="PDF 文档|*.pdf",FileName=Path.GetFileNameWithoutExtension(current)+" - 页外笔记.pdf",OverwritePrompt=true}) {
                        if(d.ShowDialog(this)!=DialogResult.OK) {Send(new {action="cancel"});break;}
                        if(files.Values.Contains(d.FileName,StringComparer.OrdinalIgnoreCase)) throw new IOException("请另存为新文件，保留原论文。");
                        Atomic(d.FileName,Convert.FromBase64String(m["data"]),false);
                        Send(new {action="exported",path=d.FileName});
                    }
#endif
                    break;
                case "close": closing=true; BeginInvoke(new Action(Close));break;
                case "stay": waiting=false;break;
            }
        } catch(Exception ex) {
            Send(new {action="error",op=action,message=ex.Message});
        }
    }
}
