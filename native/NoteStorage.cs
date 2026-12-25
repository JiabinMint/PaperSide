using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Windows.Forms;

partial class Reader {
    string Notes;
    string DefaultNotes { get { return Path.Combine(root, "Notes"); } }
    string LocationFile { get { return Path.Combine(root, "notes-location.txt"); } }

    static bool SameDirectory(string a, string b) {
        return String.Equals(Path.GetFullPath(a).TrimEnd('\\'), Path.GetFullPath(b).TrimEnd('\\'),
            StringComparison.OrdinalIgnoreCase);
    }

    void LoadLocation() {
        Directory.CreateDirectory(root);
        Notes = DefaultNotes;
        if (File.Exists(LocationFile)) {
            var saved=File.ReadAllText(LocationFile);
            if(!String.IsNullOrEmpty(saved)) Notes=saved;
        }
        if (SameDirectory(Notes, DefaultNotes)) Directory.CreateDirectory(Notes);
    }

    void ShowLocation(string message = "") {
        Send(new { action="noteLocation", path=Notes, isDefault=SameDirectory(Notes, DefaultNotes),
            available=Directory.Exists(Notes), message });
    }

    static FileStream LockNote(string path) {
        return new FileStream(path+".lock", FileMode.OpenOrCreate, FileAccess.ReadWrite,
            FileShare.None, 1, FileOptions.DeleteOnClose);
    }

    void PickLocation(bool reset) {
        var target = DefaultNotes;
        if (!reset) {
            using (var dialog = new FolderBrowserDialog {
                Description="选择专门存放页外笔记的文件夹", SelectedPath=Notes, ShowNewFolderButton=true
            }) {
                if (dialog.ShowDialog(this)!=DialogResult.OK) return;
                target=dialog.SelectedPath;
            }
        }
        if (SameDirectory(Notes,target)) { ShowLocation(); return; }
        bool missing=!Directory.Exists(Notes);
        if (missing && tabs.Count!=0) throw new IOException("请先重新连接原笔记目录，再更改位置。");
        string prompt=missing ? "原目录不可用，无法复制旧笔记。确定仅切换目录吗？"
            : "将现有笔记和备份复制到下方目录，并立即切换自动保存位置。原文件会保留。";
        if (MessageBox.Show(this,prompt+"\n\n"+target,"更改笔记目录",
            MessageBoxButtons.OKCancel,MessageBoxIcon.Information,MessageBoxDefaultButton.Button2)!=DialogResult.OK) return;
        bool changed=ChangeLocation(target,missing, count => MessageBox.Show(this,
            "目标目录有 "+count+" 个同名文件内容不同。将目标中的这些文件备份到独立文件夹，再以当前笔记为准。继续吗？",
            "笔记冲突",MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)==DialogResult.Yes);
        if (changed) ShowLocation(missing ? "已切换，原目录不可用，未复制旧笔记。" : "已切换目录，原有笔记保留在原处。");
    }

    // Keep the old leases until the new directory and persistent preference are ready.
    bool ChangeLocation(string target, bool missing, Func<int,bool> confirm) {
        if (SameDirectory(target,Notes)) return false;
        Directory.CreateDirectory(target);
        using (var probe = new FileStream(Path.Combine(target,Guid.NewGuid().ToString("N")+".tmp"),
            FileMode.CreateNew,FileAccess.Write,FileShare.None,1,FileOptions.DeleteOnClose)) probe.WriteByte(1);
        var leases=new Dictionary<string,FileStream>();
        var added=new List<string>();
        var replaced=new Dictionary<string,string>();
        bool committed=false;
        try {
            var names = missing ? new string[0] : Directory.GetFiles(Notes,"*.json*")
                .Select(p=>Path.GetFileName(p)).Where(n=>Regex.IsMatch(n,@"^[A-Fa-f0-9]{64}\.json(\.bak)?$")).ToArray();
            var ids=new HashSet<string>(names.Select(n=>n.Substring(0,64)),StringComparer.OrdinalIgnoreCase);
            ids.UnionWith(tabs.Keys);
            foreach(var id in ids) leases.Add(id,LockNote(Path.Combine(target,id+".json")));
            foreach(var tab in tabs.Values) {
                if(!File.Exists(tab.Note) && File.Exists(Path.Combine(target,Path.GetFileName(tab.Note))))
                    throw new IOException("目标中已有当前论文的笔记，请关闭该论文后再切换。");
            }
            var conflicts=new List<string>();
            var fresh=new List<string>();
            foreach(var name in names) {
                string dst=Path.Combine(target,name);
                if(!File.Exists(dst)) fresh.Add(name);
                else if(!File.ReadAllBytes(Path.Combine(Notes,name)).SequenceEqual(File.ReadAllBytes(dst))) conflicts.Add(name);
            }
            if(conflicts.Count>0 && !confirm(conflicts.Count)) return false;
            var archive=Path.Combine(target,"PaperSide-backup-"+DateTime.Now.ToString("yyyyMMdd-HHmmss")+"-"+Guid.NewGuid().ToString("N").Substring(0,6));
            if(conflicts.Count>0) Directory.CreateDirectory(archive);
            foreach(var name in fresh.Concat(conflicts)) {
                string dst=Path.Combine(target,name), tmp=dst+"."+Guid.NewGuid().ToString("N")+".tmp";
                try {
                    File.Copy(Path.Combine(Notes,name),tmp);
                    if(File.Exists(dst)) {
                        if(!conflicts.Contains(name)) throw new IOException("目标目录内容已变化，请重试。");
                        var backup=Path.Combine(archive,name);
                        File.Replace(tmp,dst,backup);
                        replaced.Add(dst,backup);
                    } else {
                        File.Move(tmp,dst);
                        added.Add(dst);
                    }
                } finally { if(File.Exists(tmp)) File.Delete(tmp); }
            }
            Atomic(LocationFile,Encoding.UTF8.GetBytes(SameDirectory(target,DefaultNotes) ? "" : target),false);
            committed=true;
            Notes=target;
            foreach(var pair in tabs) {
                var tab=pair.Value;
                var old=tab.Lease;
                tab.Note=Path.Combine(target,pair.Key+".json");
                tab.Lease=leases[pair.Key];
                leases.Remove(pair.Key);
                if(current==tab.Path) note=tab.Note;
                old.Dispose();
            }
            return true;
        } finally {
            foreach(var lease in leases.Values) lease.Dispose();
            if(!committed) {
                foreach(var pair in replaced) File.Replace(pair.Value,pair.Key,null);
                foreach(var file in added) File.Delete(file);
            }
        }
    }
}