using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;

// A layered, click-through surface. Never create a second reader or take focus while dragging.
sealed class TabGhost : Form {
    readonly string title;
    readonly Bitmap page;
    readonly float scale;
    bool expanded, merging;
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams {
        get {
            var cp=base.CreateParams;
            cp.ExStyle |= 0x08000000 | 0x00080000 | 0x80 | 0x20; // no activate, layered, tool window, transparent
            return cp;
        }
    }
    public TabGhost(string name,string jpeg,float dpiScale) {
        title=name;
        scale=dpiScale;
        FormBorderStyle=FormBorderStyle.None;
        ShowInTaskbar=false;
        StartPosition=FormStartPosition.Manual;
        AutoScaleMode=AutoScaleMode.None;
        DoubleBuffered=true;
        TopMost=true;
        BackColor=Color.FromArgb(222,232,233);
        if(!String.IsNullOrEmpty(jpeg) && jpeg.Length<1000000){
            try {
                using(var stream=new MemoryStream(Convert.FromBase64String(jpeg)))
                using(var img=Image.FromStream(stream))page=new Bitmap(img);
            } catch(ArgumentException){} catch(FormatException){}
        }
    }
    int Px(int n){return (int)Math.Round(n*scale);}
    public static Rectangle Placement(Point p) {
        var area=Screen.FromPoint(p).WorkingArea;
        int w=Math.Max(840,Math.Min(1120,area.Width*3/4));
        int h=Math.Max(560,Math.Min(840,area.Height*4/5));
        // Keep the title reachable, but let the sheet slide past the edges as the pointer moves.
        int x=Math.Max(area.Left-w/3,Math.Min(p.X-w/3,area.Right-w/3));
        int y=Math.Max(area.Top,Math.Min(p.Y-32,area.Bottom-100));
        return new Rectangle(x,y,w,h);
    }
    public void Follow(Point p,bool detach,bool merge) {
        var bounds=detach ? Placement(p) : new Rectangle(p.X+14,p.Y+16,Px(290),Px(44));
        if(!Visible || expanded!=detach || merging!=merge){
            expanded=detach;
            merging=merge;
            Opacity=expanded ? 0.64 : 0.88;
            Invalidate();
        }
        if(Bounds!=bounds)Bounds=bounds;
        if(!Visible)Show();
    }
    protected override void OnPaint(PaintEventArgs e) {
        var g=e.Graphics;
        int w=ClientSize.Width,h=ClientSize.Height;
        int bar=expanded?Px(54):h;
        using(var teal=new SolidBrush(Color.FromArgb(15,115,106)))
        using(var border=new Pen(teal,2))
        using(var font=new Font("Microsoft YaHei UI",10,FontStyle.Regular)){
            g.FillRectangle(Brushes.White,0,0,w,bar);
            g.FillRectangle(teal,Px(14),(bar-Px(20))/2,Px(4),Px(20));
            var flags=TextFormatFlags.VerticalCenter|TextFormatFlags.SingleLine|TextFormatFlags.EndEllipsis|TextFormatFlags.NoPrefix;
            TextRenderer.DrawText(g,title,font,new Rectangle(Px(25),0,w-Px(expanded?190:38),bar),
                Color.FromArgb(22,47,54),flags);
            if(expanded){
                TextRenderer.DrawText(g,"松开以新建窗口",font,new Rectangle(w-Px(160),0,Px(144),bar),
                    teal.Color,flags|TextFormatFlags.Right);
                int pw=Math.Min(w-Px(64),(int)(h*0.87)),left=(w-pw)/2,top=bar+Px(18);
                g.FillRectangle(Brushes.White,left,top,pw,h-top);
                if(page!=null){
                    int ph=(int)(pw*(double)page.Height/page.Width);
                    g.DrawImage(page,left,top,pw,ph);
                } else {
                    for(int i=0;top+Px(50+i*20)<h;i++)
                        g.FillRectangle(Brushes.Gainsboro,left+pw/10,top+Px(50+i*20),pw*(i%7==0?5:8)/10,Px(i==0?9:4));
                }
            }
            if(merging)g.FillRectangle(teal,0,h-Px(4),w,Px(4));
            g.DrawRectangle(border,1,1,w-2,h-2);
        }
    }
    protected override void Dispose(bool disposing) {
        if(disposing && page!=null)page.Dispose();
        base.Dispose(disposing);
    }
}