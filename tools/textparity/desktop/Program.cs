// HD판 nestopia_libretro.dll로 대본을 실행하면서, HD판 C# 글자 코드(Hangul/Caption/Dialogue)의
// 프레임별 결과를 JSONL로 낸다. 웹 쪽 test/text/parity.test.ts가 같은 형식으로 비교한다.
// 사용: dotnet run -c Release -p:HdAssets=<HD Assets 폴더> -- <dll> <rom> <script.json> <out.jsonl>
using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;

static class P
{
    [StructLayout(LayoutKind.Sequential)]
    struct Game { public nint path, data; public long length; public nint meta; }

    delegate byte Env(uint n, nint p);
    delegate void Video(nint p, uint w, uint h, long pitch);
    delegate long Audio(nint p, long len);
    delegate short Input(uint port, uint device, uint index, uint id);
    delegate void Poll();
    delegate void Sample(short a, short b);

    static nint lib;
    static T F<T>(string n) where T : Delegate => Marshal.GetDelegateForFunctionPointer<T>(NativeLibrary.GetExport(lib, n));
    delegate void SetEnv(Env e); delegate void SetVideo(Video v); delegate void SetAudio(Audio a);
    delegate void SetSample(Sample s); delegate void SetPoll(Poll p); delegate void SetInput(Input i);
    delegate void Void(); delegate byte Load(ref Game g); delegate nint Mem(int n);

    static nint dir = Marshal.StringToHGlobalAnsi(".");
    static nint zero = Marshal.StringToHGlobalAnsi("0");
    static int[] rgb = new int[61440];
    static int buttons;
    static bool bad;

    static byte Environment(uint n, nint p)
    {
        switch (n)
        {
            case 10: return (byte)(Marshal.ReadInt32(p) == 1 ? 1 : 0);
            case 9: case 31: Marshal.WriteIntPtr(p, dir); return 1;
            case 15:
                if (Marshal.PtrToStringAnsi(Marshal.ReadIntPtr(p)).StartsWith("nestopia_overscan")) { Marshal.WriteIntPtr(p, 8, zero); return 1; }
                Marshal.WriteIntPtr(p, 8, IntPtr.Zero); return 0;
            case 17: Marshal.WriteByte(p, 0); return 1;
        }
        return 0;
    }

    static readonly BindingFlags Priv = BindingFlags.NonPublic | BindingFlags.Instance;
    static T Get<T>(object o, string name) => (T)o.GetType().GetField(name, Priv).GetValue(o);

    static string Ints(int[] a)
    {
        var sb = new StringBuilder("[");
        for (int i = 0; i < a.Length; i++) { if (i > 0) sb.Append(','); sb.Append(a[i]); }
        return sb.Append(']').ToString();
    }

    static int Main(string[] a)
    {
        lib = NativeLibrary.Load(Path.GetFullPath(a[0]));
        Env env = Environment;
        Video video = (p, w, h, pitch) =>
        {
            if (p == IntPtr.Zero) return;
            if (w != 256 || h != 240) { bad = true; return; }
            for (int i = 0; i < 240; i++) Marshal.Copy(p + i * (int)pitch, rgb, i * 256, 256);
            for (int j = 0; j < rgb.Length; j++) rgb[j] |= -16777216;
        };
        Audio audio = (p, n) => n;
        Input input = (port, device, index, id) => (short)((port == 0 && device == 1) ? (id == 256 ? buttons : (buttons >> (int)id) & 1) : 0);
        Poll poll = () => { };
        Sample sample = (x, y) => { };
        F<SetEnv>("retro_set_environment")(env);
        F<SetVideo>("retro_set_video_refresh")(video);
        F<SetSample>("retro_set_audio_sample")(sample);
        F<SetAudio>("retro_set_audio_sample_batch")(audio);
        F<SetPoll>("retro_set_input_poll")(poll);
        F<SetInput>("retro_set_input_state")(input);
        F<Void>("retro_init")();
        var rom = File.ReadAllBytes(a[1]);
        var h = GCHandle.Alloc(rom, GCHandleType.Pinned);
        var g = new Game { path = Marshal.StringToHGlobalAnsi("local.nes"), data = h.AddrOfPinnedObject(), length = rom.Length };
        if (F<Load>("retro_load_game")(ref g) == 0) { Console.Error.WriteLine("게임을 읽지 못했습니다."); return 1; }
        nint mem = F<Mem>("retro_get_memory_data")(2);
        var run = F<Void>("retro_run");

        var dialogue = new Dialogue();
        var caption = new Caption();
        var hangul = new Hangul();
        var script = JsonDocument.Parse(File.ReadAllText(a[2])).RootElement;
        var ram = new byte[2048];
        using var outFile = new StreamWriter(a[3], false, new UTF8Encoding(false));
        outFile.NewLine = "\n";
        int frame = 0, said = 0;
        foreach (var step in script.EnumerateArray())
        {
            int to = step.GetProperty("to").GetInt32();
            buttons = step.GetProperty("buttons").GetInt32();
            for (; frame <= to; frame++)
            {
                run();
                if (bad) { Console.Error.WriteLine("화면 크기 오류"); return 1; }
                Marshal.Copy(mem, ram, 0, 2048);
                bool typing = dialogue.Observe(ram);
                caption.Observe(ram);
                caption.Find(rgb, ram);
                string read = hangul.Read(rgb);
                var sb = new StringBuilder();
                sb.Append("{\"f\":").Append(frame)
                  .Append(",\"t\":").Append(typing ? "true" : "false")
                  .Append(",\"r\":").Append(JsonSerializer.Serialize(read))
                  .Append(",\"m\":").Append(JsonSerializer.Serialize(caption.Message));
                if (caption.Message == "")
                {
                    sb.Append(",\"a\":null,\"p\":null,\"s\":null,\"c\":null,\"cx\":null,\"cy\":null}");
                }
                else
                {
                    said++;
                    var r = Get<Rectangle>(caption, "area");
                    sb.Append(",\"a\":[").Append(r.X).Append(',').Append(r.Y).Append(',').Append(r.Width).Append(',').Append(r.Height).Append(']')
                      .Append(",\"p\":").Append(BitConverter.SingleToInt32Bits(Get<float>(caption, "progress")))
                      .Append(",\"s\":").Append(Get<int>(caption, "shown"))
                      .Append(",\"c\":").Append(Get<int>(caption, "choices"))
                      .Append(",\"cx\":").Append(Ints(Get<int[]>(caption, "choicesX")))
                      .Append(",\"cy\":").Append(Ints(Get<int[]>(caption, "choiceY"))).Append('}');
                }
                outFile.WriteLine(sb.ToString());
            }
        }
        Console.WriteLine($"{frame}프레임 기록, 대사 {said}프레임");
        return 0;
    }
}
