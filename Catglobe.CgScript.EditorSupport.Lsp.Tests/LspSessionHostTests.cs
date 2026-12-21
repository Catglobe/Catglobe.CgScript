using Catglobe.CgScript.EditorSupport.Lsp.Handlers;
using Catglobe.CgScript.EditorSupport.Parsing;
using Nerdbank.Streams;
using Newtonsoft.Json.Linq;
using StreamJsonRpc;

namespace Catglobe.CgScript.EditorSupport.Lsp.Tests;

public class LspSessionHostTests
{
   [Theory]
   [InlineData(false)]
   [InlineData(true)]
   public async Task Initialize_SendsSemanticTokenOptionsWithLspPropertyNames(bool qsl)
   {
      using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
      var (serverPipe, clientPipe) = FullDuplexStream.CreatePipePair();
      var definitions = new CgScriptDefinitions();
      var server = qsl
         ? LspSessionHost.RunQslAsync(serverPipe, new QslLanguageTarget(), timeout.Token)
         : LspSessionHost.RunAsync(serverPipe, new CgScriptLanguageTarget(new DocumentStore(definitions), definitions), timeout.Token);

      JObject result;
      try
      {
         using var client = new JsonRpc(new HeaderDelimitedMessageHandler(
            clientPipe.Output.AsStream(), clientPipe.Input.AsStream(), new JsonMessageFormatter()));
         client.StartListening();
         result = await client.InvokeWithParameterObjectAsync<JObject>(
            "initialize", new { capabilities = new JObject() }, timeout.Token);
      }
      finally
      {
         await server.WaitAsync(timeout.Token);
      }

      // Inspect the wire names without Json.NET's case-insensitive property binding.
      var capabilities = Assert.IsType<JObject>(result["capabilities"]);
      Assert.IsType<JObject>(capabilities["completionProvider"]);
      var provider = Assert.IsType<JObject>(capabilities["semanticTokensProvider"]);
      var legend = Assert.IsType<JObject>(provider["legend"]);
      Assert.Equal(SemanticTokensBuilder.TokenTypes, legend["tokenTypes"]?.ToObject<string[]>());
      Assert.Equal(SemanticTokensBuilder.TokenModifiers, legend["tokenModifiers"]?.ToObject<string[]>());
      Assert.True(provider["range"]?.Value<bool>());
      Assert.True(provider["full"]?["delta"]?.Value<bool>());
   }
}
