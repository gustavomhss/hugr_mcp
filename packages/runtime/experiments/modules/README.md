# Modular read-only author SDK preview

Package just the components you want. [HTTP](http), [data](data) and
[evidence](evidence) have zero runtime dependencies. [Contracts](contracts)
use Zod. [MCP](mcp) adapts them to the existing local server. No tools
are added to discovery automatically. These local tarballs are private
experiments and do not alter the 1.4 package.

With workspace dependencies installed, from this directory run

```sh
out="$(mktemp -d)"
node pack.mjs "$out"
cd "$out"
mkdir app && cd app
npm init -y
npm install --ignore-scripts ../*.tgz
```

For just one utility, install its tarball alone. To serve tools include
both contracts and mcp tarballs. Choose read-only operator credentials
and host-controlled limits. See the per-package READMEs for examples.
