# La main et les yeux de quelqu'un devant son PC : les touches, la souris, les fenêtres, l'écran.
# Un ordre par ligne, une réponse par ligne.
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
[Console]::InputEncoding = New-Object Text.UTF8Encoding $false
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System; using System.Collections.Generic; using System.Diagnostics; using System.Drawing; using System.Drawing.Drawing2D; using System.Drawing.Imaging;
using System.Runtime.InteropServices; using System.Text; using System.Threading;
public static class Pc {
  [StructLayout(LayoutKind.Sequential)] struct R { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] struct Touche_ { public ushort vk, scan; public uint etat, quand; public IntPtr plus; }
  [StructLayout(LayoutKind.Explicit, Size = 40)] struct Geste { [FieldOffset(0)] public uint sorte; [FieldOffset(8)] public Touche_ t; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Mode {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string nom; public short v1, v2, taille, plus; public int champs;
    public int x, y, o1, o2; public short c1, c2, c3, c4, c5; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string forme;
    public short dpi; public int bits, l, h, f1, hz, a, b, c, d, e, f, g, i; }
  delegate bool F(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(F f, IntPtr p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int l, int t, uint f);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, Geste[] g, int taille);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, int x, int y, int d, UIntPtr e);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettings(string n, int i, ref Mode m);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettings(ref Mode m, int f);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
  [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr d);
  [DllImport("gdi32.dll")] static extern uint GetPixel(IntPtr d, int x, int y);

