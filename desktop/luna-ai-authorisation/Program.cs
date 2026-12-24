using System.Diagnostics;
using System.Drawing;
using System.Net;
using System.Net.Sockets;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Luna.Authorisation;

internal static class Program
{
    [STAThread]
    static int Main(string[] args)
    {
        if (args.SequenceEqual(new[]{"--self-test"})) return SelfTest();
        if (args.Length != 0) return 2;
        ApplicationConfiguration.Initialize();
        Application.Run(new SetupForm());
        return 0;
    }

    internal static string B64(byte[] value) => Convert.ToBase64String(value).TrimEnd('=').Replace('+','-').Replace('/','_');
    internal static string Challenge(string verifier) => B64(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));

    internal static string? CallbackCode(string target, string state)
    {
        if (!target.StartsWith("/callback?", StringComparison.Ordinal)) return null;
        var fields = new Dictionary<string,string>(StringComparer.Ordinal);
        foreach (var field in target[10..].Split('&'))
        {
            var pair = field.Split('=',2);
            if (pair.Length != 2 || !fields.TryAdd(Uri.UnescapeDataString(pair[0]), Uri.UnescapeDataString(pair[1]))) return null;
        }
        if (fields.ContainsKey("error") || !fields.TryGetValue("state", out var received) || !CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(received), Encoding.UTF8.GetBytes(state))) return null;
        return fields.TryGetValue("code", out var code) && code.Length is >0 and <=4096 ? code : null;
    }

    internal static int SelfTest()
    {
        try
        {
            if (Challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk") != "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM") return 1;
            if (CallbackCode("/callback?state=s&code=abc","s") != "abc") return 2;
            if (CallbackCode("/callback?state=x&code=abc","s") != null) return 3;
            if (CallbackCode("/callback?state=s&state=x&code=abc","s") != null) return 4;
            if (CallbackCode("/other?state=s&code=abc","s") != null) return 5;
            var value = RandomNumberGenerator.GetBytes(32);
            var encrypted = ProtectedData.Protect(value,null,DataProtectionScope.CurrentUser);
            if (!ProtectedData.Unprotect(encrypted,null,DataProtectionScope.CurrentUser).SequenceEqual(value)) return 6;
            return 0;
        }
        catch { return 9; }
    }

    internal static async Task<string> Authorise(CancellationToken cancellation)
    {
        var verifier = B64(RandomNumberGenerator.GetBytes(32));
        var state = B64(RandomNumberGenerator.GetBytes(32));
        var listener = new TcpListener(IPAddress.Loopback,0);
        listener.Start(4);
        try
        {
            var port = ((IPEndPoint)listener.LocalEndpoint).Port;
            var callback = $"http://127.0.0.1:{port}/callback";
            var url = "https://openrouter.ai/auth?callback_url="+Uri.EscapeDataString(callback)
                +"&code_challenge="+Challenge(verifier)+"&code_challenge_method=S256&state="+state
                +"&key_label="+Uri.EscapeDataString("Luna AI Feature Authorisation DEV preview")+"&expiration=1-day";
            Process.Start(new ProcessStartInfo(url){UseShellExecute=true});
            while (true)
            {
                using var client = await listener.AcceptTcpClientAsync(cancellation);
                using var readTimeout = CancellationTokenSource.CreateLinkedTokenSource(cancellation);
                readTimeout.CancelAfter(TimeSpan.FromSeconds(5));
                using var stream = client.GetStream();
                string? code = null;
                try
                {
                    var buffer = new byte[8192];
                    int used = 0;
                    while (used < buffer.Length)
                    {
                        int n = await stream.ReadAsync(buffer.AsMemory(used,1), readTimeout.Token);
                        if (n == 0) break;
                        used += n;
                        if (used >= 4 && buffer[used-4]==13 && buffer[used-3]==10 && buffer[used-2]==13 && buffer[used-1]==10) break;
                    }
                    var request = Encoding.ASCII.GetString(buffer,0,used).Split("\r\n",StringSplitOptions.None);
                    var line = request[0].Split(' ');
                    if (line.Length==3 && line[0]=="GET" && request.Any(x=>x.Equals($"Host: 127.0.0.1:{port}",StringComparison.OrdinalIgnoreCase)))
                        code = CallbackCode(line[1],state);
                    var message = code is null ? "No authorisation received. Return to Luna." : "Approval received. Return to Luna to see the result.";
                    var payload = Encoding.UTF8.GetBytes(message);
                    var header = Encoding.ASCII.GetBytes("HTTP/1.1 "+(code is null?"400 Bad Request":"200 OK")+"\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\nContent-Length: "+payload.Length+"\r\n\r\n");
                    await stream.WriteAsync(header,readTimeout.Token);
                    await stream.WriteAsync(payload,readTimeout.Token);
                }
                catch (OperationCanceledException) when (!cancellation.IsCancellationRequested) { continue; }
                catch (IOException) { continue; }
                if (code is null) continue;
                using var http = new HttpClient(new HttpClientHandler{AllowAutoRedirect=false}){Timeout=TimeSpan.FromSeconds(20)};
                using var response = await http.PostAsJsonAsync("https://openrouter.ai/api/v1/auth/keys",new {code,code_verifier=verifier,code_challenge_method="S256"},cancellation);
                response.EnsureSuccessStatusCode();
                using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancellation));
                var key = json.RootElement.GetProperty("key").GetString();
                if (key is null || !Regex.IsMatch(key,@"\Ask-or-v1-[a-f0-9]{64}\z")) throw new InvalidDataException("Unexpected credential format.");
                return key;
            }
        }
        finally { listener.Stop(); }
    }
}

