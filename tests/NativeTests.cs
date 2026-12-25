#if TEST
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

partial class Reader {

    static readonly bool resumeRecent = Environment.GetEnvironmentVariable("MARGIN_RECENTTEST")=="resume";
    static readonly bool testRecent = resumeRecent || Environment.GetEnvironmentVariable("MARGIN_RECENTTEST")=="1";
    readonly string root = Path.GetFullPath(testRecent?"tmp/recent-test":"tmp/sandbox");
    void Report(string s) { File.AppendAllText("tmp/native.log",s+Environment.NewLine); }
    static readonly bool testMax = Environment.GetEnvironmentVariable("MARGIN_MAXTEST")=="1";
    bool FitsWorkspace(string step) {
        Rectangle work=Screen.FromHandle(Handle).WorkingArea;
        Rectangle client=RectangleToScreen(ClientRectangle);
        Report(step+" "+WindowState+" client="+client+" work="+work);
        return WindowState==FormWindowState.Maximized && client==work;
    }
    async System.Threading.Tasks.Task WaitRecent(string condition) {
        for(int n=0;n<80;n++){
            await System.Threading.Tasks.Task.Delay(100);
            if(await view.CoreWebView2.ExecuteScriptAsync(condition)=="true")return;
        }
        throw new Exception("Recent test timed out: "+condition);
    }
    async void Smoke() {
        try {
            var w=view.CoreWebView2;
            if(testRecent){
                Environment.ExitCode=1;
                string pinned="document.querySelector('.recentRow.pinned .recent')?.title.endsWith('first.pdf')";
                await WaitRecent("document.querySelectorAll('.recentRow').length===2");
                if(resumeRecent){
                    await WaitRecent(pinned);
                    if(History().Contains(Path.Combine(root,"first.pdf")))throw new Exception("Expected evicted history");
                    Report("Restart after eviction PASS");
                    await w.ExecuteScriptAsync("document.querySelector('.pinRecent').click()");
                    await WaitRecent("!document.querySelector('.recentRow.pinned')");
                    if(!History().First().EndsWith("first.pdf"))throw new Exception("Unpin failed");
                }
                await w.ExecuteScriptAsync("document.querySelector('.pinRecent').click()");
                await WaitRecent(pinned);
                if(!History(true).SequenceEqual(new[]{Path.Combine(root,"first.pdf")}))throw new Exception("Pin failed");
                if(Environment.GetEnvironmentVariable("MARGIN_PIN_SEED")=="1"){
                    for(int i=0;i<10;i++)Remember(Path.Combine(root,"offline-"+i+".pdf"));
                    Remember(Path.Combine(root,"second.pdf"));
                    Report("Pin saved PASS");
                } else {
                    await w.ExecuteScriptAsync("document.querySelector('.removeRecent').click()");
                    await WaitRecent("document.querySelectorAll('.recentRow').length===1 && !document.querySelector('#home').hidden");
                    if(History(true).Count!=0 || !History().SequenceEqual(new[]{Path.Combine(root,"second.pdf")}) || tabs.Count!=0)
                        throw new Exception("Remove recent failed");
                    Report("Remove pinned recent PASS");
                }
                Environment.ExitCode=0;
                closing=true;Close();return;
            }
            if(Environment.GetEnvironmentVariable("MARGIN_MULTITEST")=="1"){
                for(int step=0;step<80;step++){
                    await System.Threading.Tasks.Task.Delay(200);
                    if(await w.ExecuteScriptAsync("document.querySelectorAll('.paperTab').length===3 && !!document.querySelector('.sheet canvas') && document.querySelector('#busy').hidden")!="true")continue;
                    Report("multiwindow test "+await w.ExecuteScriptAsync("Array.from(document.querySelectorAll('.paperName'),b=>b.textContent)"));
                    await w.ExecuteScriptAsync("document.querySelector('.paperTab .paperName').click()");
                    await System.Threading.Tasks.Task.Delay(400);
                    Report("activated "+Text);
                    Close();return;
                }
                Report("tabs timeout "+Text);
                closing=true;Close();return;
            }
            for(int n=0;n<70;n++){
                await System.Threading.Tasks.Task.Delay(200);
                string state=await w.ExecuteScriptAsync("document.querySelector('.sheet canvas')?'ok':document.body.innerText.slice(-180)");
                if(n%10==0)Report(state);
                if(state!="\"ok\"")continue;
                Report("rendered");
                if(testMax){
                    bool ok=FitsWorkspace("startup");
                    for(int i=0;i<2;i++){
                        await w.ExecuteScriptAsync("document.querySelector('#winMax').click()");
                        await System.Threading.Tasks.Task.Delay(300);
                        ok &= WindowState==FormWindowState.Normal;
                        await w.ExecuteScriptAsync("document.querySelector('#winMax').click()");
                        await System.Threading.Tasks.Task.Delay(300);
                        ok &= FitsWorkspace("toggle");
                    }
                    string controls=await w.ExecuteScriptAsync("['#zoomLock','.modes'].every(s=>{const r=document.querySelector(s).getBoundingClientRect();return r.height>0&&r.bottom<=innerHeight&&r.right<=innerWidth})");
                    Report("bottom controls "+controls);
                    ok &= controls=="true";
                    Report(ok?"Maximize PASS":"Maximize FAIL");
                    Environment.ExitCode=ok?0:1;
                    closing=true;Close();return;
                }
                await System.Threading.Tasks.Task.Delay(450);
                using(var f=File.Create("tmp/native.png")) await w.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,f);
                if(await w.ExecuteScriptAsync("document.querySelector('#items').textContent.includes('native-roundtrip')")=="true"){
                    Report("restored");
                    if(Environment.GetEnvironmentVariable("MARGIN_STORAGE")=="1"){
                        if(Notes!=Path.GetFullPath("tmp/自定义笔记"))throw new Exception("location not restored");
                        if(!ChangeLocation(DefaultNotes,false,c=>true) || !File.Exists(note)) throw new Exception("reset failed");
                        Report("location reset OK");
                    }
                    await w.ExecuteScriptAsync("document.querySelector('#tail .solid').click();document.querySelector('dialog .solid').click()");
                    for(int step=0;step<60;step++){
                        await System.Threading.Tasks.Task.Delay(180);
                        if(exported)break;
                    }
                    Report(exported?"export OK":await w.ExecuteScriptAsync("document.body.innerText.slice(-120)"));
                    await w.ExecuteScriptAsync("document.querySelector('.windowControls button:last-child').click()");return;
                }
                Report(await w.ExecuteScriptAsync(@"(()=>{
                 let v=document.querySelector('#view');
                 if(!document.querySelector('#editor').classList.contains('noteMode'))document.querySelector('#noteModeBtn').click();
                 v.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,clientX:850,clientY:360}));
                 let a=document.querySelector('textarea');a.value='native-roundtrip 测试';a.dispatchEvent(new Event('input'));
                 window.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true}));
                 return a.value;
                })()"));
                await System.Threading.Tasks.Task.Delay(1300);
                Report(File.Exists(note)?"saved":"no-save");
                if(Environment.GetEnvironmentVariable("MARGIN_STORAGE")=="1"){
                    string old=note, dest=Path.GetFullPath("tmp/自定义笔记");
                    Directory.CreateDirectory(dest);
                    string target=Path.Combine(dest,Path.GetFileName(note));
                    File.Copy(old,old+".bak",true);
                    File.WriteAllText(target,"conflict");
                    if(ChangeLocation(dest,false,c=>false)||note!=old||File.ReadAllText(target)!="conflict")throw new Exception("cancel");
                    if(!ChangeLocation(dest,false,c=>true)||note!=target||!File.Exists(target+".bak")||
                        File.ReadAllText(old)!=File.ReadAllText(target))throw new Exception("copy");
                    if(!Directory.GetDirectories(dest,"PaperSide-backup-*").Any())throw new Exception("backup");
                    Atomic(note,Encoding.UTF8.GetBytes(File.ReadAllText(note)+" "),false);
                    if(File.ReadAllText(old)==File.ReadAllText(note))throw new Exception("old changed");
                    Report("location copy OK");
                }
                Close();return;
            }
        } catch(Exception ex){Report(ex.ToString());}
        closing=true;Close();
    }
    bool exported;
}
#endif
