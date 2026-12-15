Use the supplied transport.d.ts interface. The implementation is installed
by the host. Node builtins and Zod 4 are also allowed. Write adapter.ts
exporting async connect(servers,index,feeds) returning {run,close}.
index.sources is Source[]. Use the library as follows

    import {openTransport,type Servers,type Source} from './transport.js'
    const io=await openTransport(servers)
    const load=io.prepare(source,'read_text_file')
    const rawRows=await load()
    await io.close()

openTransport connects, lists tools and enforces the operator allowlist.
prepare checks the live descriptor, locator binding and commitment format
without reading. Prepare all selected sources before calling any loader.
Calling a loader performs one MCP tool call, checks errors, decodes the
wire format, verifies the SHA-256, parses JSON, verifies the scope echoes,
completeness and array shape. It returns the unmodified raw rows.
It does not choose sources, interpret claims or validate any business rows.
You own all selection, validation, key rules, decision logic and sequencing.
await run(contractId,org,snapshot,input) must implement COMMON. Throw on
failure. Keep the transport for all runs and close it in await close().
Design your own contract.ts and feeds.ts interfaces. Export named feeds
array from feeds.ts. Host passes concatenated arrays to connect. Document
how a new author should export another array from extra.ts in comments in
contract.ts. Use explicit types under strict TypeScript. Extension authors
may read adapter.ts and contract.ts. No other framework imports.