  static void Chaque(Action<IntPtr, string, uint> f) {
    EnumWindows(delegate(IntPtr h, IntPtr p) { var s = new StringBuilder(200); GetWindowText(h, s, 200); uint q; GetWindowThreadProcessId(h, out q); f(h, s.ToString(), q); return true; }, IntPtr.Zero);
  }
  static IntPtr Celle(string titre) {
    var ids = Ids(); IntPtr x = IntPtr.Zero;
    Chaque(delegate(IntPtr h, string t, uint q) { if (x == IntPtr.Zero && t == titre && ids.Contains(q)) x = h; });
    return x;
  }
  static HashSet<uint> Ids() { var ids = new HashSet<uint>(); foreach (var p in Process.GetProcessesByName("Carnet")) ids.Add((uint)p.Id); return ids; }
  /// Les fenêtres du carnet, comme Windows les voit.
  public static string Fenetres() {
    var ids = Ids(); var s = new List<string>(); var devant = GetForegroundWindow();
    Chaque(delegate(IntPtr h, string t, uint q) {
      if (!ids.Contains(q) || (t != "Carnet" && t != "Note")) return;
      R r; GetWindowRect(h, out r);
      if (r.r - r.l < 100) return;
      s.Add(String.Format("{{\"titre\":\"{0}\",\"visible\":{1},\"devant\":{2},\"plein\":{3},\"x\":{4},\"y\":{5},\"l\":{6},\"h\":{7}}}", t, IsWindowVisible(h) ? "true" : "false", h == devant ? "true" : "false", IsZoomed(h) ? "true" : "false", r.l, r.t, r.r - r.l, r.b - r.t));
    });
    return "[" + String.Join(",", s.ToArray()) + "]";
  }
  static Geste G(ushort vk, ushort scan, uint etat) { var g = new Geste(); g.sorte = 1; g.t.vk = vk; g.t.scan = scan; g.t.etat = etat; return g; }
  static void Envoie(List<Geste> l) { foreach (var g in l) { SendInput(1, new Geste[] { g }, 40); Thread.Sleep(2); } }
  /// « Alt+N », « Entrée »…
  public static string Touche(string t) {
    var vk = new Dictionary<string, ushort> { { "Alt", 0x12 }, { "Ctrl", 0x11 }, { "Maj", 0x10 }, { "Entree", 0x0D }, { "Echap", 0x1B }, { "F11", 0x7A }, { "Tab", 9 } };
    var m = new List<ushort>(); foreach (var k in t.Split('+')) m.Add(vk.ContainsKey(k) ? vk[k] : (ushort)k[0]);
    var l = new List<Geste>(); foreach (var k in m) l.Add(G(k, 0, 0)); m.Reverse(); foreach (var k in m) l.Add(G(k, 0, 2)); Envoie(l); return "1";
  }
  public static string Tape(string texte) { var l = new List<Geste>(); foreach (var c in texte) { l.Add(G(0, c, 4)); l.Add(G(0, c, 6)); } Envoie(l); return "1"; }
  public static string Clic(int x, int y) { SetCursorPos(x, y); Thread.Sleep(60); mouse_event(2, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(40); mouse_event(4, 0, 0, 0, UIntPtr.Zero); return "1"; }
  public static string Souris(int x, int y) { SetCursorPos(x, y); return "1"; }
  public static string Ferme(string titre) { return PostMessage(Celle(titre), 0x10, IntPtr.Zero, IntPtr.Zero) ? "1" : "0"; }
  public static string Place(string titre, int x, int y, int l, int h) { var f = Celle(titre); ShowWindow(f, 9); return SetWindowPos(f, IntPtr.Zero, x, y, l, h, 4) ? "1" : "0"; }
  public static string Grand(string titre) { ShowWindow(Celle(titre), 3); return "1"; }
  /// La lumière d'un point de l'écran, de 0 à 255.
  public static string Clair(int x, int y) { var d = GetDC(IntPtr.Zero); uint c = GetPixel(d, x, y); ReleaseDC(IntPtr.Zero, d); return (((c & 255) + (c >> 8 & 255) + (c >> 16 & 255)) / 3).ToString(); }
  /// Le poids du carnet : lui, puis lui et ses pages ; et le temps de calcul depuis son lancement.
  public static string Poids() {
    long lui = 0, tout = 0; double cpu = 0; int n = 0;
    foreach (var nom in new string[] { "Carnet", "msedgewebview2" }) foreach (var p in Process.GetProcessesByName(nom)) try {
      if (nom == "Carnet") { n++; lui += p.PrivateMemorySize64; }
      tout += p.PrivateMemorySize64; cpu += p.TotalProcessorTime.TotalMilliseconds;
    } catch (Exception) { }
    return String.Format(System.Globalization.CultureInfo.InvariantCulture, "{{\"n\":{0},\"mo\":{1},\"tout\":{2},\"cpu\":{3}}}", n, lui >> 20, tout >> 20, (long)cpu);
  }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string c, string t);
  /// Un clic sur l'icône près de l'heure, où que Windows l'ait rangée.
  public static string Icone(int message) { return PostMessage(FindWindow("tray_icon_app", null), 6002, IntPtr.Zero, (IntPtr)message) ? "1" : "0"; }
  /// Le bouton de droite de l'installateur : « Suivant », « Installer », « Fermer ».
  public static string Suivant() {
    IntPtr x = IntPtr.Zero; Chaque(delegate(IntPtr h, string t, uint q) { if (x == IntPtr.Zero && t != "Carnet" && t.Contains("Carnet") && Ids().Contains(q) && IsWindowVisible(h)) x = h; });
    return x != IntPtr.Zero && PostMessage(x, 0x111, (IntPtr)1, IntPtr.Zero) ? "1" : "0";
  }
  public static string Menu() { var m = FindWindow("#32768", null); return m != IntPtr.Zero && IsWindowVisible(m) ? "1" : "0"; }
  public static string Ecran(int l, int h) {
    var m = new Mode(); m.taille = (short)Marshal.SizeOf(typeof(Mode)); EnumDisplaySettings(null, -1, ref m); m.l = l; m.h = h; m.champs = 0x180000;
    int r = ChangeDisplaySettings(ref m, 0); Thread.Sleep(1500); return String.Format("{{\"code\":{0},\"l\":{1},\"h\":{2}}}", r, GetSystemMetrics(0), GetSystemMetrics(1));
  }
  /// L'écran tel qu'il est, un peu réduit.
  public static string Photo(string f, int large) {
    int l = GetSystemMetrics(0), h = GetSystemMetrics(1);
    using (var b = new Bitmap(l, h)) using (var g = Graphics.FromImage(b)) {
      g.CopyFromScreen(0, 0, 0, 0, b.Size);
      int l2 = Math.Min(l, large), h2 = h * l2 / l;
      using (var p = new Bitmap(l2, h2)) using (var q = Graphics.FromImage(p)) {
        q.InterpolationMode = InterpolationMode.HighQualityBicubic; q.DrawImage(b, new Rectangle(0, 0, l2, h2));
        var o = new EncoderParameters(1); o.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 74L);
        foreach (var c in ImageCodecInfo.GetImageEncoders()) if (c.MimeType == "image/jpeg") p.Save(f, c, o);
      }
    }
    return "1";
  }
  /// Une photo comme en font les téléphones : couchée, avec l'indication de la redresser. Le navigateur ne sait pas lire ce genre-là.
  public static string Tiff(string f) {
    using (var b = new Bitmap(600, 400)) {
      using (var g = Graphics.FromImage(b)) { g.Clear(Color.FromArgb(30, 90, 190)); g.FillRectangle(Brushes.OrangeRed, 0, 0, 200, 400); }
      var p = (PropertyItem)System.Runtime.Serialization.FormatterServices.GetUninitializedObject(typeof(PropertyItem)); p.Id = 0x112; p.Type = 3; p.Len = 2; p.Value = new byte[] { 6, 0 }; b.SetPropertyItem(p);
      b.Save(f, ImageFormat.Tiff);
    }
    return "1";
  }
}
"@
"pret"
while ($null -ne ($ligne = [Console]::In.ReadLine())) {
  $o = $ligne | ConvertFrom-Json
  try { $r = [Pc]::($o.quoi).Invoke([object[]]@($o.avec)); [Console]::Out.WriteLine("=" + $r) }
  catch { [Console]::Out.WriteLine("!" + ($_.Exception.Message -replace "\s+", " ")) }
}