internal sealed class SetupForm : Form
{
    private readonly CheckBox consent = new(){Text="I authorise the AI feature connection on this computer.",AutoSize=false,Width=438,Height=42};
    private readonly Button connect = new(){Text="Authorise AI feature",Width=438,Height=44,Enabled=false};
    private readonly Button remove = new(){Text="Disconnect this computer",Width=438,Height=36};
    private readonly Label status = new(){AutoSize=false,Width=438,Height=74};
    private CancellationTokenSource? pending;
    private static string DirectoryPath => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Luna","AI-Authorisation-DEV");
    private static string CredentialPath => Path.Combine(DirectoryPath,"credential.dpapi");

    internal SetupForm()
    {
        Text="Luna | AI Feature Authorisation";
        ClientSize=new Size(500,540);
        FormBorderStyle=FormBorderStyle.FixedDialog;
        MaximizeBox=false;
        StartPosition=FormStartPosition.CenterScreen;
        BackColor=Color.White;
        Font=new Font("Segoe UI",10);
        var panel=new FlowLayoutPanel{Dock=DockStyle.Fill,Padding=new Padding(30),FlowDirection=FlowDirection.TopDown,WrapContents=false,AutoScroll=true};
        panel.Controls.Add(new Label{Text="LUNA",Font=new Font("Segoe UI",13,FontStyle.Bold),ForeColor=Color.FromArgb(124,40,100),AutoSize=true});
        panel.Controls.Add(new Label{Text="AI Feature Authorisation",Font=new Font("Segoe UI",20,FontStyle.Bold),AutoSize=false,Width=438,Height=48});
        panel.Controls.Add(new Label{Text="Connect optional AI features on this computer. Normal billing is unaffected.",AutoSize=false,Width=438,Height=48});
        panel.Controls.Add(new Label{Text="DEV preview: opens OpenRouter for your own account approval. No AI requests are made. Your connection is saved on this Windows account only; shop login and AI usage are not yet linked.",AutoSize=false,Width=438,Height=100});
        panel.Controls.Add(consent);
        connect.BackColor=Color.FromArgb(124,40,100); connect.ForeColor=Color.White;connect.FlatStyle=FlatStyle.Flat;
        panel.Controls.Add(connect);
        panel.Controls.Add(remove);
        panel.Controls.Add(status);
        var revoke=new LinkLabel{Text="Manage or revoke provider authorisation",AutoSize=true};
        revoke.LinkClicked+=(_,_)=>{try{Process.Start(new ProcessStartInfo("https://openrouter.ai/settings/keys"){UseShellExecute=true});}catch{status.Text="Open your provider account to manage access.";}};
        panel.Controls.Add(revoke);
        Controls.Add(panel);
        consent.CheckedChanged+=(_,_)=>connect.Enabled=consent.Checked&&pending is null&&!File.Exists(CredentialPath);
        connect.Click+=async (_,_)=>await ConnectAsync();
        remove.Click+=(_,_)=>{
            if (pending is not null) { pending.Cancel(); return; }
            try { File.Delete(CredentialPath); RefreshStatus("Disconnected here. Revoke the connection in your provider account as well."); }
            catch { status.Text="Could not disconnect. Please try again."; }
        };
        FormClosing+=(_,_)=>pending?.Cancel();
        RefreshStatus();
    }

    private void RefreshStatus(string? message=null)
    {
        bool exists=File.Exists(CredentialPath);
        status.Text=message??(exists?"Authorisation saved locally. AI usage is not enabled in this preview.":"Not connected. Authorise when you are ready.");
        remove.Enabled=exists;
        remove.Text="Disconnect this computer";
        connect.Enabled=consent.Checked&&!exists&&pending is null;
    }

    private async Task ConnectAsync()
    {
        if (!consent.Checked || pending is not null || File.Exists(CredentialPath)) return;
        using var cts=new CancellationTokenSource(TimeSpan.FromMinutes(10));
        pending=cts;
        connect.Enabled=false;
        consent.Enabled=false;
        remove.Enabled=true;
        remove.Text="Cancel authorisation";
        status.Text="Complete the approval in your browser.";
        string message;
        try
        {
            var key=await Program.Authorise(cts.Token);
            cts.Token.ThrowIfCancellationRequested();
            var bytes=Encoding.UTF8.GetBytes(key);
            byte[] encrypted;
            try { encrypted=ProtectedData.Protect(bytes,null,DataProtectionScope.CurrentUser); }
            finally { CryptographicOperations.ZeroMemory(bytes); }
            Directory.CreateDirectory(DirectoryPath);
            using(var file=new FileStream(CredentialPath,FileMode.CreateNew,FileAccess.Write,FileShare.None)) file.Write(encrypted);
            message="Authorisation saved securely. AI usage is not enabled in this preview.";
        }
        catch(OperationCanceledException){message="Authorisation cancelled or expired.";}
        catch{message="Could not complete authorisation. If you approved access, check your provider account and revoke the unused connection before trying again.";}
        finally{pending=null;}
        if (IsDisposed) return;
        consent.Enabled=true;
        RefreshStatus(message);
    }
}
