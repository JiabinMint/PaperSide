using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

partial class Reader {
    // Readers share the UI thread, the note index and one session file.
    static readonly List<Reader> windows=new List<Reader>();
    readonly bool detached;
    List<string> sessionPaths=new List<string>();
    string sessionActive="";
    string WindowId { get { return Handle.ToString(); } }
    void SaveWindows(List<string> paths,string active) {
        sessionPaths=paths;
        sessionActive=active;
        var all=windows.SelectMany(r=>r.sessionPaths).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        var session=new SessionData { paths=all, activePath=String.IsNullOrEmpty(active)
            ? windows.Select(r=>r.sessionActive).FirstOrDefault(all.Contains) : active };
        Atomic(SessionFile,new UTF8Encoding(false).GetBytes(json.Serialize(session)),false);
    }
    static void UpdateWindows() {
        foreach(var r in windows.Where(r=>r.ready && !r.closing))
            r.Send(new {action="readers",others=windows.Where(o=>o!=r && o.ready && !o.closing)
                .Select(o=>new {id=o.WindowId,title=Path.GetFileName(o.current) ?? "页外"}).ToArray()});
    }
    void WindowClosed() {
        windows.Remove(this);
        EndTabDrag();
        if(arrival!=null) CancelArrival();
        foreach(var r in windows.Where(r=>r.arrival!=null && r.arrival.Source==this).ToArray())
            r.CancelArrival();
        UpdateWindows();
    }

    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point p);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h,uint kind);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    Timer dragTimer;
    Reader hint;
    TabGhost ghost;
    string dropId;
    Rectangle dropBounds;
    void EndTabDrag() {
        if(dragTimer!=null)dragTimer.Dispose();
        dragTimer=null;
        if(ghost!=null)ghost.Dispose();
        ghost=null;
        if(hint!=null && windows.Contains(hint)) hint.Send(new {action="dropHint",text=""});
        hint=null;
    }
    // Native tracking keeps working outside the source WebView and across monitors.
    void StartTabDrag(string key,bool multiple,string name,string preview) {
        EndTabDrag();
        float scale;
        using(var g=CreateGraphics())scale=g.DpiY/96f;
        ghost=new TabGhost(name,preview,scale);
        dragTimer=new Timer { Interval=16 };
        dragTimer.Tick+=(s,e)=>{
            if(GetAsyncKeyState(27)<0 || closing){EndTabDrag();return;}
            Point p=Cursor.Position;
            IntPtr rootHandle=GetAncestor(WindowFromPoint(p),2);
            int button=SystemInformation.MouseButtonsSwapped?2:1;
            TrackTabDrag(key,multiple,p,rootHandle,scale,GetAsyncKeyState(button)<0);
        };
        dragTimer.Start();
    }
    void TrackTabDrag(string key,bool multiple,Point p,IntPtr rootHandle,float scale,bool held) {
        var target=windows.FirstOrDefault(r=>r!=this && r.ready && !r.closing &&
            r.Enabled && r.Handle==rootHandle);
        bool detach=target==null && multiple &&
            (!Bounds.Contains(p) || PointToClient(p).Y>150*scale);
        var next=target ?? (detach ? this : null);
        if(next!=hint){
            if(hint!=null && windows.Contains(hint))hint.Send(new {action="dropHint",text=""});
            hint=next;
            if(target!=null)target.Send(new {action="dropHint",text="松开后合并到此窗口"});
        }
        if(held){
            if(ghost!=null)ghost.Follow(p,detach,target!=null);
            return;
        }
        dropId=Guid.NewGuid().ToString("N");
        dropBounds=TabGhost.Placement(p);
        EndTabDrag();
        if(next!=null)Send(new {action="moveRequest",key,target=detach?"":target.WindowId,drop=dropId});
    }

    class Arrival {
        public Reader Source;
        public string Key,Url,State;
        public bool NewWindow,Lazy;
    }
    Arrival arrival;
    void MoveTab(Dictionary<string,string> m) {
        string key=m["key"];
        bool lazy=!tabs.ContainsKey(key);
        Reader dest=null;
        try {
            if(lazy){
                string path=m["path"];
                if(!sessionPaths.Contains(path) || KeyFor(path)!=key)throw new IOException("请先打开这篇论文再移动。");
                Open(path,false,true);
            }
            if(!File.Exists(tabs[key].Path))throw new IOException("找不到原 PDF，已保留原标签。");
            bool create=m["target"]=="";
            if(create){
                dest=new Reader(new string[0],true);
#if !TEST
                dest.WindowState=FormWindowState.Normal;
                dest.StartPosition=FormStartPosition.Manual;
                dest.Bounds=m.ContainsKey("drop") && m["drop"]==dropId
                    ? dropBounds : TabGhost.Placement(Cursor.Position);
#endif
            } else {
                dest=windows.FirstOrDefault(r=>r!=this && r.ready && !r.closing && r.WindowId==m["target"]);
                if(dest==null || dest.arrival!=null || !dest.Enabled)
                    throw new IOException("目标窗口暂不可用，请稍后再试。");
            }
            dest.arrival=new Arrival {Source=this,Key=key,NewWindow=create,Lazy=lazy,State=m["state"]};
            if(create)dest.Show();
            else dest.PrepareArrival();
        } catch(Exception ex) {
            if(dest!=null && dest.arrival!=null && dest.arrival.Source==this)dest.CancelArrival();
            else {
                if(lazy)Release(key);
                Send(new {action="moveResult",ok=false,message=ex.Message});
            }
        }
    }
    void PrepareArrival() {
        try {
            var a=arrival;
            var file=a.Source.tabs[a.Key];
            a.Url=Supply(file.Path);
            var state=a.Lazy && File.Exists(file.Note)?File.ReadAllText(file.Note):a.State;
            Send(new {action="receiveTab",key=a.Key,url=a.Url,path=file.Path,name=Path.GetFileName(file.Path),state});
        } catch { CancelArrival(); }
    }
    // Keep the original lease until PDF.js has loaded the document successfully.
    void AcceptArrival() {
        var a=arrival;
        var src=a.Source;
        var file=src.tabs[a.Key];
        src.files.Remove(file.Url);
        src.tabs.Remove(a.Key);
        if(src.note==file.Note){src.note=null;src.current=null;}
        file.Url=a.Url;
        tabs.Add(a.Key,file);
        arrival=null;
        src.Send(new {action="moveResult",ok=true});
        if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
        Activate();
    }
    void CancelArrival() {
        var a=arrival;
        arrival=null;
        if(a.Url!=null)files.Remove(a.Url);
        if(a.Lazy && windows.Contains(a.Source))a.Source.Release(a.Key);
        if(windows.Contains(a.Source) && a.Source.ready)a.Source.Send(new {action="moveResult",ok=false,message="未能载入论文，已保留原标签。"});
        if(a.NewWindow && windows.Contains(this) && tabs.Count==0){
            closing=true;
            BeginInvoke(new Action(Close));
        }
    }
}
